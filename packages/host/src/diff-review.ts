import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { resolveLockedPath } from "./pool-agent-tools.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type DiffFileSummary = {
  path: string;
  status: string;
  added: number;
  removed: number;
};

/** Summarize all modified/untracked files in the locked repo for the mobile Diff Review sheet. */
export async function getRepoDiffSummary(root = lockedRepo().path): Promise<{
  files: DiffFileSummary[];
  totalAdded: number;
  totalRemoved: number;
}> {
  const absRoot = resolve(root);
  const [statRes, numRes] = await Promise.all([
    execFileAsync("git", ["status", "--short"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 8_000,
    }).catch(() => ({ stdout: "" })),
    execFileAsync("git", ["diff", "--numstat"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 8_000,
    }).catch(() => ({ stdout: "" })),
  ]);
  const counts = new Map<string, { added: number; removed: number }>();
  for (const line of numRes.stdout.split(/\r?\n/)) {
    const parts = line.split("\t");
    if (parts.length < 3) continue;
    counts.set(parts[2]!.trim(), {
      added: Number(parts[0]) || 0,
      removed: Number(parts[1]) || 0,
    });
  }
  const files: DiffFileSummary[] = [];
  let totalAdded = 0;
  let totalRemoved = 0;
  for (const line of statRes.stdout.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const status = line.slice(0, 2).trim() || "M";
    const path = line.slice(3).trim();
    const c = counts.get(path) ?? { added: 0, removed: 0 };
    totalAdded += c.added;
    totalRemoved += c.removed;
    files.push({ path, status, added: c.added, removed: c.removed });
  }
  return { files, totalAdded, totalRemoved };
}

/** Revert a single tracked file in the locked repo back to HEAD. */
export async function revertRepoFile(
  relPath: string,
  root = lockedRepo().path,
): Promise<{ ok: boolean; message: string }> {
  const loc = resolveLockedPath(relPath, root);
  if (!loc) return { ok: false, message: "Rejected: invalid repo file path." };
  try {
    await execFileAsync("git", ["checkout", "HEAD", "--", loc.clean], {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 10_000,
    });
    return { ok: true, message: `Reverted ${loc.clean}` };
  } catch (err) {
    return {
      ok: false,
      message: `Revert failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300),
    };
  }
}

/** Stage modified tracked files and commit them with a Conventional Commit message. */
export async function commitRepoChanges(
  message: string,
  root = lockedRepo().path,
): Promise<{ ok: boolean; message: string }> {
  const msg = String(message || "").trim();
  if (!msg) return { ok: false, message: "Commit message cannot be empty." };
  const absRoot = resolve(root);
  try {
    await execFileAsync("git", ["add", "-u"], { cwd: absRoot, windowsHide: true, timeout: 10_000 });
    const { stdout } = await execFileAsync("git", ["commit", "-m", msg], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 60_000,
    });
    return { ok: true, message: stdout.trim().slice(0, 300) || `Committed: ${msg}` };
  } catch (err) {
    return {
      ok: false,
      message: `Commit failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400),
    };
  }
}
