import { creditHoldNotes, holdUntil, releaseHold } from "./credit-memory.js";
import { rowIdsForQuota } from "./model-ladder.js";
import { parseResetText } from "./reset-time.js";

/** The usage fields a hold is read from: one product of the usage meters. */
export type HoldProduct = {
  id: string;
  name: string;
  h5Left: number | null;
  d7Left: number | null;
  reset5h?: string | null | undefined;
  reset7d?: string | null | undefined;
  /** When the reading was taken. The reset times count from here. */
  asOf?: number | null | undefined;
};

export type UsageHold = { quota: string; until: number; note: string };

/** The usage meter behind each ladder family. A product that is not listed here never holds a model. */
const FAMILY_OF: Record<string, string> = {
  "agy-claude": "ag-claudegpt",
  "agy-gemini": "ag-gemini",
  claude: "claude",
  cursor: "cursor",
};

/** The ladder family a usage product feeds, or undefined when no ladder model depends on it. */
export function familyOf(productId: string): string | undefined {
  return FAMILY_OF[productId];
}

/** The note a hold carries, such as "Antigravity · Claude is out of quota until Dec 5, 10:16 AM." */
export function holdNote(name: string, until: number): string {
  const when = new Date(until).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
  return `${name} is out of quota until ${when}.`;
}

/**
 * The holds a usage reading implies. A family whose 5-hour or weekly window is empty is out until that window
 * resets, counted from the reading. When both windows are empty, the family waits for the later reset. An empty
 * window whose reset is not timed (such as "period") gives no hold, so a guess never blocks a model.
 */
export function holdsFromUsage(products: readonly HoldProduct[], now: number): UsageHold[] {
  const out: UsageHold[] = [];
  for (const p of products) {
    const quota = familyOf(p.id);
    if (!quota) continue;
    const readAt = p.asOf ?? now;
    const resets: number[] = [];
    let untimed = false;
    const windows: Array<readonly [number | null, string | null | undefined]> = [
      [p.h5Left, p.reset5h],
      [p.d7Left, p.reset7d],
    ];
    for (const [left, reset] of windows) {
      if (left !== 0) continue;
      const span = parseResetText(reset ?? "");
      if (span === null) untimed = true;
      else resets.push(readAt + span);
    }
    if (untimed || resets.length === 0) continue;
    const until = Math.max(...resets);
    out.push({ quota, until, note: holdNote(p.name, until) });
  }
  return out;
}

/** The note a usage hold carries (see holdNote). A credit refusal's note never matches it. */
const USAGE_HOLD_NOTE = / is out of quota until /;

/**
 * Holds every ladder model in the families a reading shows as empty, until the reset. The holds go to the hold
 * file, so they survive a restart. Returns the holds it applied.
 */
export function applyUsageHolds(products: readonly HoldProduct[], now: number): UsageHold[] {
  const holds = holdsFromUsage(products, now);
  const held = new Set(holds.map((h) => h.quota));
  for (const hold of holds) {
    for (const id of rowIdsForQuota(hold.quota)) holdUntil(id, hold.until, hold.note);
  }
  // A hold an older reading set outlives that reading. When a fresh reading shows both windows of its family with
  // quota left, the family is no longer out, so its usage hold is lifted now rather than at the old reset time.
  // A window that is unknown, or empty, never lifts a hold. Credit holds carry no usage note and are left alone.
  const notes = creditHoldNotes(now);
  for (const p of products) {
    const quota = familyOf(p.id);
    if (!quota || held.has(quota)) continue;
    const bothWindowsHaveQuota =
      typeof p.h5Left === "number" && p.h5Left > 0 && typeof p.d7Left === "number" && p.d7Left > 0;
    if (!bothWindowsHaveQuota) continue;
    for (const id of rowIdsForQuota(quota)) {
      const note = notes[id];
      if (note !== undefined && USAGE_HOLD_NOTE.test(note)) releaseHold(id);
    }
  }
  return holds;
}
