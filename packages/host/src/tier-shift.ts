import type { RepoSignals } from "@iris/router";
import { sourceOf } from "./route-source.js";

/** The four routing tiers, cheapest first. Expensive is the top price band (it was Max); Free is $0 local models. */
export type Tier = "free" | "savings" | "balanced" | "expensive";
export const TIERS: readonly Tier[] = ["free", "savings", "balanced", "expensive"];

/**
 * Tier names saved before the collapse to three tiers. "performance" becomes Balanced, the tier its models now sit in
 * (its median AA score was below Balanced's); "max" becomes Expensive.
 */
const LEGACY_TIER: Readonly<Record<string, Tier>> = {
  performance: "balanced",
  max: "expensive",
};

/** A tier name, read from current or pre-collapse data. Anything else is null. */
function tierName(value: unknown): Tier | null {
  if (typeof value !== "string") return null;
  if ((TIERS as readonly string[]).includes(value)) return value as Tier;
  return LEGACY_TIER[value] ?? null;
}

/** The reply tier a bot answers at when none is set. The coding chat's default is the same. */
export const DEFAULT_REPLY_TIER: Tier = "balanced";

/** A tier name from stored or phone data, or null when it is not one of the three. Old names map to their new tier. */
export function parseTier(value: unknown): Tier | null {
  return tierName(value);
}

/** The tiers a stored list names, cheapest first. Unknown names drop out, and a list that would switch off every tier is ignored. */
export function parseDisabledTiers(value: unknown): Tier[] {
  if (!Array.isArray(value)) return [];
  const named = new Set(value.map(tierName));
  const off = TIERS.filter((t) => named.has(t));
  return off.length >= TIERS.length ? [] : off;
}

/** The enabled tier closest to `tier`: itself, else the next one down, else the next one up. */
export function snapTier(tier: Tier, disabled: readonly Tier[] = []): Tier {
  if (!disabled.includes(tier)) return tier;
  const i = TIERS.indexOf(tier);
  for (let j = i - 1; j >= 0; j -= 1) if (!disabled.includes(TIERS[j]!)) return TIERS[j]!;
  for (let j = i + 1; j < TIERS.length; j += 1) if (!disabled.includes(TIERS[j]!)) return TIERS[j]!;
  return tier;
}

/** Same thresholds as the Stage 1 diff override: a bigger change is at least Balanced work. */
export const BIG_DIFF_LINES = 400;
export const BIG_DIFF_FILES = 8;
/** A change this small, with nothing failing, can step down a tier. */
export const SMALL_DIFF_LINES = 50;
export const SMALL_DIFF_FILES = 2;

export type TierShiftInput = {
  /** The tier the route started on. Mid-run de-escalation never goes below it. */
  floor: Tier;
  /** The tier the run is on now. */
  current: Tier;
  /** Failures seen on the current tier (a model erred mid-run). */
  failuresOnTier: number;
  /** The repo's pending change, re-read at the moment of the shift. */
  repo: RepoSignals;
  /** Tiers the user switched off. A shift never lands on one. */
  disabled?: readonly Tier[];
};

export type TierShift = {
  tier: Tier;
  move: "up" | "down" | "hold";
  reason: string;
};

/**
 * Mid-run escalation or de-escalation (pure). Escalate one tier when the work is failing or the change is big;
 * step down one tier when the change is small, nothing failed, and the run sits above its floor.
 */
export function shiftTier(input: TierShiftInput): TierShift {
  const i = TIERS.indexOf(input.current);
  const floorIdx = TIERS.indexOf(input.floor);
  const lines = input.repo.diffLines ?? 0;
  const files = input.repo.diffFileCount ?? input.repo.files?.length ?? 0;
  const failing = input.failuresOnTier > 0;
  const big = lines > BIG_DIFF_LINES || files > BIG_DIFF_FILES;

  const off = input.disabled ?? [];

  if (failing || big) {
    if (i >= TIERS.length - 1)
      return { tier: input.current, move: "hold", reason: "already at Expensive" };
    const up = TIERS.slice(i + 1).find((t) => !off.includes(t));
    if (!up) return { tier: input.current, move: "hold", reason: "no higher tier is switched on" };
    const why = failing ? "a model failed mid-run" : "the change is large";
    return { tier: up, move: "up", reason: `escalated: ${why}` };
  }
  const small = lines <= SMALL_DIFF_LINES && files <= SMALL_DIFF_FILES;
  if (small && i > floorIdx) {
    const down = TIERS.slice(floorIdx, i)
      .reverse()
      .find((t) => !off.includes(t));
    if (down) return { tier: down, move: "down", reason: "stepped down: the change is small" };
  }
  return { tier: input.current, move: "hold", reason: "kept the current tier" };
}

/**
 * Puts the new tier's models right after the model that just stopped, so the failover loop tries them next.
 * Models already in the order are skipped. When `preserveSource` is true, each inserted model lands inside
 * its own source group (after `stopped` when same source, else at the tail of its matching source group)
 * so source order never scrambles mid-run (S90-05). Mutates and returns `order`.
 */
export function insertAfter<
  T extends {
    id: string;
    leg?: string | undefined;
    label?: string | undefined;
    vendor?: string | undefined;
  },
>(order: T[], stopped: T, extra: T[], opts?: { preserveSource?: boolean }): T[] {
  const fresh = extra.filter((m) => !order.some((o) => o.id === m.id));
  if (!opts?.preserveSource || !stopped.leg) {
    const at = order.findIndex((o) => o.id === stopped.id);
    order.splice(at + 1, 0, ...fresh);
    return order;
  }
  const stoppedSrc = sourceOf({
    id: stopped.id,
    leg: stopped.leg,
    label: stopped.label,
    vendor: stopped.vendor,
  });
  const sameSrc: T[] = [];
  const otherSrc: T[] = [];
  for (const m of fresh) {
    const src = m.leg
      ? sourceOf({ id: m.id, leg: m.leg, label: m.label, vendor: m.vendor })
      : stoppedSrc;
    if (src === stoppedSrc) sameSrc.push(m);
    else otherSrc.push(m);
  }
  const at = order.findIndex((o) => o.id === stopped.id);
  order.splice(at + 1, 0, ...sameSrc);
  for (const m of otherSrc) {
    const mSrc = m.leg
      ? sourceOf({ id: m.id, leg: m.leg, label: m.label, vendor: m.vendor })
      : stoppedSrc;
    let lastInGroup = -1;
    for (let i = 0; i < order.length; i += 1) {
      const o = order[i]!;
      if (o.leg && sourceOf({ id: o.id, leg: o.leg, label: o.label, vendor: o.vendor }) === mSrc) {
        lastInGroup = i;
      }
    }
    if (lastInGroup >= 0) order.splice(lastInGroup + 1, 0, m);
    else order.push(m);
  }
  return order;
}

export type RungShiftInput = {
  /** The rung index the route started on. A mid-run step down never goes below it. */
  floor: number;
  /** The rung the run is on now. */
  current: number;
  /** The dearest rung's index, -1 when the ladder is empty. */
  top: number;
  /** Failures seen on the current rung. */
  failuresOnTier: number;
  /** The repo's pending change, re-read at the moment of the shift. */
  repo: RepoSignals;
};

export type RungShift = {
  index: number;
  move: "up" | "down" | "hold";
  reason: string;
};

/**
 * Mid-run move on the rung ladder: one rung, not one band. Escalate one rung when the work is failing or the change is
 * big; step down one rung when the change is small, nothing failed, and the run sits above its floor. The same
 * thresholds as shiftTier.
 */
export function shiftRung(input: RungShiftInput): RungShift {
  const { current, top } = input;
  if (top < 0) return { index: current, move: "hold", reason: "the ladder is empty" };
  const lines = input.repo.diffLines ?? 0;
  const files = input.repo.diffFileCount ?? input.repo.files?.length ?? 0;
  const failing = input.failuresOnTier > 0;
  const big = lines > BIG_DIFF_LINES || files > BIG_DIFF_FILES;
  if (failing || big) {
    if (current >= top) return { index: current, move: "hold", reason: "already at the top rung" };
    const why = failing ? "a model failed mid-run" : "the change is large";
    return { index: current + 1, move: "up", reason: `escalated: ${why}` };
  }
  const small = lines <= SMALL_DIFF_LINES && files <= SMALL_DIFF_FILES;
  if (small && current > input.floor) {
    return { index: current - 1, move: "down", reason: "stepped down: the change is small" };
  }
  return { index: current, move: "hold", reason: "kept the current rung" };
}

/**
 * The tier a difficulty 1-5 stands for, for the callers that still speak tiers (bot replies, logs, and routes with no
 * AA ladder): 1 is Savings, 2 and 3 are Balanced, 4 and 5 are Expensive.
 */
export function tierForDifficulty(difficulty: number): Tier {
  if (difficulty <= 1) return "savings";
  if (difficulty <= 3) return "balanced";
  return "expensive";
}

/** The difficulty a tier starts at, for a tier named by a preset or an old triage result. */
export const DIFFICULTY_FOR_TIER: Readonly<Record<Tier, number>> = {
  free: 1,
  savings: 1,
  balanced: 3,
  expensive: 4,
};
