/**
 * Per-turn git restore points (`base` + `green` ratchet) using an isolated temporary
 * `GIT_INDEX_FILE` so the owner's real `.git/index` and `HEAD` are never mutated.
 */

import { execFile } from "node:child_process";
import { copyFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const execGit = promisify(execFile);

export type TurnCheckpoint = {
  turnId: string;
  repoRoot: string;
  baseRef: string;
  greenRef: string;
  baseCommit: string;
  greenCommit: string;
  ratchetAdvances: number;
  deadEnds: string[];
};

function sanitizeTurnId(raw: string): string {
  return String(raw || `turn-${Date.now()}`)
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .slice(0, 64);
}

function makeTempIndexPath(): string {
  return join(
    tmpdir(),
    `iris-idx-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  );
}

function cleanupTempIndex(tmpIndex: string): void {
  try {
    rmSync(tmpIndex, { force: true });
  } catch {
    /* best-effort: a temp index left behind is harmless; every run picks a new name */
  }
  try {
    rmSync(`${tmpIndex}.lock`, { force: true });
  } catch {
    /* best-effort: a stale lock file for a temp index is harmless; every run picks a new name */
  }
}

async function runGit(
  cwd: string,
  args: string[],
  envExtra?: Record<string, string>,
): Promise<string> {
  const { stdout } = await execGit("git", args, {
    cwd,
    windowsHide: true,
    timeout: 12_000,
    maxBuffer: 8 * 1024 * 1024,
    env: envExtra ? { ...process.env, ...envExtra } : process.env,
  });
  return stdout.trim();
}

/** Capture exact worktree (tracked + untracked non-ignored files) into a commit via temp index. */
export async function captureWorktreeCommit(
  repoRoot: string,
  label: string,
): Promise<string | null> {
  const absRoot = resolve(repoRoot);
  const tmpIndex = makeTempIndexPath();
  try {
    const realIndex = join(absRoot, ".git", "index");
    if (existsSync(realIndex)) {
      try {
        copyFileSync(realIndex, tmpIndex);
      } catch {
        /* best-effort: a fresh temp index is the documented fallback when the real index cannot be copied */
      }
    }
    const [head] = await Promise.all([
      runGit(absRoot, ["rev-parse", "--verify", "HEAD"]).catch(() => ""),
      runGit(absRoot, ["-c", "core.autocrlf=false", "add", "-A"], { GIT_INDEX_FILE: tmpIndex }),
    ]);
    const tree = await runGit(absRoot, ["write-tree"], { GIT_INDEX_FILE: tmpIndex });
    const commitArgs = head
      ? ["commit-tree", tree, "-p", head, "-m", `iris-checkpoint: ${label}`]
      : ["commit-tree", tree, "-m", `iris-checkpoint: ${label}`];
    return await runGit(absRoot, commitArgs, {
      GIT_AUTHOR_NAME: "Iris Supervisor",
      GIT_AUTHOR_EMAIL: "iris@localhost",
      GIT_COMMITTER_NAME: "Iris Supervisor",
      GIT_COMMITTER_EMAIL: "iris@localhost",
    });
  } catch {
    return null;
  } finally {
    cleanupTempIndex(tmpIndex);
  }
}

/** Create `refs/iris/checkpoints/<turnId>/base` and `/green` before an editing turn starts. */
export async function createTurnCheckpoint(
  repoRoot: string,
  rawTurnId: string,
): Promise<TurnCheckpoint | null> {
  const absRoot = resolve(repoRoot);
  const turnId = sanitizeTurnId(rawTurnId);
  const commit = await captureWorktreeCommit(absRoot, `${turnId}/base`);
  if (!commit) return null;
  const baseRef = `refs/iris/checkpoints/${turnId}/base`;
  const greenRef = `refs/iris/checkpoints/${turnId}/green`;
  await Promise.all([
    runGit(absRoot, ["update-ref", baseRef, commit]),
    runGit(absRoot, ["update-ref", greenRef, commit]),
  ]);
  return {
    turnId,
    repoRoot: absRoot,
    baseRef,
    greenRef,
    baseCommit: commit,
    greenCommit: commit,
    ratchetAdvances: 0,
    deadEnds: [],
  };
}

/** Advance `green` ref when mid-turn verification passes. */
export async function advanceGreenRatchet(cp: TurnCheckpoint): Promise<boolean> {
  const commit = await captureWorktreeCommit(
    cp.repoRoot,
    `${cp.turnId}/green-${cp.ratchetAdvances + 1}`,
  );
  if (!commit) return false;
  await runGit(cp.repoRoot, ["update-ref", cp.greenRef, commit]);
  cp.greenCommit = commit;
  cp.ratchetAdvances += 1;
  return true;
}

/** Restore exact worktree to a target checkpoint ref without mutating `.git/index`. */
export async function restoreWorktreeToRef(
  repoRoot: string,
  refOrCommit: string,
): Promise<boolean> {
  const absRoot = resolve(repoRoot);
  const tmpIndex = makeTempIndexPath();
  try {
    // Rule R-03: the current work, including untracked files, is kept under refs/iris/recovery before anything is
    // deleted or overwritten. If that copy cannot be made, nothing is restored.
    const recovery = await captureWorktreeCommit(absRoot, "pre-restore recovery");
    if (!recovery) return false;
    await runGit(absRoot, [
      "update-ref",
      `refs/iris/recovery/${Date.now()}-${recovery.slice(0, 8)}`,
      recovery,
    ]);
    const [lsTreeOut, trackedOut, untrackedOut] = await Promise.all([
      runGit(absRoot, ["ls-tree", "-r", "--name-only", refOrCommit]),
      runGit(absRoot, ["ls-files"]),
      runGit(absRoot, ["ls-files", "--others", "--exclude-standard"]),
    ]);
    const targetFiles = new Set(lsTreeOut.split(/\r?\n/).filter(Boolean));
    let failedDeletes = 0;
    for (const file of [...trackedOut.split(/\r?\n/), ...untrackedOut.split(/\r?\n/)].filter(
      Boolean,
    )) {
      if (!targetFiles.has(file)) {
        try {
          rmSync(join(absRoot, file), { force: true });
        } catch (err) {
          // A file that stays would make the restore look complete when it is not. Stop here instead.
          failedDeletes += 1;
          console.error(
            `[iris] restore could not delete ${file}: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }
    }
    if (failedDeletes > 0) return false;
    if (targetFiles.size > 0) {
      await runGit(
        absRoot,
        ["-c", "core.autocrlf=false", "--work-tree", absRoot, "checkout", refOrCommit, "--", "."],
        {
          GIT_INDEX_FILE: tmpIndex,
        },
      );
    }
    return true;
  } catch {
    return false;
  } finally {
    cleanupTempIndex(tmpIndex);
  }
}

export function shouldSnapBackOnFailure(opts: {
  consecutiveFailures: number;
  step: number;
}): boolean {
  return opts.step > 1 && opts.consecutiveFailures >= 3;
}

export async function snapBackToGreen(cp: TurnCheckpoint, summary: string): Promise<string> {
  await restoreWorktreeToRef(cp.repoRoot, cp.greenRef);
  const tombstone = `[Step ${cp.deadEnds.length + 1} dead-end reverted]: ${summary.trim().slice(0, 260)}`;
  cp.deadEnds.push(tombstone);
  return tombstone;
}

export async function undoTurnToCheckpoint(
  repoRoot: string,
  turnId: string,
): Promise<{ ok: boolean; message: string }> {
  const cleanId = sanitizeTurnId(turnId);
  const commit = await runGit(resolve(repoRoot), [
    "rev-parse",
    "--verify",
    `refs/iris/checkpoints/${cleanId}/base`,
  ]).catch(() => "");
  if (!commit) return { ok: false, message: `No base checkpoint found for turn ${cleanId}.` };
  const ok = await restoreWorktreeToRef(repoRoot, commit);
  return ok
    ? { ok: true, message: `Restored repository to pre-turn base checkpoint (${cleanId}).` }
    : { ok: false, message: `Failed to restore checkpoint ${cleanId}.` };
}

/** Delete oldest refs/iris/checkpoints/* refs beyond `keepTurns` so git metadata stays lean (A-022). */
export async function pruneOldCheckpoints(repoRoot: string, keepTurns = 40): Promise<number> {
  const absRoot = resolve(repoRoot);
  const raw = await runGit(absRoot, [
    "for-each-ref",
    "--sort=-committerdate",
    "--format=%(refname)",
    "refs/iris/checkpoints/",
  ]).catch(() => "");
  const refs = raw
    .split(/\r?\n/)
    .map((r) => r.trim())
    .filter(Boolean);
  const seenTurns = new Set<string>();
  const toDelete: string[] = [];
  for (const ref of refs) {
    const turnId = ref.replace(/^refs\/iris\/checkpoints\//, "").replace(/\/(base|green)$/, "");
    if (seenTurns.size < keepTurns) seenTurns.add(turnId);
    else if (!seenTurns.has(turnId)) toDelete.push(ref);
  }
  let deleted = 0;
  for (const ref of toDelete) {
    try {
      await runGit(absRoot, ["update-ref", "-d", ref]);
      deleted += 1;
    } catch (err) {
      console.error(
        `[iris] could not prune checkpoint ref ${ref}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  return deleted;
}
