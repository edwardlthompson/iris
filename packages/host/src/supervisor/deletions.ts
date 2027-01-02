/**
 * Unrequested file-deletion and >60% shrinkage detector + automatic restoration
 * from the turn's `base` checkpoint ref.
 */

import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { promisify } from "node:util";

const execGit = promisify(execFile);

const DELETE_INTENT_RE = /\b(?:delete|remove|drop|rm|unlink|purge|retire|deprecate|consolidate)\b/i;
const SHRINK_INTENT_RE =
  /\b(?:delete|remove|drop|trim|prune|shorten|split|extract|archive|compact|truncate)\b/i;

export type DeletionGuardReport = {
  restoredDeleted: string[];
  restoredShrunk: Array<{ path: string; beforeLines: number; afterLines: number }>;
  message: string | null;
};

function countLines(text: string): number {
  if (!text) return 0;
  return text.split(/\r?\n/).length;
}

function promptAllowsFileAction(brief: string, relPath: string, re: RegExp): boolean {
  if (!re.test(brief)) return false;
  const lower = brief.toLowerCase();
  const base = relPath.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  const stem = base.replace(/\.[^.]+$/, "");
  return (
    lower.includes(relPath.toLowerCase()) ||
    (base.length >= 3 && lower.includes(base)) ||
    (stem.length >= 4 && lower.includes(stem)) ||
    /\b(?:unused|dead\s+code|obsolete|legacy\s+files?)\b/i.test(brief)
  );
}

async function readRefBlob(repoRoot: string, ref: string, relPath: string): Promise<Buffer | null> {
  try {
    const { stdout } = await execGit("git", ["show", `${ref}:${relPath}`], {
      cwd: repoRoot,
      windowsHide: true,
      timeout: 8_000,
      encoding: "buffer",
      maxBuffer: 8 * 1024 * 1024,
    });
    return stdout;
  } catch {
    return null;
  }
}

async function restoreFileFromRef(
  repoRoot: string,
  ref: string,
  relPath: string,
): Promise<boolean> {
  const buf = await readRefBlob(repoRoot, ref, relPath);
  if (!buf) return false;
  const abs = join(repoRoot, relPath);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, buf);
  return true;
}

/**
 * Inspect files present in `baseRef` for unrequested deletion or >60% line shrinkage
 * (for files >= 25 lines originally), restoring offenders automatically.
 */
export async function inspectAndRestoreDeletions(opts: {
  repoRoot: string;
  baseRef: string;
  brief: string;
  candidatePaths?: Iterable<string>;
}): Promise<DeletionGuardReport> {
  const absRoot = resolve(opts.repoRoot);
  const restoredDeleted: string[] = [];
  const restoredShrunk: Array<{ path: string; beforeLines: number; afterLines: number }> = [];

  let baseFiles: string[] = [];
  try {
    const { stdout } = await execGit("git", ["ls-tree", "-r", "--name-only", opts.baseRef], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 8_000,
    });
    baseFiles = stdout.trim().split(/\r?\n/).filter(Boolean);
  } catch {
    return { restoredDeleted, restoredShrunk, message: null };
  }

  let filterSet: Set<string> | null = opts.candidatePaths
    ? new Set([...opts.candidatePaths].map((p) => p.replace(/\\/g, "/")))
    : null;
  if (!filterSet) {
    // Only inspect files that actually changed relative to baseRef (1 git call instead of N sequential `git show` calls).
    try {
      const { stdout } = await execGit("git", ["diff", "--name-only", opts.baseRef], {
        cwd: absRoot,
        windowsHide: true,
        timeout: 8_000,
      });
      filterSet = new Set(
        stdout
          .trim()
          .split(/\r?\n/)
          .map((p) => p.trim().replace(/\\/g, "/"))
          .filter(Boolean),
      );
    } catch {
      /* fall back to scanning baseFiles if git diff fails */
    }
  }

  for (const relPath of baseFiles) {
    if (filterSet && !filterSet.has(relPath) && existsSync(join(absRoot, relPath))) continue;
    const absPath = join(absRoot, relPath);
    if (!existsSync(absPath)) {
      if (!promptAllowsFileAction(opts.brief, relPath, DELETE_INTENT_RE)) {
        if (await restoreFileFromRef(absRoot, opts.baseRef, relPath)) {
          restoredDeleted.push(relPath);
        }
      }
      continue;
    }

    // Check >60% shrinkage on text files >= 25 lines
    const beforeBuf = await readRefBlob(absRoot, opts.baseRef, relPath);
    if (!beforeBuf || beforeBuf.includes(0)) continue;
    const beforeLines = countLines(beforeBuf.toString("utf8"));
    if (beforeLines < 25) continue;
    let afterLines = beforeLines;
    try {
      afterLines = countLines(readFileSync(absPath, "utf8"));
    } catch {
      continue;
    }
    const shrunkRatio = (beforeLines - afterLines) / beforeLines;
    if (shrunkRatio > 0.6 && !promptAllowsFileAction(opts.brief, relPath, SHRINK_INTENT_RE)) {
      if (await restoreFileFromRef(absRoot, opts.baseRef, relPath)) {
        restoredShrunk.push({ path: relPath, beforeLines, afterLines });
      }
    }
  }

  if (restoredDeleted.length === 0 && restoredShrunk.length === 0) {
    return { restoredDeleted, restoredShrunk, message: null };
  }

  const parts: string[] = [];
  if (restoredDeleted.length > 0) {
    parts.push(`auto-restored unrequested deleted file(s): ${restoredDeleted.join(", ")}`);
  }
  if (restoredShrunk.length > 0) {
    parts.push(
      `auto-restored >60%-shrunk file(s): ${restoredShrunk.map((s) => `${s.path} (${s.beforeLines}->${s.afterLines} lines)`).join(", ")}`,
    );
  }
  return {
    restoredDeleted,
    restoredShrunk,
    message: `Supervisor safety guard ${parts.join("; ")}. Edit surgically via edit_file instead of truncating or deleting owner files.`,
  };
}
