import { afterEach, beforeEach, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { analyze } from "../src/analyze";
import { buildProgram } from "../src/cli";
import { resolveRepoDir, runGit } from "../src/git";
import { linePlot, stackPlot, survivalPlot } from "../src/svg";

let tmp = "";

beforeEach(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "theseus-test-"));
});

afterEach(async () => {
  if (tmp) await fs.rm(tmp, { recursive: true, force: true });
});

test("analyze writes git-of-theseus JSON outputs from a real repository", async () => {
  const repo = path.join(tmp, "repo");
  const outdir = path.join(tmp, "out");
  await makeRepo(repo);

  await analyze({ repoDir: repo, outdir, branch: "main", interval: 1, procs: 2, quiet: true });

  const cohorts = JSON.parse(await fs.readFile(path.join(outdir, "cohorts.json"), "utf8"));
  const authors = JSON.parse(await fs.readFile(path.join(outdir, "authors.json"), "utf8"));
  const survival = JSON.parse(await fs.readFile(path.join(outdir, "survival.json"), "utf8"));

  expect(cohorts.ts.length).toBe(2);
  expect(cohorts.labels).toContain("Code added in 2020");
  expect(authors.labels).toContain("Ada");
  expect(Object.keys(survival).length).toBeGreaterThan(0);
});

test("plot commands write SVG files", async () => {
  const repo = path.join(tmp, "repo");
  const outdir = path.join(tmp, "out");
  await makeRepo(repo);
  await analyze({ repoDir: repo, outdir, branch: "main", interval: 1, procs: 1, quiet: true });

  const stack = path.join(tmp, "stack.svg");
  const line = path.join(tmp, "line.svg");
  const survival = path.join(tmp, "survival.svg");

  await stackPlot({ input: path.join(outdir, "cohorts.json"), outfile: stack, maxN: 20, normalize: false });
  await linePlot({ input: path.join(outdir, "authors.json"), outfile: line, maxN: 20, normalize: true });
  await survivalPlot({ inputs: [path.join(outdir, "survival.json")], outfile: survival, years: 5, expFit: false });

  expect(await fs.readFile(stack, "utf8")).toContain("<svg");
  expect(await fs.readFile(line, "utf8")).toContain("<polyline");
  expect(await fs.readFile(survival, "utf8")).toContain("lines still present");
});

test("analyze defaults output into .theseus", async () => {
  const repo = path.join(tmp, "repo");
  await makeRepo(repo);

  const cwd = process.cwd();
  process.chdir(tmp);
  try {
    await analyze({ repoDir: repo, branch: "main", interval: 1, procs: 1, quiet: true });
  } finally {
    process.chdir(cwd);
  }

  expect(await fileExists(path.join(tmp, ".theseus", "cohorts.json"))).toBe(true);
  expect(await fileExists(path.join(tmp, ".theseus", "survival.json"))).toBe(true);
});

test("repo paths expand a leading tilde", async () => {
  expect(await resolveRepoDir("~")).toBe(await fs.realpath(os.homedir()));
});

test("analyze reports a friendly error for non-repositories", async () => {
  const notRepo = path.join(tmp, "not-repo");
  await fs.mkdir(notRepo);

  await expect(analyze({ repoDir: notRepo, quiet: true })).rejects.toThrow("Not a git repository");
});

test("commander exposes the expected command surface", () => {
  const help = buildProgram().helpInformation();
  expect(help).toContain("analyze");
  expect(help).toContain("stack-plot");
  expect(help).toContain("line-plot");
  expect(help).toContain("survival-plot");
});

async function fileExists(file: string) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

async function makeRepo(repo: string) {
  await fs.mkdir(repo, { recursive: true });
  await runGit(repo, ["init", "-b", "main"]);
  await runGit(repo, ["config", "user.name", "Ada"]);
  await runGit(repo, ["config", "user.email", "ada@example.com"]);

  await fs.writeFile(path.join(repo, "app.ts"), "export const a = 1;\n");
  await runGit(repo, ["add", "app.ts"]);
  await commit(repo, "first", "2020-01-01T00:00:00Z");

  await fs.writeFile(path.join(repo, "app.ts"), "export const a = 1;\nexport const b = 2;\n");
  await runGit(repo, ["add", "app.ts"]);
  await commit(repo, "second", "2021-01-01T00:00:00Z");
}

async function commit(repo: string, message: string, date: string) {
  const proc = Bun.spawn(["git", "commit", "-m", message], {
    cwd: repo,
    env: { ...Bun.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
    stdout: "pipe",
    stderr: "pipe",
  });
  const code = await proc.exited;
  if (code !== 0) throw new Error(await new Response(proc.stderr).text());
}
