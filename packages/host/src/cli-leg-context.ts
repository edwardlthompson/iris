import type { CliTurnUsage } from "./cli-usage.js";

/**
 * The context window each command-line leg last reported, as a share of its size. It is kept in memory only:
 * a context window belongs to a live session, so a restart starts with no reading, as the dial should.
 */
const latest = new Map<string, { used: number; size: number }>();

/** Keeps a turn's context reading for its leg. A turn that reported none keeps the previous reading. */
export function rememberLegContext(leg: string, turn: CliTurnUsage | null): void {
  const used = turn?.contextUsed;
  const size = turn?.contextSize;
  if (used === undefined || !size) return;
  latest.set(leg, { used, size });
}

/** The share of the context window in use after the leg's last turn, 0 to 100. Null until a turn reports one. */
export function legContextPct(leg: string): number | null {
  const reading = latest.get(leg);
  if (!reading) return null;
  return Math.min(100, Math.max(0, Math.round((reading.used / reading.size) * 100)));
}
