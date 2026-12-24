import { closeSync, existsSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { irisHome } from "./iris-home.js";

/**
 * Rule R-01 (docs/IRIS_RULES.md): a run is live when its stream was written recently and its last event is not `end`.
 * A stop or restart check reads the stream folder, because the in-flight registry did not list a live coding run.
 * A run that stops writing without an `end` event counts as live for this window, which errs on the side of not
 * stopping the host.
 */
export const LIVE_RUN_WINDOW_MS = 30 * 60 * 1000;

export type LiveStreamRun = { id: string; lastKind: string | null; modifiedAt: number };

/** The run-stream folder: IRIS_STREAM_DIR, else <IRIS_HOME>/stream (the same rule the stream writer uses). */
export function runStreamDir(): string {
  return process.env.IRIS_STREAM_DIR ?? join(irisHome(), "stream");
}

/** The last ~64 KB of a file as text, so a long stream is never read whole. */
function readTail(file: string, bytes = 64 * 1024): string {
  const size = statSync(file).size;
  const start = Math.max(0, size - bytes);
  const fd = openSync(file, "r");
  try {
    const buffer = Buffer.alloc(size - start);
    readSync(fd, buffer, 0, buffer.length, start);
    return buffer.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

/** The `kind` of one stream line, or undefined when the line is not complete JSON (a write in progress). */
function kindOfLine(line: string): string | null | undefined {
  try {
    const event = JSON.parse(line) as { kind?: unknown };
    return typeof event.kind === "string" ? event.kind : null;
  } catch {
    return undefined;
  }
}

function lastKindOf(file: string): string | null {
  const lines = readTail(file)
    .split(/\r?\n/)
    .filter((line) => line.trim() !== "");
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const kind = kindOfLine(lines[i]!);
    if (kind !== undefined) return kind;
  }
  return null;
}

/** Runs that look live right now, from the stream folder alone. */
export function liveStreamRuns(nowMs = Date.now(), dir = runStreamDir()): LiveStreamRun[] {
  if (!existsSync(dir)) return [];
  const runs: LiveStreamRun[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".jsonl")) continue;
    const file = join(dir, name);
    const modifiedAt = statSync(file).mtimeMs;
    if (nowMs - modifiedAt > LIVE_RUN_WINDOW_MS) continue;
    const lastKind = lastKindOf(file);
    if (lastKind === "end") continue;
    runs.push({ id: name.slice(0, -".jsonl".length), lastKind, modifiedAt });
  }
  return runs;
}
