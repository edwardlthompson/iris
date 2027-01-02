/**
 * Rewind preview (STR-05, first part). Before a rewind runs, it lists the tracked files the rewind would change, so the
 * owner sees them first. It only reads: a git diff against the checkpoint. Nothing is restored here. Per-hunk revert is
 * not built; it is a follow-up on STR-05.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { listCheckpoints, type RepoCheckpoint } from "./checkpoints.js";

const execFileAsync = promisify(execFile);

/** At most this many files are listed; the total is still reported. */
export const REWIND_PREVIEW_CAP = 200;

export type RewindChange = { status: string; path: string };

/** Reads `git diff --name-status` output. A rename or copy keeps its new path. */
export function parseNameStatus(text: string): RewindChange[] {
  const out: RewindChange[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split("\t");
    const status = (parts[0] ?? "").trim().charAt(0);
    const path = parts[parts.length - 1]?.trim() ?? "";
    if (status && path) out.push({ status, path });
  }
  return out;
}

export type GitDiffRun = (repo: string, args: string[]) => Promise<string>;

const defaultDiffRun: GitDiffRun = async (repo, args) => {
  const { stdout } = await execFileAsync("git", args, {
    cwd: repo,
    windowsHide: true,
    timeout: 20_000,
  });
  return stdout;
};

export type RewindPreviewResult =
  | { ok: true; checkpoint: RepoCheckpoint; changes: RewindChange[]; total: number }
  | { ok: false; error: string };

/** What a rewind to this checkpoint would change among tracked files. Read only. */
export async function previewRewindFor(
  cp: RepoCheckpoint,
  run: GitDiffRun = defaultDiffRun,
): Promise<{ ok: true; changes: RewindChange[]; total: number } | { ok: false; error: string }> {
  try {
    const all = parseNameStatus(await run(cp.repo, ["diff", "--name-status", cp.ref, "--"]));
    return { ok: true, changes: all.slice(0, REWIND_PREVIEW_CAP), total: all.length };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** The preview for one checkpoint by id, or the newest one when no id is given. */
export async function previewRewind(
  root: string,
  id?: string,
  run: GitDiffRun = defaultDiffRun,
): Promise<RewindPreviewResult> {
  const list = listCheckpoints(root);
  const cp = id ? list.find((c) => c.id === id) : list[0];
  if (!cp) return { ok: false, error: "No checkpoint found for this repo." };
  const res = await previewRewindFor(cp, run);
  return res.ok ? { ok: true, checkpoint: cp, changes: res.changes, total: res.total } : res;
}
