const HOUR_MS = 3_600_000;
const UNIT_MS: Record<string, number> = { d: 24 * HOUR_MS, h: HOUR_MS, m: 60_000, s: 1_000 };
// A unit ends where a letter does not follow it, so "129h49m5s" reads as three durations, not one.
const DURATION = /(\d+)\s*([dhms])(?![a-z])/gi;

/**
 * The length of a reset time, such as "5d 7h", "2h 32m" or "Resets in 129h49m5s", or null when the text holds
 * no duration. Words such as "period" or "included" give null, so the caller knows the reset is not timed.
 */
export function parseResetText(text: string): number | null {
  let total = 0;
  let found = false;
  for (const m of text.matchAll(DURATION)) {
    found = true;
    total += Number(m[1] ?? 0) * (UNIT_MS[(m[2] ?? "").toLowerCase()] ?? 0);
  }
  return found ? total : null;
}
