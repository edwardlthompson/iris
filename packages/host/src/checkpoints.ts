import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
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

function readAll(): RepoCheckpoint[] {
  const file = checkpointsFile();
  if (!existsSync(file)) return [];
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return Array.isArray(raw) ? (raw as RepoCheckpoint[]) : [];
  } catch {
    return [];
  }
}

function writeAll(items: RepoCheckpoint[]): void {
  try {
    writeFileSync(checkpointsFile(), JSON.stringify(items.slice(-30), null, 2), "utf8");
  } catch {
    /* ignore */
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
): Promise<{ ok: boolean; message: string; checkpoint?: RepoCheckpoint }> {
  const absRoot = resolve(root);
  const list = listCheckpoints(absRoot);
  const cp = id ? list.find((c) => c.id === id) : list[0];
  if (!cp) return { ok: false, message: "No checkpoint found for this repo." };
  try {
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
    return {
      ok: true,
      message: `Rewound repo to checkpoint ${cp.id} (${cp.label || "pre-turn snapshot"}).`,
      checkpoint: cp,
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
  const file = stepCheckpointsPath();
  if (!existsSync(file)) return [];
  try {
    const rows = JSON.parse(readFileSync(file, "utf8")) as StepCheckpoint[];
    if (!Array.isArray(rows)) return [];
    if (!root) return rows;
    const abs = resolve(root);
    return rows.filter((r) => r.root === abs);
  } catch {
    return [];
  }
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
