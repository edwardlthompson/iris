import { legPriority, type LadderModel } from "./model-ladder.js";
import type { AaCategoryLadders, AaRoutingCategory } from "./benchmark-ladder.js";
import { aaScoreOf, aaScoresFor } from "./aa-order.js";
import { TIERS, type Tier } from "./tier-shift.js";

export type LadderPlanModel = {
  id: string;
  label: string;
  leg: LadderModel["leg"];
  tier: Tier;
  /** The model's Artificial Analysis score on the category, or null when AA does not list it. */
  aaScore: number | null;
};

export type LadderPlanTier = { tier: Tier; models: LadderPlanModel[] };
export type LadderPlanComplication = {
  category: AaRoutingCategory;
  title: string;
  models: LadderPlanModel[];
};

export type LadderPlan = {
  /** True when live AA ladders were available; false means the lists fall back to leg order only. */
  aaAvailable: boolean;
  tiers: LadderPlanTier[];
  complications: LadderPlanComplication[];
};

/** The complication types a prompt can fall into, in the order the settings page lists them. */
export const COMPLICATION_TITLES: ReadonlyArray<[AaRoutingCategory, string]> = [
  ["aa_coding_agent", "Coding agent work"],
  ["aa_agentic", "Multi-step agent tasks"],
  ["aa_terminal_bench", "Terminal and shell work"],
  ["aa_frontiercode", "Hard frontier coding"],
  ["aa_reasoning", "Reasoning"],
  ["aa_math", "Math and proofs"],
  ["aa_knowledge", "Knowledge questions"],
  ["design", "Design and UI"],
];

function toPlanModel(m: LadderModel, aa: Record<string, number> | undefined): LadderPlanModel {
  return {
    id: m.id,
    label: m.label,
    leg: m.leg,
    tier: m.level,
    aaScore: aaScoreOf(m, aa),
  };
}

/** Best AA score first; unscored models after the scored ones; then native leg, then tokens left. */
function byPlan(aa: Record<string, number> | undefined) {
  return (a: LadderModel, b: LadderModel) =>
    (aaScoreOf(b, aa) ?? -1) - (aaScoreOf(a, aa) ?? -1) ||
    legPriority(b) - legPriority(a) ||
    b.remainingPct - a.remainingPct;
}

/**
 * The model ladder as the settings page shows it: the funded models at each performance tier, and the funded
 * models for each complication type. Both lists are ordered by AA score only.
 */
export function buildLadderPlan(
  models: LadderModel[],
  ladders: Partial<AaCategoryLadders> | undefined,
): LadderPlan {
  const funded = models.filter((m) => m.remainingPct > 0);
  const codingAa = aaScoresFor("aa_coding_agent", ladders);
  let bestLowerScore = -1;
  const tiers = TIERS.map((tier) => {
    const band = funded
      .filter((m) => {
        if (m.level !== tier) return false;
        const s = aaScoreOf(m, codingAa);
        return s === null || bestLowerScore < 0 || s >= bestLowerScore;
      })
      .sort(byPlan(codingAa));
    for (const m of band) {
      const s = aaScoreOf(m, codingAa);
      if (s !== null && s > bestLowerScore) bestLowerScore = s;
    }
    return { tier, models: band.map((m) => toPlanModel(m, codingAa)) };
  });
  const complications = COMPLICATION_TITLES.map(([category, title]) => {
    const aa = aaScoresFor(category, ladders);
    const ranked = [...funded].sort(byPlan(aa));
    return { category, title, models: ranked.map((m) => toPlanModel(m, aa)) };
  });
  return { aaAvailable: Boolean(ladders), tiers, complications };
}
