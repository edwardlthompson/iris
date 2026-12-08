import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface TurnSnapshot {
  id: string;
  repoPath: string;
  treeHash: string;
  createdAt: number;
  stepIndex?: number;
  toolName?: string;
}

const snapshots = new Map<string, TurnSnapshot>();
const MAX_SNAPSHOTS = 25;

/** Capture the current git index tree before a turn edits files, without touching the working tree. */
export async function captureTurnSnapshot(repoPath: string): Promise<TurnSnapshot | null> {
  const cwd = resolve(repoPath);
  try {
    const { stdout } = await execFileAsync("git", ["write-tree"], {
      cwd,
      windowsHide: true,
      timeout: 5_000,
    });
    const treeHash = stdout.trim();
    if (!/^[0-9a-f]{40,}$/i.test(treeHash)) return null;
    const snap: TurnSnapshot = {
      id: randomUUID().slice(0, 8),
      repoPath: cwd,
      treeHash,
      createdAt: Date.now(),
    };
    snapshots.set(snap.id, snap);
    if (snapshots.size > MAX_SNAPSHOTS) {
      const oldest = snapshots.keys().next().value;
      if (oldest) snapshots.delete(oldest);
    }
    return snap;
  } catch {
    return null;
  }
}

export function getTurnSnapshot(id: string): TurnSnapshot | undefined {
  return snapshots.get(id);
}

/** Capture a per-step workspace snapshot after a mutating tool step for step-level rewind. */
export async function captureStepSnapshot(
  repoPath: string,
  stepIndex: number,
  toolName: string,
): Promise<TurnSnapshot | null> {
  const snap = await captureTurnSnapshot(repoPath);
  if (snap) {
    snap.stepIndex = stepIndex;
    snap.toolName = toolName;
  }
  return snap;
}

export function listTurnSnapshots(): TurnSnapshot[] {
  return [...snapshots.values()].reverse();
}

/** Restore tracked files back to a pre-turn git tree snapshot. */
export async function revertTurnSnapshot(id: string): Promise<{ ok: boolean; message: string }> {
  const snap = snapshots.get(id);
  if (!snap) return { ok: false, message: "Snapshot not found or expired." };
  try {
    await execFileAsync("git", ["read-tree", snap.treeHash], {
      cwd: snap.repoPath,
      windowsHide: true,
      timeout: 8_000,
    });
    await execFileAsync("git", ["checkout-index", "-a", "-f"], {
      cwd: snap.repoPath,
      windowsHide: true,
      timeout: 10_000,
    });
    snapshots.delete(id);
    return { ok: true, message: `Reverted working tree to pre-turn snapshot ${snap.id}.` };
  } catch (err) {
    return {
      ok: false,
      message: `Revert failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300),
    };
  }
}
