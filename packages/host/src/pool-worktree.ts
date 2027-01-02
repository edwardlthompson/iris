import { execFile } from "node:child_process";
import { statSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { promisify } from "node:util";
import { runLifecycleHook } from "./pool-policy.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type GitWorktreeInfo = {
  path: string;
  head: string;
  branch: string;
  detached: boolean;
};

/** List active git worktrees for the repo (A-025). */
export async function listGitWorktrees(root = lockedRepo().path): Promise<GitWorktreeInfo[]> {
  try {
    const { stdout } = await execFileAsync("git", ["worktree", "list", "--porcelain"], {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 8_000,
    });
    const out: GitWorktreeInfo[] = [];
    let cur: Partial<GitWorktreeInfo> | null = null;
    for (const line of stdout.split(/\r?\n/)) {
      if (line.startsWith("worktree ")) {
        if (cur?.path)
          out.push({
            path: cur.path,
            head: cur.head || "",
            branch: cur.branch || "",
            detached: Boolean(cur.detached),
          });
        cur = { path: line.slice(9).trim(), head: "", branch: "", detached: false };
      } else if (cur && line.startsWith("HEAD ")) {
        cur.head = line.slice(5).trim();
      } else if (cur && line.startsWith("branch ")) {
        cur.branch = line
          .slice(7)
          .trim()
          .replace(/^refs\/heads\//, "");
      } else if (cur && line === "detached") {
        cur.detached = true;
      }
    }
    if (cur?.path) {
      out.push({
        path: cur.path,
        head: cur.head || "",
        branch: cur.branch || "",
        detached: Boolean(cur.detached),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** Remove stale administrative metadata for deleted git worktrees (A-025). */
export async function pruneGitWorktrees(root = lockedRepo().path): Promise<string> {
  try {
    const { stdout, stderr } = await execFileAsync("git", ["worktree", "prune", "--verbose"], {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 10_000,
    });
    return (stdout || stderr).trim() || "No stale worktrees found.";
  } catch (err) {
    return `Worktree prune failed: ${err instanceof Error ? err.message : String(err)}`.slice(
      0,
      300,
    );
  }
}

/**
 * Runs `fn(worktreePath)` inside an isolated temporary git worktree branched from HEAD,
 * captures any diff produced, and removes the worktree cleanly afterwards.
 */
export async function withTempWorktree<T>(
  fn: (worktreePath: string) => Promise<T>,
  root = lockedRepo().path,
): Promise<{ result: T; diff: string; changedFiles: string[] }> {
  const absRoot = resolve(root);
  const dir = await mkdtemp(join(tmpdir(), "iris-wt-"));
  try {
    await execFileAsync("git", ["worktree", "add", "--detach", dir, "HEAD"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 20_000,
    });
    if (!process.env.VITEST) {
      void runLifecycleHook("WorktreeCreate", { worktreePath: dir }, absRoot);
    }
    const result = await fn(dir);
    // WT-2: stage everything in this disposable worktree first, so a new file's content is in the diff.
    await execFileAsync("git", ["add", "-A"], {
      cwd: dir,
      windowsHide: true,
      timeout: 20_000,
    }).catch(() => {});
    const [{ stdout: diffOut }, { stdout: statOut }] = await Promise.all([
      execFileAsync("git", ["diff", "--cached", "HEAD"], {
        cwd: dir,
        windowsHide: true,
        timeout: 10_000,
        maxBuffer: 1_000_000,
      }).catch(() => ({ stdout: "" })),
      execFileAsync("git", ["status", "--short"], {
        cwd: dir,
        windowsHide: true,
        timeout: 10_000,
      }).catch(() => ({ stdout: "" })),
    ]);
    const changedFiles = statOut
      .trim()
      .split(/\r?\n/)
      .map((l) => l.trim().replace(/^\S+\s+/, ""))
      .filter(Boolean);
    return { result, diff: diffOut.trim().slice(0, 12_000), changedFiles };
  } finally {
    if (!process.env.VITEST) {
      void runLifecycleHook("WorktreeRemove", { worktreePath: dir }, absRoot);
    }
    await execFileAsync("git", ["worktree", "remove", "--force", dir], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 15_000,
    }).catch(() => {});
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

/**
 * Worktree lifecycle (STR-06, decision WT-1). Iris removes a worktree only when every check holds:
 * it is Iris's own, no run is using it, it has no changes (tracked, untracked or ignored), its commits
 * are already in the main branch, and it has been idle for an hour. Removal runs `git worktree remove`
 * without --force, so git refuses a worktree with changes even when the plan is stale. The main
 * worktree is never removed, and branches are kept.
 */
export const WORKTREE_IDLE_MS = 60 * 60_000;
const IRIS_TEMP_PREFIX = "iris-wt-";
const IRIS_WORKTREE_DIR = ".iris-worktrees";

export type WorktreeVerdict = {
  path: string;
  branch: string;
  action: "remove" | "keep";
  reason: string;
};

export type WorktreeCleanupPlan = { root: string; verdicts: WorktreeVerdict[] };

async function runGitQuiet(cwd: string, args: string[]): Promise<{ ok: boolean; stdout: string }> {
  try {
    const { stdout } = await execFileAsync("git", args, {
      cwd,
      windowsHide: true,
      timeout: 10_000,
      maxBuffer: 1_000_000,
    });
    return { ok: true, stdout };
  } catch {
    return { ok: false, stdout: "" };
  }
}

/** True for a folder Iris made: a temp worktree from withTempWorktree, or one under .iris-worktrees. */
export function isIrisWorktreePath(path: string, root: string): boolean {
  const abs = resolve(path);
  if (
    resolve(abs, "..").toLowerCase() === resolve(tmpdir()).toLowerCase() &&
    basename(abs).startsWith(IRIS_TEMP_PREFIX)
  ) {
    return true;
  }
  return abs.toLowerCase().startsWith((resolve(root, IRIS_WORKTREE_DIR) + sep).toLowerCase());
}

/** Plans which Iris worktrees may be removed. Nothing is removed until applyWorktreeCleanup runs. */
export async function planWorktreeCleanup(
  opts: {
    root?: string | undefined;
    activePaths?: string[] | undefined;
    now?: number | undefined;
    idleMs?: number | undefined;
  } = {},
): Promise<WorktreeCleanupPlan> {
  const root = resolve(opts.root ?? lockedRepo().path);
  const now = opts.now ?? Date.now();
  const idleMs = opts.idleMs ?? WORKTREE_IDLE_MS;
  const active = new Set((opts.activePaths ?? []).map((p) => resolve(p).toLowerCase()));
  const mainHead = await runGitQuiet(root, ["rev-parse", "HEAD"]);
  const trees = await listGitWorktrees(root);
  const verdicts: WorktreeVerdict[] = [];
  for (const tree of trees) {
    const abs = resolve(tree.path);
    if (abs.toLowerCase() === root.toLowerCase()) continue;
    if (!isIrisWorktreePath(abs, root)) continue;
    const say = (action: "remove" | "keep", reason: string): void => {
      verdicts.push({ path: abs, branch: tree.branch, action, reason });
    };
    if (active.has(abs.toLowerCase())) {
      say("keep", "a run is using it");
      continue;
    }
    const status = await runGitQuiet(abs, ["status", "--porcelain", "--ignored"]);
    if (!status.ok) {
      say("keep", "git cannot read its status");
      continue;
    }
    if (status.stdout.trim()) {
      say("keep", "has changed, untracked or ignored files, which may hold work");
      continue;
    }
    if (!tree.head || !mainHead.ok) {
      say("keep", "its head or the main branch is unknown");
      continue;
    }
    const inMain = await runGitQuiet(root, [
      "merge-base",
      "--is-ancestor",
      tree.head,
      mainHead.stdout.trim(),
    ]);
    if (!inMain.ok) {
      say("keep", "has commits the main branch does not have");
      continue;
    }
    let mtime: number;
    try {
      mtime = statSync(abs).mtimeMs;
    } catch {
      say("keep", "its folder cannot be read");
      continue;
    }
    if (now - mtime < idleMs) {
      say("keep", "used within the idle window");
      continue;
    }
    say("remove", "clean, its commits are in the main branch, and it has been idle");
  }
  return { root, verdicts };
}

/** Removes the worktrees a plan marked "remove". Git refuses any worktree that has changes. */
export async function applyWorktreeCleanup(plan: WorktreeCleanupPlan): Promise<{
  removed: string[];
  failed: Array<{ path: string; error: string }>;
}> {
  const removed: string[] = [];
  const failed: Array<{ path: string; error: string }> = [];
  for (const verdict of plan.verdicts) {
    if (verdict.action !== "remove") continue;
    try {
      await execFileAsync("git", ["worktree", "remove", verdict.path], {
        cwd: plan.root,
        windowsHide: true,
        timeout: 15_000,
      });
      removed.push(verdict.path);
    } catch (err) {
      failed.push({
        path: verdict.path,
        error: (err instanceof Error ? err.message : String(err)).slice(0, 200),
      });
    }
  }
  if (removed.length) await runGitQuiet(plan.root, ["worktree", "prune"]);
  return { removed, failed };
}
