/**
 * Cloud (pool) spend by month, by day and by model, kept in pool-spend.json (BUILD_PLAN #30). A new month or day
 * starts its own totals. The daily cap uses the day total. Days and months are the host's local calendar, so a day
 * ends at local midnight. Pure: no file access, so the caller reads and writes.
 */

export type PathSpend = { usd: number; tokens: number };

export type PoolSpendRecord = {
  /** The local month the month total is for, as YYYY-MM. */
  month: string;
  spentUsd: number;
  /** The local day the day total is for, as YYYY-MM-DD. */
  day: string;
  dayUsd: number;
  /** Today's spend per model id, in the order each model was first spent on. */
  paths: Record<string, PathSpend>;
};

const round6 = (n: number): number => Math.round(n * 1_000_000) / 1_000_000;
const pad2 = (n: number): string => String(n).padStart(2, "0");
// The host's local calendar: the user's own day and month, not UTC (BUILD_PLAN #30, decision (c)).
const monthKeyOf = (now: Date): string => `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
const dayKeyOf = (now: Date): string => `${monthKeyOf(now)}-${pad2(now.getDate())}`;

export function emptyPoolSpend(now: Date): PoolSpendRecord {
  return { month: monthKeyOf(now), spentUsd: 0, day: dayKeyOf(now), dayUsd: 0, paths: {} };
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function pathsFrom(value: unknown): Record<string, PathSpend> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, PathSpend> = {};
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    out[id] = { usd: finiteOr(row.usd, 0), tokens: finiteOr(row.tokens, 0) };
  }
  return out;
}

/**
 * Reads a stored record for `now`. A stored month total or day total from an earlier period is dropped, and a record
 * with no day fields (an older file) reads as a fresh day.
 */
export function normalizePoolSpend(raw: unknown, now: Date): PoolSpendRecord {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const month = monthKeyOf(now);
  const day = dayKeyOf(now);
  const sameMonth = r.month === month;
  const sameDay = sameMonth && r.day === day;
  return {
    month,
    spentUsd: sameMonth ? finiteOr(r.spentUsd, 0) : 0,
    day,
    dayUsd: sameDay ? finiteOr(r.dayUsd, 0) : 0,
    paths: sameDay ? pathsFrom(r.paths) : {},
  };
}

/** Adds one cost for `now`. A zero, negative or non-finite cost changes nothing. */
export function addPoolSpend(
  rec: PoolSpendRecord,
  spend: { usd: number; tokens?: number; model?: string },
  now: Date,
): PoolSpendRecord {
  const cur = normalizePoolSpend(rec, now);
  if (!Number.isFinite(spend.usd) || spend.usd <= 0) return cur;
  const paths = { ...cur.paths };
  if (spend.model) {
    const prev = paths[spend.model] ?? { usd: 0, tokens: 0 };
    const tokens = Math.max(0, Math.round(spend.tokens ?? 0));
    paths[spend.model] = { usd: round6(prev.usd + spend.usd), tokens: prev.tokens + tokens };
  }
  return {
    ...cur,
    spentUsd: round6(cur.spentUsd + spend.usd),
    dayUsd: round6(cur.dayUsd + spend.usd),
    paths,
  };
}

/** The cost spent today, for `now`. */
export function poolDaySpendUsd(rec: PoolSpendRecord, now: Date): number {
  return normalizePoolSpend(rec, now).dayUsd;
}

/** Today's spend per model, as rows with the model id, its dollars and its tokens. */
export function poolPathSpend(
  rec: PoolSpendRecord,
  now: Date,
): { id: string; usd: number; tokens: number }[] {
  return Object.entries(normalizePoolSpend(rec, now).paths).map(([id, s]) => ({
    id,
    usd: s.usd,
    tokens: s.tokens,
  }));
}

/**
 * What the daily cap has left for cloud spend. Null when no cap is set: a null cap, or a cap of zero,
 * which is the phone's "no cap" choice. Never below zero.
 */
export function cloudRemainingUsd(capUsd: number | null, spentTodayUsd: number): number | null {
  if (capUsd === null || capUsd <= 0) return null;
  return Math.max(0, round6(capUsd - spentTodayUsd));
}
