/** Normalized remaining figures for phone meters and the CLI. */
export type UsageOk = {
  ok: true;
  product: "cursor" | "grok" | "antigravity";
  /** How the reading was taken (never includes secrets). */
  method: string;
  at: number;
  email?: string | null;
  h5Left: number | null;
  d7Left: number | null;
  reset5h: string | null;
  reset7d: string | null;
  /** Prepaid credits left (xAI), or Antigravity credits. */
  credits: number | null;
  detail?: string | null;
};

export type UsageErr = {
  ok: false;
  product: "cursor" | "grok" | "antigravity";
  method: string;
  at: number;
  reason: string;
};

export type UsageResult = UsageOk | UsageErr;

export function leftFromUsedPct(used: number): number {
  return Math.max(0, Math.min(100, Math.round(100 - used)));
}

/** "4h 41m", "3d 9h", "38m", or "now". */
export function resetLabel(isoOrMs: string | number | undefined, now: number): string | null {
  if (isoOrMs === undefined || isoOrMs === "") return null;
  const end = typeof isoOrMs === "number" ? isoOrMs : Number(isoOrMs) || Date.parse(isoOrMs);
  if (!Number.isFinite(end)) return null;
  const ms = end - now;
  if (ms <= 0) return "now";
  const mins = Math.floor(ms / 60_000);
  const days = Math.floor(mins / 1440);
  const hours = Math.floor((mins % 1440) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins % 60}m`;
  return `${mins}m`;
}
