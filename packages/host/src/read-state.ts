import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { ReadStateSchema, type ReadState } from "@iris/protocol";

/** Path to the host's synced read-state file (respects IRIS_HOME for tests and portable installs). */
export function readStatePath(): string {
  const home = process.env.IRIS_HOME || join(homedir(), ".iris");
  return join(home, "read-state.json");
}

/** Merge a single thread's timestamp using last-write-wins (higher epoch-ms always wins). */
export function mergeReadMark(state: ReadState, threadKey: string, lastReadAt: number): ReadState {
  const key = threadKey.trim();
  const ts = Math.trunc(lastReadAt);
  if (!key || !Number.isFinite(ts) || ts < 0) return state;
  const prev = state[key] ?? 0;
  if (ts <= prev) return state;
  return { ...state, [key]: ts };
}

/** Load the validated read-state map from disk, returning `{}` when missing or invalid. */
export function loadHostReadState(file = readStatePath()): ReadState {
  if (!existsSync(file)) return {};
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    const parsed = ReadStateSchema.safeParse(raw);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

/** Atomically write the read-state map to disk. */
export function saveHostReadState(state: ReadState, file = readStatePath()): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(state, null, 2) + "\n", "utf8");
  renameSync(tmp, file);
}

/** Apply one validated mark onto disk and return `{ state, changed }` for broadcasting. */
export function applyHostReadMark(
  threadKey: string,
  lastReadAt: number,
  file = readStatePath(),
): { state: ReadState; changed: boolean } {
  const cur = loadHostReadState(file);
  const next = mergeReadMark(cur, threadKey, lastReadAt);
  const changed = next !== cur;
  if (changed) saveHostReadState(next, file);
  return { state: next, changed };
}
