import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/**
 * Git Follow Mode & `/continue-remote` CLI handoff helpers (INSP-06).
 * Inspired by `amantus-ai/vibetunnel` & `ishaquehassan/claude-remote-terminal`.
 */

export type BranchSnapshot = {
  branch: string;
  head: string;
  dirtyCount: number;
};

export async function followBranchSnapshot(cwd: string): Promise<BranchSnapshot | null> {
  try {
    const [b, h, s] = await Promise.all([
      execFileAsync("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd, windowsHide: true }),
      execFileAsync("git", ["rev-parse", "--short", "HEAD"], { cwd, windowsHide: true }),
      execFileAsync("git", ["status", "--porcelain"], { cwd, windowsHide: true }),
    ]);
    const dirtyCount = s.stdout.split(/\r?\n/).filter((l) => l.trim().length > 0).length;
    return { branch: b.stdout.trim(), head: h.stdout.trim(), dirtyCount };
  } catch {
    return null;
  }
}

export function parseContinueRemoteCommand(text: string): {
  matched: boolean;
  sessionHint?: string | undefined;
} {
  const m = /^\s*\/continue-remote(?:\s+(\S+))?\s*$/i.exec(String(text || ""));
  if (!m) return { matched: false };
  return { matched: true, ...(m[1] ? { sessionHint: m[1] } : {}) };
}
