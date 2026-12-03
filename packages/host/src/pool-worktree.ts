import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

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
    await execFileAsync("git", ["worktree", "remove", "--force", dir], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 15_000,
    }).catch(() => {});
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
