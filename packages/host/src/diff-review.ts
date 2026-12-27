import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { IRIS_CO_AUTHOR_NAME, withIrisTrailer } from "./commit-trailer.js";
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
    execFileAsync("git", ["status", "--porcelain=v1", "-z"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 8_000,
    }).catch(() => ({ stdout: "" })),
    execFileAsync("git", ["diff", "HEAD", "--numstat"], {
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
  const entries = statRes.stdout.split("\0").filter(Boolean);
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!;
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2);
    const status = xy.trim() || "M";
    let path = entry.slice(3);
    // In -z mode renames/copies store the destination path in the next NUL token.
    if ((xy.includes("R") || xy.includes("C")) && i + 1 < entries.length) {
      i += 1;
      path = entries[i]!;
    }
    let c = counts.get(path);
    if (!c && status === "??") {
      try {
        const text = readFileSync(join(absRoot, path), "utf8");
        c = { added: text ? text.split(/\r?\n/).length : 0, removed: 0 };
      } catch {
        c = { added: 0, removed: 0 };
      }
    }
    const finalCounts = c ?? { added: 0, removed: 0 };
    totalAdded += finalCounts.added;
    totalRemoved += finalCounts.removed;
    files.push({ path, status, added: finalCounts.added, removed: finalCounts.removed });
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
): Promise<{ ok: boolean; message: string; coAuthors?: string[] }> {
  const msg = String(message || "").trim();
  if (!msg) return { ok: false, message: "Commit message cannot be empty." };
  const absRoot = resolve(root);
  // Every commit Iris makes names Iris as a co-author (commit-trailer.ts).
  const full = withIrisTrailer(msg);
  try {
    await execFileAsync("git", ["add", "-A"], { cwd: absRoot, windowsHide: true, timeout: 10_000 });
    const { stdout } = await execFileAsync("git", ["commit", "-m", full], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 60_000,
    });
    return {
      ok: true,
      message: stdout.trim().slice(0, 300) || `Committed: ${msg}`,
      coAuthors: [IRIS_CO_AUTHOR_NAME],
    };
  } catch (err) {
    return {
      ok: false,
      message: `Commit failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400),
    };
  }
}
