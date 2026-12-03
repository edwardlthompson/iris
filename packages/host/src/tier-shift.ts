import type { RepoSignals } from "@iris/router";

/** The four routing tiers, cheapest first. */
export type Tier = "savings" | "balanced" | "performance" | "max";
export const TIERS: readonly Tier[] = ["savings", "balanced", "performance", "max"];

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

  if (failing || big) {
    if (i >= TIERS.length - 1)
      return { tier: input.current, move: "hold", reason: "already at Max" };
    const why = failing ? "a model failed mid-run" : "the change is large";
    return { tier: TIERS[i + 1]!, move: "up", reason: `escalated: ${why}` };
  }
  const small = lines <= SMALL_DIFF_LINES && files <= SMALL_DIFF_FILES;
  if (small && i > floorIdx) {
    return { tier: TIERS[i - 1]!, move: "down", reason: "stepped down: the change is small" };
  }
  return { tier: input.current, move: "hold", reason: "kept the current tier" };
}

/**
 * Puts the new tier's models right after the model that just stopped, so the failover loop tries them next.
 * Models already in the order are skipped. Mutates and returns `order`.
 */
export function insertAfter<T extends { id: string }>(order: T[], stopped: T, extra: T[]): T[] {
  const fresh = extra.filter((m) => !order.some((o) => o.id === m.id));
  const at = order.findIndex((o) => o.id === stopped.id);
  order.splice(at + 1, 0, ...fresh);
  return order;
}
