import { spawn } from "node:child_process";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import git from "isomorphic-git";

export type CommitInfo = {
  oid: string;
  timestamp: number;
  iso: string;
  authorName: string;
  authorEmail: string;
};

export type TreeEntry = {
  path: string;
  oid: string;
  type: "blob" | "tree" | "commit" | "special";
};

export type BlameLine = {
  oid: string;
  authorName: string;
  authorEmail: string;
};

export async function resolveRepoDir(repoDir: string): Promise<string> {
  const expanded = expandHome(repoDir);
  const resolved = path.resolve(expanded);
  try {
    return await fs.realpath(resolved);
  } catch {
    return resolved;
  }
}

export async function assertGitRepo(repoDir: string): Promise<void> {
  try {
    await runGit(repoDir, ["rev-parse", "--show-toplevel"]);
  } catch {
    throw new Error(`Not a git repository: ${repoDir}`);
  }
}

export async function listCommits(repoDir: string, branch: string): Promise<CommitInfo[]> {
  const commits = await git.log({ fs, dir: repoDir, ref: branch });
  return commits.map((commit) => ({
    oid: commit.oid,
    timestamp: Math.floor((commit.commit.committer.timestamp ?? commit.commit.author.timestamp) || 0),
    iso: new Date(((commit.commit.committer.timestamp ?? commit.commit.author.timestamp) || 0) * 1000).toISOString(),
    authorName: commit.commit.author.name || "",
    authorEmail: commit.commit.author.email || "",
  }));
}

export async function currentBranch(repoDir: string): Promise<string> {
  return (await git.currentBranch({ fs, dir: repoDir, fullname: false })) || "HEAD";
}

export async function listTree(repoDir: string, ref: string): Promise<TreeEntry[]> {
  const entries: TreeEntry[] = [];
  async function walk(prefix: string, oid: string) {
    const { tree } = await git.readTree({ fs, dir: repoDir, oid });
    for (const item of tree) {
      const itemPath = prefix ? `${prefix}/${item.path}` : item.path;
      if (item.type === "tree") {
        await walk(itemPath, item.oid);
      } else {
        entries.push({ path: itemPath, oid: item.oid, type: item.type });
      }
    }
  }
  const oid = await git.resolveRef({ fs, dir: repoDir, ref });
  await walk("", oid);
  return entries;
}

export async function writeCommitGraph(repoDir: string): Promise<void> {
  await runGit(repoDir, ["commit-graph", "write", "--changed-paths"]);
}

export async function blameFile(repoDir: string, ref: string, filePath: string, ignoreWhitespace: boolean): Promise<BlameLine[]> {
  const args = ["blame", "--line-porcelain"];
  if (ignoreWhitespace) args.push("-w");
  args.push(ref, "--", filePath);
  const output = await runGit(repoDir, args);
  const lines = output.split(/\r?\n/);
  const result: BlameLine[] = [];
  let current: Partial<BlameLine> | undefined;
  for (const line of lines) {
    const header = line.match(/^([0-9a-f]{40})\s/);
    if (header) {
      current = { oid: header[1] };
      continue;
    }
    if (!current) continue;
    if (line.startsWith("author ")) current.authorName = line.slice("author ".length);
    if (line.startsWith("author-mail ")) current.authorEmail = line.slice("author-mail ".length).replace(/^<|>$/g, "");
    if (line.startsWith("\t")) {
      result.push({
        oid: current.oid || "",
        authorName: current.authorName || "",
        authorEmail: current.authorEmail || "",
      });
      current = undefined;
    }
  }
  return result;
}

export function runGit(cwd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`git ${args.join(" ")} failed with code ${code}: ${stderr.trim()}`));
    });
  });
}

function expandHome(input: string) {
  if (input === "~") return os.homedir();
  if (input.startsWith("~/")) return path.join(os.homedir(), input.slice(2));
  return input;
}
