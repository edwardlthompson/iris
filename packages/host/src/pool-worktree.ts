import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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
    const [{ stdout: diffOut }, { stdout: statOut }] = await Promise.all([
      execFileAsync("git", ["diff"], {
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
