import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { irisDir } from "./pool-context.js";
import { jsonObject, readStateFile } from "./state-file.js";

export interface InflightRunRecord {
  id: string;
  chatKey: string;
  repoPath: string;
  prompt: string;
  mode?: string;
  stepsCompleted: string[];
  updatedAt: string;
}

function filePath(): string {
  return join(irisDir(), "inflight-runs.json");
}

/** Rule R-02: an unreadable registry is kept aside by readStateFile. It throws when it cannot be kept aside. */
function readAll(): Record<string, InflightRunRecord> {
  return readStateFile(filePath(), {} as Record<string, InflightRunRecord>, (text) =>
    jsonObject<Record<string, InflightRunRecord>>(text),
  );
}

/**
 * The registry, or null when it cannot be read and kept aside. The registry is advisory, so the caller skips its write
 * and logs why. The unreadable file stays where it is, and nothing is written over it.
 */
function readOrSkip(action: string): Record<string, InflightRunRecord> | null {
  try {
    return readAll();
  } catch (err) {
    console.error(
      `[iris] in-flight run registry not updated (${action}): ${err instanceof Error ? err.message : String(err)}`,
    );
    return null;
  }
}

function writeAll(map: Record<string, InflightRunRecord>): void {
  try {
    const dir = irisDir();
    mkdirSync(dir, { recursive: true });
    writeFileSync(filePath(), JSON.stringify(map, null, 2), "utf8");
  } catch (err) {
    // A failed write must show in the host log: a stop or restart check reads this file, and a silent gap would
    // look like "no run is live".
    console.error(
      `[iris] could not write the in-flight run registry: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
}

export const STALE_INFLIGHT_MS = 24 * 60 * 60 * 1000;

function pruneMap(all: Record<string, InflightRunRecord>, maxAgeMs = STALE_INFLIGHT_MS): boolean {
  const cutoff = Date.now() - maxAgeMs;
  let removed = false;
  for (const [id, rec] of Object.entries(all)) {
    const ts = Date.parse(rec?.updatedAt || "");
    if (!Number.isFinite(ts) || ts < cutoff) {
      delete all[id];
      removed = true;
    }
  }
  return removed;
}

/** Save or update an in-flight coding run so it can be resumed if Iris quits mid-turn. */
export function saveInflightRun(run: InflightRunRecord): void {
  const all = readOrSkip(`save ${run.id}`);
  if (!all) return;
  pruneMap(all);
  all[run.id] = { ...run, updatedAt: new Date().toISOString() };
  writeAll(all);
}

/** Remove an in-flight run record once the turn finishes or is explicitly dismissed. */
export function clearInflightRun(id: string): void {
  const all = readOrSkip(`clear ${id}`);
  if (!all || !(id in all)) return;
  delete all[id];
  writeAll(all);
}

/** Remove stale interrupted run records older than maxAgeMs and return how many were dropped. */
export function pruneStaleInflightRuns(maxAgeMs = STALE_INFLIGHT_MS): number {
  const all = readOrSkip("prune");
  if (!all) return 0;
  const before = Object.keys(all).length;
  if (!pruneMap(all, maxAgeMs)) return 0;
  writeAll(all);
  return before - Object.keys(all).length;
}

/** List interrupted in-flight runs saved on disk (automatically pruning stale entries >24h). */
export function listInflightRuns(): InflightRunRecord[] {
  const all = readOrSkip("list");
  if (!all) return [];
  if (pruneMap(all)) writeAll(all);
  return Object.values(all).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
