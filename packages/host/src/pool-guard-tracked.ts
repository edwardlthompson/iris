import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { isScratchName } from "./pool-guard-commands.js";

// Async on purpose: the host answers the phone on one thread, so a synchronous git call here would stall every reply.
const execFileAsync = promisify(execFile);
const TTL_MS = 10_000;
const NONE: ReadonlySet<string> = new Set();
const cache = new Map<string, { at: number; names: ReadonlySet<string> }>();

/**
 * The folder whose .git holds this work folder: the folder itself or the nearest parent. Null outside any repo.
 * Only existence checks run here, so a folder outside a repo never starts git (git would hold that folder open).
 */
export function gitRootOf(start: string): string | null {
  let dir = resolve(start);
  for (;;) {
    if (existsSync(join(dir, ".git"))) return dir;
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

async function lsFiles(repoRoot: string, args: readonly string[]): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync("git", ["ls-files", ...args], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 10_000,
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout.split(/\r?\n/).filter(Boolean);
  } catch {
    return [];
  }
}

const baseOf = (path: string): string => (path.split("/").pop() ?? path).trim().toLowerCase();

/**
 * Lower-case base names of the files in the repo that holds this folder: every tracked file, plus untracked files
 * that git does not ignore (minus scratch-like names such as build output and logs). Empty outside a git repository.
 * The whole repo is listed, even for a work folder below its root, so a root-level file is protected from a subfolder run.
 * The runtime reads this once when a run starts, so files the run creates later are not protected from it.
 */
export async function protectedNames(workRoot: string): Promise<ReadonlySet<string>> {
  const repoRoot = gitRootOf(workRoot);
  if (!repoRoot) return NONE;
  const hit = cache.get(repoRoot);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.names;
  const [tracked, untracked] = await Promise.all([
    lsFiles(repoRoot, ["--cached"]),
    lsFiles(repoRoot, ["--others", "--exclude-standard"]),
  ]);
  const names = new Set<string>();
  for (const path of tracked) names.add(baseOf(path));
  for (const path of untracked) {
    const base = baseOf(path);
    if (!isScratchName(base)) names.add(base);
  }
  cache.set(repoRoot, { at: Date.now(), names });
  return names;
}

/** Repo-relative untracked paths not excluded by `.gitignore` (used to guard bulk `git add -A` / `.`). */
export async function untrackedPaths(workRoot: string): Promise<string[]> {
  const repoRoot = gitRootOf(workRoot);
  if (!repoRoot) return [];
  return lsFiles(repoRoot, ["--others", "--exclude-standard"]);
}
