import fs from "node:fs/promises";
import path from "node:path";
import picomatch from "picomatch";
import { codeExtensions } from "./filetypes";
import { assertGitRepo, blameFile, currentBranch, listCommits, listTree, resolveRepoDir, writeCommitGraph } from "./git";
import type { AnalyzeOptions, SeriesJson, SurvivalJson } from "./types";

type Key = "cohort" | "ext" | "author" | "dir" | "domain" | "sha";
type Counts = Map<string, number>;

const defaultAnalyzeOptions: AnalyzeOptions = {
  repoDir: ".",
  cohortfm: "%Y",
  interval: 7 * 24 * 60 * 60,
  ignore: [],
  only: [],
  outdir: ".theseus",
  branch: "master",
  ignoreWhitespace: false,
  allFiletypes: false,
  quiet: false,
  procs: 2,
  opt: false,
};

export async function analyze(options: Partial<AnalyzeOptions> & { repoDir: string }) {
  const opts = { ...defaultAnalyzeOptions, ...options };
  const repoDir = await resolveRepoDir(opts.repoDir);
  await assertGitRepo(repoDir);
  const outdir = path.resolve(opts.outdir);
  await fs.mkdir(outdir, { recursive: true });
  if (opts.opt) await writeCommitGraph(repoDir);

  let branch = opts.branch;
  let commits = await tryListCommits(repoDir, branch);
  if (!commits.length) {
    const fallbackBranch = await currentBranch(repoDir);
    if (fallbackBranch !== branch && !opts.quiet) {
      console.warn(`Branch/ref "${branch}" was not found. Falling back to "${fallbackBranch}".`);
    }
    branch = fallbackBranch;
    commits = await tryListCommits(repoDir, branch);
  }
  if (!commits.length) {
    throw new Error(`Could not find commits for branch/ref "${opts.branch}" in ${repoDir}.`);
  }
  const newestToOldest = commits;
  const oldestToNewest = sampleCommits(newestToOldest, opts.interval).reverse();
  const commitToCohort = new Map<string, string>();
  const knownKeys = new Map<Key, Set<string>>([
    ["cohort", new Set()],
    ["ext", new Set()],
    ["author", new Set()],
    ["dir", new Set()],
    ["domain", new Set()],
  ]);

  for (const commit of newestToOldest) {
    const cohort = formatCohort(commit.timestamp, opts.cohortfm);
    commitToCohort.set(commit.oid, cohort);
    knownKeys.get("cohort")!.add(cohort);
    knownKeys.get("author")!.add(commit.authorName);
    knownKeys.get("domain")!.add(domainOf(commit.authorEmail));
  }

  const acceptPath = makePathMatcher(opts);
  const curveCounts = new Map<string, number[]>();
  const survival: SurvivalJson = {};
  const ts: string[] = [];

  const worker = createLimiter(Math.max(1, opts.procs));
  let index = 0;
  for (const commit of oldestToNewest) {
    index += 1;
    if (!opts.quiet) console.log(`Analyzing ${index}/${oldestToNewest.length} ${commit.oid.slice(0, 12)}`);
    ts.push(commit.iso);
    const entries = (await listTree(repoDir, commit.oid)).filter((entry) => entry.type === "blob" && acceptPath(entry.path));
    const counts = new Map<string, number>();
    await Promise.all(entries.map((entry) => worker(async () => {
      const lines = await blameFile(repoDir, commit.oid, entry.path, opts.ignoreWhitespace).catch(() => []);
      const ext = path.extname(entry.path);
      const dir = topDir(entry.path);
      knownKeys.get("ext")!.add(ext);
      knownKeys.get("dir")!.add(dir);
      for (const line of lines) {
        const cohort = commitToCohort.get(line.oid) || "MISSING";
        add(counts, key("cohort", cohort), 1);
        add(counts, key("ext", ext), 1);
        add(counts, key("author", line.authorName), 1);
        add(counts, key("dir", dir), 1);
        add(counts, key("domain", domainOf(line.authorEmail)), 1);
        if (commitToCohort.has(line.oid)) {
          add(counts, key("sha", line.oid), 1);
        }
      }
    })));

    for (const [k, v] of counts) {
      if (k.startsWith("sha:")) {
        const sha = k.slice(4);
        survival[sha] ??= [];
        survival[sha].push([commit.timestamp, v]);
      } else {
        const arr = curveCounts.get(k) || Array(index - 1).fill(0);
        arr.push(v);
        curveCounts.set(k, arr);
      }
    }
    for (const arr of curveCounts.values()) {
      while (arr.length < index) arr.push(0);
    }
  }

  await dumpSeries(outdir, "cohorts.json", "cohort", knownKeys, curveCounts, ts, (label) => `Code added in ${label}`);
  await dumpSeries(outdir, "exts.json", "ext", knownKeys, curveCounts, ts);
  await dumpSeries(outdir, "authors.json", "author", knownKeys, curveCounts, ts);
  await dumpSeries(outdir, "dirs.json", "dir", knownKeys, curveCounts, ts);
  await dumpSeries(outdir, "domains.json", "domain", knownKeys, curveCounts, ts);
  await fs.writeFile(path.join(outdir, "survival.json"), `${JSON.stringify(survival)}\n`);
}

async function tryListCommits(repoDir: string, branch: string) {
  try {
    return await listCommits(repoDir, branch);
  } catch {
    return [];
  }
}

function sampleCommits(commits: Awaited<ReturnType<typeof listCommits>>, interval: number) {
  const result = [];
  let last: number | undefined;
  for (const commit of commits) {
    if (last === undefined || commit.timestamp < last - interval) {
      result.push(commit);
      last = commit.timestamp;
    }
  }
  return result;
}

function makePathMatcher(opts: AnalyzeOptions) {
  const ignore = opts.ignore.map((pattern) => picomatch(pattern));
  const only = opts.only.map((pattern) => picomatch(pattern));
  return (filePath: string) => {
    if (!opts.allFiletypes && !codeExtensions.has(path.extname(filePath))) return false;
    if (only.length && !only.some((match) => match(filePath))) return false;
    if (ignore.some((match) => match(filePath))) return false;
    return true;
  };
}

function formatCohort(timestamp: number, format: string) {
  const date = new Date(timestamp * 1000);
  return format
    .replaceAll("%Y", String(date.getUTCFullYear()))
    .replaceAll("%m", String(date.getUTCMonth() + 1).padStart(2, "0"))
    .replaceAll("%d", String(date.getUTCDate()).padStart(2, "0"));
}

function key(type: Key, label: string) {
  return `${type}:${label}`;
}

function add(counts: Counts, k: string, n: number) {
  counts.set(k, (counts.get(k) || 0) + n);
}

function topDir(filePath: string) {
  const dir = path.posix.dirname(filePath);
  if (dir === ".") return "";
  return `${dir.split("/")[0]}/`;
}

function domainOf(email: string) {
  return email.includes("@") ? email.split("@").at(-1) || "" : "";
}

async function dumpSeries(
  outdir: string,
  filename: string,
  type: Exclude<Key, "sha">,
  knownKeys: Map<Key, Set<string>>,
  curveCounts: Map<string, number[]>,
  ts: string[],
  labelFmt: (label: string) => string = (label) => label,
) {
  const labels = [...(knownKeys.get(type) || new Set())].sort();
  const data: SeriesJson = {
    y: labels.map((label) => curveCounts.get(key(type, label)) || Array(ts.length).fill(0)),
    ts,
    labels: labels.map(labelFmt),
  };
  await fs.writeFile(path.join(outdir, filename), `${JSON.stringify(data)}\n`);
}

function createLimiter(max: number) {
  let active = 0;
  const queue: Array<() => void> = [];
  return async <T>(task: () => Promise<T>) => {
    if (active >= max) await new Promise<void>((resolve) => queue.push(resolve));
    active += 1;
    try {
      return await task();
    } finally {
      active -= 1;
      queue.shift()?.();
    }
  };
}
