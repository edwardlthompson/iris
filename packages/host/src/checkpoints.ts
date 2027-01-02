import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { jsonArray, readStateFile } from "./state-file.js";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);

export type RepoCheckpoint = {
  id: string;
  repo: string;
  ref: string;
  clean: boolean;
  label: string;
  at: number;
};

function checkpointsFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "checkpoints.json");
}

/** Rule R-02: an unreadable list is kept aside by readStateFile, and a failure to keep it throws before any write. */
function readAll(): RepoCheckpoint[] {
  return readStateFile(checkpointsFile(), [] as RepoCheckpoint[], (text) =>
    jsonArray<RepoCheckpoint>(text),
  );
}

function writeAll(items: RepoCheckpoint[]): void {
  try {
    writeFileSync(checkpointsFile(), JSON.stringify(items.slice(-30), null, 2), "utf8");
  } catch (err) {
    console.error(
      `[iris] could not write checkpoints.json: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

/** Snapshot the locked repo's current working tree (non-destructive) before an editing turn. */
export async function createCheckpoint(
  label: string,
  root = lockedRepo().path,
): Promise<RepoCheckpoint | null> {
  const absRoot = resolve(root);
  try {
    const [{ stdout: headOut }, { stdout: stashOut }] = await Promise.all([
      execFileAsync("git", ["rev-parse", "HEAD"], {
        cwd: absRoot,
        windowsHide: true,
        timeout: 5_000,
      }),
      execFileAsync("git", ["stash", "create"], {
        cwd: absRoot,
        windowsHide: true,
        timeout: 8_000,
      }).catch(() => ({ stdout: "" })),
    ]);
    const head = headOut.trim();
    const stash = stashOut.trim();
    if (!head) return null;
    const id = createHash("sha1")
      .update(`${absRoot}:${Date.now()}:${Math.random()}`)
      .digest("hex")
      .slice(0, 8);
    const cp: RepoCheckpoint = {
      id,
      repo: absRoot,
      ref: stash || head,
      clean: !stash,
      label: label.slice(0, 100),
      at: Date.now(),
    };
    const all = readAll();
    all.push(cp);
    writeAll(all);
    return cp;
  } catch {
    return null;
  }
}

/** List recent checkpoints for the locked repo (newest first). */
export function listCheckpoints(root = lockedRepo().path): RepoCheckpoint[] {
  const absRoot = resolve(root);
  return readAll()
    .filter((c) => resolve(c.repo) === absRoot)
    .reverse();
}

/** Roll the locked repo's tracked files back to a saved checkpoint (defaults to the latest one). */
export async function rewindToCheckpoint(
  id?: string,
  root = lockedRepo().path,
): Promise<{ ok: boolean; message: string; checkpoint?: RepoCheckpoint; recoveryRef?: string }> {
  const absRoot = resolve(root);
  const list = listCheckpoints(absRoot);
  const cp = id ? list.find((c) => c.id === id) : list[0];
  if (!cp) return { ok: false, message: "No checkpoint found for this repo." };
  try {
    // Rule R-03: the tracked changes this rewind discards are kept under refs/iris/recovery first. If the snapshot
    // cannot be taken, the error stops the rewind here, before anything is discarded.
    const { stdout: pendingOut } = await execFileAsync("git", ["stash", "create"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 8_000,
    });
    const pending = pendingOut.trim();
    let recoveryRef: string | undefined;
    if (pending) {
      recoveryRef = `refs/iris/recovery/${Date.now()}-${pending.slice(0, 8)}`;
      await execFileAsync("git", ["update-ref", recoveryRef, pending], {
        cwd: absRoot,
        windowsHide: true,
        timeout: 8_000,
      });
    }
    await execFileAsync("git", ["checkout", "HEAD", "--", "."], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 15_000,
    });
    if (!cp.clean) {
      await execFileAsync("git", ["stash", "apply", cp.ref], {
        cwd: absRoot,
        windowsHide: true,
        timeout: 15_000,
      });
    }
    const kept = recoveryRef ? ` Discarded edits were kept at ${recoveryRef}.` : "";
    return {
      ok: true,
      message: `Rewound repo to checkpoint ${cp.id} (${cp.label || "pre-turn snapshot"}).${kept}`,
      checkpoint: cp,
      ...(recoveryRef ? { recoveryRef } : {}),
    };
  } catch (err) {
    return {
      ok: false,
      message: `Rewind failed: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300),
    };
  }
}

export type StepCheckpoint = {
  id: string;
  root: string;
  tool: string;
  target: string;
  at: number;
};

function stepCheckpointsPath(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"));
  mkdirSync(dir, { recursive: true });
  return join(dir, "step-checkpoints.json");
}

export function listStepCheckpoints(root?: string): StepCheckpoint[] {
  // Rule R-02: recordStepCheckpoint writes this list back, so an unreadable list is kept aside, never read as empty.
  const rows = readStateFile(stepCheckpointsPath(), [] as StepCheckpoint[], (text) =>
    jsonArray<StepCheckpoint>(text),
  );
  if (!root) return rows;
  const abs = resolve(root);
  return rows.filter((r) => r.root === abs);
}

export function recordStepCheckpoint(root: string, tool: string, target: string): StepCheckpoint {
  const abs = resolve(root);
  const all = listStepCheckpoints();
  const entry: StepCheckpoint = {
    id: `step-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    root: abs,
    tool: String(tool || "edit"),
    target: String(target || ""),
    at: Date.now(),
  };
  const next = [entry, ...all].slice(0, 50);
  writeFileSync(stepCheckpointsPath(), JSON.stringify(next, null, 2), "utf8");
  return entry;
}

/**
 * Per-hunk revert (STR-05, decision RH-1). A rewind can be narrowed to one hunk of a tracked file: that hunk goes back
 * to its checkpoint state, and the tracked edits are kept under refs/iris/recovery first (R-03). Only modified text
 * files have hunks here. New, deleted, binary and renamed sections are not listed.
 */
export type RewindHunk = {
  path: string;
  index: number;
  header: string;
  added: number;
  removed: number;
  /** A short hash of the hunk's patch. A revert must match it, so it never discards a hunk the user did not see. */
  fingerprint: string;
};

type PatchHunk = RewindHunk & { patch: string };

const HUNK_LIST_CAP = 200;

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Cuts `git diff` output into one patch per hunk, each with its file header. */
export function splitRewindHunks(diffText: string): PatchHunk[] {
  const out: PatchHunk[] = [];
  const sections = diffText.split(/^(?=diff --git )/m).filter((s) => s.startsWith("diff --git "));
  for (const section of sections) {
    const lines = section.split("\n");
    while (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
    const firstHunk = lines.findIndex((l) => l.startsWith("@@ "));
    if (firstHunk < 0) continue;
    const header = lines.slice(0, firstHunk);
    const oldLine = header.find((l) => l.startsWith("--- "));
    const newLine = header.find((l) => l.startsWith("+++ "));
    if (oldLine === undefined || newLine === undefined) continue;
    if (!oldLine.startsWith("--- a/") || !newLine.startsWith("+++ b/")) continue;
    const path = newLine.slice("+++ b/".length);
    if (!path || path.startsWith('"')) continue;
    const groups: string[][] = [];
    for (const line of lines.slice(firstHunk)) {
      if (line.startsWith("@@ ")) groups.push([line]);
      else groups[groups.length - 1]?.push(line);
    }
    groups.forEach((group, i) => {
      const body = `${group.join("\n")}\n`;
      const patch = [`diff --git a/${path} b/${path}`, oldLine, newLine, body].join("\n");
      out.push({
        path,
        index: i + 1,
        header: group[0] ?? "",
        added: group.filter((l) => l.startsWith("+")).length,
        removed: group.filter((l) => l.startsWith("-")).length,
        fingerprint: createHash("sha256").update(patch).digest("hex").slice(0, 16),
        patch,
      });
    });
  }
  return out;
}

async function diffAgainst(root: string, ref: string): Promise<string> {
  const { stdout } = await execFileAsync(
    "git",
    ["diff", "--no-color", "--no-ext-diff", ref, "--"],
    {
      cwd: resolve(root),
      windowsHide: true,
      timeout: 20_000,
      maxBuffer: 20_000_000,
    },
  );
  return stdout;
}

/** The hunks that differ from a checkpoint ref, capped. Read only. */
export async function listRewindHunks(
  root: string,
  ref: string,
): Promise<{ hunks: RewindHunk[]; total: number }> {
  const all = splitRewindHunks(await diffAgainst(root, ref));
  return {
    hunks: all.slice(0, HUNK_LIST_CAP).map((h) => ({
      path: h.path,
      index: h.index,
      header: h.header,
      added: h.added,
      removed: h.removed,
      fingerprint: h.fingerprint,
    })),
    total: all.length,
  };
}

/** The checkpoint for an id, or the newest one when no id is given. */
export function checkpointFor(root: string, id?: string): RepoCheckpoint | null {
  const list = listCheckpoints(root);
  return id ? (list.find((c) => c.id === id) ?? null) : (list[0] ?? null);
}

/**
 * Reverts one hunk to the checkpoint state. Nothing changes without confirm: true. The tracked edits are kept under
 * refs/iris/recovery before the hunk is discarded (R-03). `git apply` is all or nothing, so a failed apply leaves the
 * working tree as it was.
 */
export async function revertRewindHunk(
  root: string,
  ref: string,
  input: {
    path: string;
    index: number;
    fingerprint?: string | undefined;
    confirm?: boolean | undefined;
  },
): Promise<{ ok: boolean; message: string; needsConfirm?: boolean; recoveryRef?: string }> {
  const absRoot = resolve(root);
  const target = splitRewindHunks(await diffAgainst(absRoot, ref)).find(
    (h) => h.path === input.path && h.index === input.index,
  );
  if (!target) {
    return { ok: false, message: "That hunk is not in the current diff. List the hunks again." };
  }
  if (input.fingerprint !== target.fingerprint) {
    // The hunk at this index is not the one the user saw, so nothing is discarded.
    return {
      ok: false,
      message:
        "The changes moved since you opened the list, so nothing changed. List the hunks again.",
    };
  }
  if (input.confirm !== true) {
    return {
      ok: false,
      needsConfirm: true,
      message: `Confirm to revert hunk ${target.index} of ${target.path}. The tracked edits are kept under refs/iris/recovery first.`,
    };
  }
  const dir = await mkdtemp(join(tmpdir(), "iris-hunk-"));
  try {
    const patchFile = join(dir, "hunk.patch");
    writeFileSync(patchFile, target.patch, "utf8");
    try {
      await execFileAsync("git", ["apply", "--check", "-R", patchFile], {
        cwd: absRoot,
        windowsHide: true,
        timeout: 15_000,
      });
    } catch (err) {
      return {
        ok: false,
        message: `The hunk does not apply in reverse, so nothing changed: ${messageOf(err)}`.slice(
          0,
          300,
        ),
      };
    }
    // R-03: keep the tracked edits before anything is discarded. If they cannot be kept, stop here.
    const { stdout: pendingOut } = await execFileAsync("git", ["stash", "create"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 8_000,
    });
    const pending = pendingOut.trim();
    if (!pending) {
      return {
        ok: false,
        message: "The tracked edits could not be kept first, so nothing changed.",
      };
    }
    const recoveryRef = `refs/iris/recovery/${Date.now()}-${pending.slice(0, 8)}`;
    await execFileAsync("git", ["update-ref", recoveryRef, pending], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 8_000,
    });
    await execFileAsync("git", ["apply", "-R", patchFile], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 15_000,
    });
    return {
      ok: true,
      message: `Reverted hunk ${target.index} of ${target.path}. The tracked edits were kept at ${recoveryRef}.`,
      recoveryRef,
    };
  } catch (err) {
    return { ok: false, message: `Revert failed: ${messageOf(err)}`.slice(0, 300) };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
