import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

/**
 * Models that are out of usage: Claude Code refused them for lack of credits, or a leg reported its quota spent.
 * A held model is skipped until its hold ends, so the next prompts go to the next model instead of asking the
 * held one again. A hold with a reset time lasts until that time. When a hold file is configured (the host does
 * this at start), holds are written there, so a restart keeps them.
 */
export const CREDIT_HOLD_MS = 15 * 60_000;

type Hold = { until: number; note: string };
const holds = new Map<string, Hold>();
let holdFile: string | null = null;

/**
 * Where holds are kept between restarts, or null to keep them in memory only. Loads the holds that have not ended
 * yet, so a restart brings back a model that is still out of quota.
 */
export function configureHoldFile(file: string | null, now = Date.now()): void {
  holdFile = file;
  holds.clear();
  if (!file || !existsSync(file)) return;
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as { holds?: unknown };
    if (!Array.isArray(raw.holds)) return;
    for (const item of raw.holds as Array<{ id?: unknown; until?: unknown; note?: unknown }>) {
      if (typeof item.id === "string" && typeof item.until === "number" && item.until > now) {
        holds.set(item.id, {
          until: item.until,
          note: typeof item.note === "string" ? item.note : "",
        });
      }
    }
  } catch {
    // An unreadable file holds nothing. The next hold rewrites it.
  }
}

function save(): void {
  if (!holdFile) return;
  try {
    mkdirSync(dirname(holdFile), { recursive: true });
    const body = { holds: [...holds].map(([id, hold]) => ({ id, ...hold })) };
    const tmp = `${holdFile}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(body, null, 2)}\n`, "utf8");
    renameSync(tmp, holdFile);
  } catch {
    // Best effort: the holds still apply for this run.
  }
}

/** Holds a model for the next 15 minutes. A new refusal starts the 15 minutes again. */
export function holdForCredits(id: string, now: number, note = ""): void {
  holdUntil(id, now + CREDIT_HOLD_MS, note);
}

/** Holds a model until `until` (epoch ms), such as the time its quota resets. `note` says why, for the status. */
export function holdUntil(id: string, until: number, note = ""): void {
  const prev = holds.get(id);
  if (prev && prev.until === until && prev.note === note) return;
  holds.set(id, { until, note });
  save();
}

/** Lifts a model's hold before its time, such as a usage hold that a fresh reading has ended. Returns whether one was lifted. */
export function releaseHold(id: string): boolean {
  if (!holds.delete(id)) return false;
  save();
  return true;
}

function dropEnded(now: number): void {
  let dropped = false;
  for (const [id, hold] of holds) {
    if (hold.until <= now) {
      holds.delete(id);
      dropped = true;
    }
  }
  if (dropped) save();
}

/** The models on hold at `now`, each with the whole minutes left. Holds that have ended are dropped. */
export function creditHolds(now: number): Record<string, number> {
  dropEnded(now);
  const out: Record<string, number> = {};
  for (const [id, hold] of holds) out[id] = Math.ceil((hold.until - now) / 60_000);
  return out;
}

/** The note each model on hold carries, such as when its quota returns, at `now`. */
export function creditHoldNotes(now: number): Record<string, string> {
  dropEnded(now);
  const out: Record<string, string> = {};
  for (const [id, hold] of holds) {
    if (hold.note) out[id] = hold.note;
  }
  return out;
}

/** Clears every hold, in memory and in the hold file. Tests use it between cases. */
export function clearCreditHolds(): void {
  holds.clear();
  save();
}

/** Forgets the holds in memory only, as a restart does. The hold file keeps them. */
export function forgetHoldsInMemory(): void {
  holds.clear();
}
