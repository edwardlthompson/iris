import { legPriority, type LadderModel } from "./model-ladder.js";
import type { AaCategoryLadders, AaRoutingCategory } from "./benchmark-ladder.js";
import { aaScoreOf, aaScoresFor, type AaScores } from "./aa-order.js";
import { aaPriceOf } from "./aa-tier.js";
import { isLocalLeg, resolveLocalScore, type LocalScoreMap } from "./local-score.js";
import { TIERS, type Tier } from "./tier-shift.js";

export type LadderPlanModel = {
  id: string;
  label: string;
  leg: LadderModel["leg"];
  tier: Tier;
  /** The model's Artificial Analysis score on the category, or null when AA does not list it. */
  aaScore: number | null;
  /** True when the model sits on the 1:1 Pareto frontier for this category. */
  frontier?: boolean;
  /** True when a local model fits the user's hardware and can be downloaded from Legs. */
  downloadable?: boolean;
};

/** One rung of a category's ladder, as the settings bar shows it. It holds no model id. */
export type LadderPlanRung = {
  /** Position on the ladder, 0 = cheapest. */
  index: number;
  label: string;
  leg: LadderModel["leg"];
  /** The AA score on the category. */
  score: number;
  /** The AA output price, USD per million tokens. */
  price: number;
  /** True when the model has quota left. Unfunded rungs are shown dimmed. */
  funded: boolean;
};

/** Where each preset's ceiling sits on a category's rungs, as a rung index. -1 when no rung is under the cap. */
export type LadderPlanCaps = { savings: number; balanced: number; expensive: number };

export type LadderPlanTier = { tier: Tier; models: LadderPlanModel[] };
export type LadderPlanComplication = {
  category: AaRoutingCategory;
  title: string;
  models: LadderPlanModel[];
  rungs: LadderPlanRung[];
  caps: LadderPlanCaps;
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

function toPlanModel(
  m: LadderModel,
  aa: Record<string, number> | undefined,
  frontierIds?: Set<string>,
): LadderPlanModel {
  return {
    id: m.id,
    label: m.label,
    leg: m.leg,
    tier: m.level,
    aaScore: aaScoreOf(m, aa),
    ...(frontierIds?.has(m.id) ? { frontier: true } : {}),
    ...(m.leg === "ollama" && m.remainingPct === 0 ? { downloadable: true } : {}),
  };
}

/** Best AA score first; unscored models after the scored ones; then native leg, then tokens left. */
function byPlan(aa: Record<string, number> | undefined) {
  return (a: LadderModel, b: LadderModel) =>
    (aaScoreOf(b, aa) ?? -1) - (aaScoreOf(a, aa) ?? -1) ||
    legPriority(b) - legPriority(a) ||
    b.remainingPct - a.remainingPct;
}

/* ---------------------------------------------------------------- rungs */

/** What the rung rule reads from a model: its label and leg for the bar, its AA score and AA output price. */
export type RungCandidate = {
  label: string;
  leg: LadderModel["leg"];
  score: number;
  price: number;
  funded: boolean;
};

/** A rung keeps the candidate it was built from, so the router can reach its model. */
export type Rung<T extends RungCandidate = RungCandidate> = T & { index: number };

/**
 * The rung rule, pure. Sort by price, keep a candidate only when its score is strictly higher than every cheaper one
 * (the frontier, as in `markFrontier` in apps/phone/www/ladder-build.js). Then collapse a step into the rung before it
 * when it buys under 2 AA points per doubling of price, or costs under 1.25x the rung before it. The higher score wins
 * the collapse. The dearest step is never collapsed: it is the failure step, so it must stay reachable.
 */
export function frontierRungs<T extends RungCandidate>(
  items: T[],
  opts: { collapse?: boolean; includeFree?: boolean } = {},
): Rung<T>[] {
  const minPrice = opts.includeFree ? 0 : Number.MIN_VALUE;
  const sorted = [...items]
    .filter(
      (c) =>
        (opts.includeFree ? c.price >= 0 : c.price > 0) &&
        Number.isFinite(c.score) &&
        c.price >= minPrice,
    )
    .sort((a, b) => a.price - b.price || b.score - a.score);
  const frontier: T[] = [];
  let best = -Infinity;
  for (const c of sorted) {
    if (c.score > best) {
      frontier.push(c);
      best = c.score;
    }
  }
  if (opts.collapse === false) {
    return frontier.map((r, index) => ({ ...r, index }));
  }
  const rungs: T[] = [];
  frontier.forEach((step, i) => {
    const prev = rungs.at(-1);
    if (!prev) {
      rungs.push(step);
      return;
    }
    const gain = step.score - prev.score;
    const doublings = Math.log2(step.price / prev.price);
    const weak = gain < 2 * doublings || step.price < 1.25 * prev.price;
    const dearest = i === frontier.length - 1;
    if (weak && !dearest) rungs[rungs.length - 1] = step;
    else rungs.push(step);
  });
  return rungs.map((r, index) => ({ ...r, index }));
}

/**
 * The rung candidates for a category: every model that has both an AA score on the ladder and an AA output price,
 * plus any local ($0) model that carries a recency-aware local score or manual override (S93-03 / whichllm).
 * A model with no price (and not scored locally) or no score is left out, so it stays in the free tier or off rungs.
 */
export function rungCandidates(
  models: LadderModel[],
  aa: AaScores | undefined,
  localScores?: LocalScoreMap,
): Array<RungCandidate & { model: LadderModel }> {
  const out: Array<RungCandidate & { model: LadderModel }> = [];
  for (const m of models) {
    if (isLocalLeg(m.leg)) {
      const localScore = localScores
        ? resolveLocalScore(m.id, localScores, m.localScore ?? m.score ?? aaScoreOf(m, aa))
        : (m.localScore ?? aaScoreOf(m, aa) ?? null);
      if (localScore === null) continue;
      out.push({
        label: m.label,
        leg: m.leg,
        score: localScore,
        price: 0,
        funded: m.remainingPct > 0,
        model: m,
      });
      continue;
    }
    const price = aaPriceOf(m);
    const score = aaScoreOf(m, aa);
    if (price === undefined || score === null) continue;
    out.push({ label: m.label, leg: m.leg, score, price, funded: m.remainingPct > 0, model: m });
  }
  return out;
}

/** The depth signals a route can carry: the prompt asks for depth, or Stage 1 marked it as the deepest kind of work. */
export type DepthSignals = { deepest: boolean; asksForDepth: boolean };

const NO_DEPTH: DepthSignals = { deepest: false, asksForDepth: false };

/**
 * Index of the rung for a difficulty 1-5 (pure):
 * 1 = cheapest; 2 = best `score - 8*log2(1+price)` at or under $5; 3 = best `score - 4*log2(1+price)`;
 * 4 = best `score - 2*log2(1+price)`, never the dearest rung; 5 = the difficulty-4 rung, or the dearest rung when the
 * prompt is deepest or asks for depth. -1 for an empty ladder.
 */
export function complexityIndex<T extends RungCandidate>(
  rungs: Rung<T>[],
  complexity: number,
  depth: DepthSignals = NO_DEPTH,
): number {
  const n = rungs.length;
  if (n === 0) return -1;
  if (n === 1) return 0;
  const c = Math.min(100, Math.max(0, Number.isFinite(complexity) ? complexity : 50));
  if (c <= 15) return 0;
  if (depth.deepest || depth.asksForDepth || c >= 92) return n - 1;
  const scaled = Math.round(((c - 10) / 85) * (n - 1));
  return Math.max(0, Math.min(n - 2, scaled));
}

export function difficultyIndex<T extends RungCandidate>(
  rungs: Rung<T>[],
  difficulty: number,
  depth: DepthSignals = NO_DEPTH,
): number {
  const n = rungs.length;
  if (n === 0) return -1;
  if (n === 1) return 0;
  if (Number.isFinite(difficulty) && difficulty > 5) {
    return complexityIndex(rungs, difficulty, depth);
  }
  const d = Math.min(5, Math.max(1, Math.round(Number.isFinite(difficulty) ? difficulty : 3)));
  if (d === 1) return 0;
  // The index with the best `score - k*log2(1+price)`, the earlier (cheaper) one on a tie. -1 when none is given.
  const bestOf = (indexes: number[], k: number): number =>
    indexes.reduce((b, i) => {
      if (b < 0) return i;
      const s = rungs[i]!.score - k * Math.log2(1 + rungs[i]!.price);
      const bs = rungs[b]!.score - k * Math.log2(1 + rungs[b]!.price);
      return s > bs ? i : b;
    }, -1);
  const all = rungs.map((_, i) => i);
  if (d === 2) {
    const at = bestOf(
      all.filter((i) => rungs[i]!.price <= 5),
      8,
    );
    return at < 0 ? 0 : at;
  }
  if (d === 3) return bestOf(all, 4);
  const four = bestOf(all.slice(0, n - 1), 2);
  if (d === 4) return four;
  return depth.deepest || depth.asksForDepth ? n - 1 : four;
}

/**
 * The highest rung index a preset allows (pure). Savings stays under $1.50 and Balanced under $5. Expensive may start
 * as high as the difficulty-4 rung, and the dearest rung only when the prompt is deepest or asks for depth. Auto has no
 * ceiling. -1 when no rung is under a price cap.
 */
export function presetCeiling<T extends RungCandidate>(
  rungs: Rung<T>[],
  preset: "free" | "savings" | "balanced" | "expensive" | "auto",
  depth: DepthSignals = NO_DEPTH,
): number {
  const n = rungs.length;
  if (n === 0) return -1;
  const highestUnder = (cap: number) => {
    let at = -1;
    rungs.forEach((r, i) => {
      if (r.price < cap) at = i;
    });
    return at;
  };
  if (preset === "free") return highestUnder(0.0001);
  if (preset === "savings") return highestUnder(1.5);
  if (preset === "balanced") return highestUnder(5);
  if (preset === "expensive") {
    return depth.deepest || depth.asksForDepth ? n - 1 : difficultyIndex(rungs, 4, depth);
  }
  return n - 1;
}

/**
 * The order a failed route tries the rungs in: the picked rung, then the rungs above it, cheapest first, then the rungs
 * below it, nearest first. So a failure on Neon goes to Astra next (the failure step), not to a cheaper rung.
 */
export function rungFailoverOrder<T extends RungCandidate>(
  rungs: Rung<T>[],
  index: number,
): Rung<T>[] {
  if (index < 0 || index >= rungs.length) return [];
  return [rungs[index]!, ...rungs.slice(index + 1), ...rungs.slice(0, index).reverse()];
}

/** The rung list the settings bar draws for one category: the AA-priced models, with unfunded ones flagged. */
function planRungs(
  models: LadderModel[],
  aa: AaScores | undefined,
): {
  rungs: LadderPlanRung[];
  caps: LadderPlanCaps;
} {
  const rungs = frontierRungs(rungCandidates(models, aa), { collapse: false, includeFree: true });
  return {
    rungs: rungs.map((r) => ({
      index: r.index,
      label: r.label,
      leg: r.leg,
      score: r.score,
      price: r.price,
      funded: r.funded,
    })),
    caps: {
      savings: presetCeiling(rungs, "savings"),
      balanced: presetCeiling(rungs, "balanced"),
      expensive: presetCeiling(rungs, "expensive"),
    },
  };
}

/**
 * The model ladder as the settings page shows it: the funded models at each tier, and for each complication type the
 * funded models ordered by AA score, plus that category's rungs for the bar. Both lists are ordered by AA score only.
 */
export function buildLadderPlan(
  models: LadderModel[],
  ladders: Partial<AaCategoryLadders> | undefined,
): LadderPlan {
  const funded = models.filter((m) => m.remainingPct > 0);
  const downloadableLocal = models.filter((m) => m.leg === "ollama" && m.remainingPct === 0);
  const listed = [...funded, ...downloadableLocal];
  const codingAa = aaScoresFor("aa_coding_agent", ladders);
  const codingFrontierIds = new Set(
    frontierRungs(rungCandidates(funded, codingAa), { collapse: false, includeFree: true }).map(
      (r) => r.model.id,
    ),
  );
  // Every funded model + feasible downloadable local model is listed in its tier.
  const tiers = TIERS.map((tier) => ({
    tier,
    models: listed
      .filter((m) => m.level === tier)
      .sort(byPlan(codingAa))
      .map((m) => toPlanModel(m, codingAa, codingFrontierIds)),
  }));
  const complications = COMPLICATION_TITLES.map(([category, title]) => {
    const aa = aaScoresFor(category, ladders);
    const catFrontierIds = new Set(
      frontierRungs(rungCandidates(funded, aa), { collapse: false, includeFree: true }).map(
        (r) => r.model.id,
      ),
    );
    const ranked = [...listed].sort(byPlan(aa));
    const bar = planRungs(models, aa);
    return {
      category,
      title,
      models: ranked.map((m) => toPlanModel(m, aa, catFrontierIds)),
      rungs: bar.rungs,
      caps: bar.caps,
    };
  });
  return { aaAvailable: Boolean(ladders), tiers, complications };
}
