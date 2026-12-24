import { readFileSync, statSync } from "node:fs";
import { canonicalModelKey } from "./benchmark-ladder.js";
import { benchmarkSnapshotPath } from "./benchmark-snapshot.js";

/** One AA coding model: its output price (USD per million tokens) and its coding score, or null when AA gives none. */
export interface AaRow {
  price: number;
  score: number | null;
}

/** The AA table the router and the cost estimate read, with the age of the snapshot it came from. */
export interface AaTableState {
  /** Keyed by canonicalModelKey() of the AA model name. */
  table: ReadonlyMap<string, AaRow>;
  /** When the snapshot was saved (epoch ms), or null when no snapshot has been read. */
  savedAt: number | null;
}

/** A snapshot older than this is stale: the daily job should have rewritten it by now, and the host retries every hour. */
export const SNAPSHOT_STALE_AFTER_MS = 36 * 60 * 60 * 1000;

/** How often the cached table looks at the snapshot file again. A refresh lands hours apart, so this only bounds reads. */
const RECHECK_MS = 10_000;

interface Cache {
  path: string | null;
  stamp: string;
  table: Map<string, AaRow>;
  savedAt: number | null;
  checkedAt: number;
}

let cache: Cache | null = null;

/** The AA table from a parsed snapshot: its aaCoding rows, or the coding category when a snapshot predates aaCoding. */
export function aaTableFromSnapshot(snapshot: unknown): Map<string, AaRow> {
  const table = new Map<string, AaRow>();
  const doc = (snapshot ?? {}) as {
    aaCoding?: unknown;
    byCategory?: { aa_coding_agent?: unknown };
  };
  const legacy = doc.byCategory?.aa_coding_agent;
  const rows: unknown[] = Array.isArray(doc.aaCoding)
    ? doc.aaCoding
    : Array.isArray(legacy)
      ? legacy
      : [];
  for (const raw of rows) {
    const row = raw as { name?: unknown; cost?: unknown; score?: unknown } | null;
    if (!row || typeof row.name !== "string") continue;
    if (row.cost === null || row.cost === undefined || row.cost === "") continue;
    const key = canonicalModelKey(row.name);
    const price = Number(row.cost);
    if (!key || table.has(key) || !Number.isFinite(price) || price < 0) continue;
    const score = Number(row.score);
    table.set(key, { price, score: Number.isFinite(score) ? score : null });
  }
  return table;
}

/**
 * The AA table, read from the snapshot the daily job writes. A new snapshot changes the tiers on the next check, with no
 * rebuild and no restart. A snapshot that is missing, half-written, or has no coding rows keeps the last good table, so
 * the ladder never empties.
 */
export function aaTableState(now = Date.now()): AaTableState {
  if (cache && now - cache.checkedAt < RECHECK_MS) return cache;
  const path = benchmarkSnapshotPath();
  let stamp = "";
  if (path) {
    try {
      const st = statSync(path);
      stamp = `${st.mtimeMs}:${st.size}`;
    } catch {
      // Gone between the existence check and the stat: fall through to the no-file case.
    }
  }
  if (!path || !stamp) {
    if (cache) {
      cache.checkedAt = now;
      return cache;
    }
    cache = { path: null, stamp: "", table: new Map(), savedAt: null, checkedAt: now };
    return cache;
  }
  if (cache && cache.path === path && cache.stamp === stamp) {
    cache.checkedAt = now;
    return cache;
  }
  let snapshot: unknown;
  try {
    snapshot = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    // Half-written or unreadable: keep the last good table and read the file again at the next check.
    if (cache) {
      cache.checkedAt = now;
      return cache;
    }
    cache = { path, stamp: "", table: new Map(), savedAt: null, checkedAt: now };
    return cache;
  }
  const table = aaTableFromSnapshot(snapshot);
  if (table.size === 0 && cache && cache.table.size > 0) {
    // A snapshot with no coding rows is an empty refresh, not a retirement of every model: keep the last good table.
    cache.checkedAt = now;
    return cache;
  }
  const savedAt = (snapshot as { savedAt?: unknown }).savedAt;
  cache = {
    path,
    stamp,
    table,
    savedAt: typeof savedAt === "number" ? savedAt : null,
    checkedAt: now,
  };
  return cache;
}

/** Whether a snapshot saved at `savedAt` is stale: no savedAt at all, or older than SNAPSHOT_STALE_AFTER_MS. */
export function snapshotIsStale(savedAt: number | null, now = Date.now()): boolean {
  return savedAt === null || now - savedAt > SNAPSHOT_STALE_AFTER_MS;
}

/** Whether the snapshot the router is using is stale now. */
export function aaTableIsStale(now = Date.now()): boolean {
  return snapshotIsStale(aaTableState(now).savedAt, now);
}

/** Test seam: forget the cached table, so the next read starts from the file. */
export function resetAaTableCache(): void {
  cache = null;
}
