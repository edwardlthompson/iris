import { capPreset } from "@iris/adapter-cursor";
import { classifyStage1, type RepoSignals, type Stage1Result } from "@iris/router";
import {
  findLadderModel,
  ladderInventory,
  legPriority,
  pickDownLadder,
  type LadderModel,
} from "./model-ladder.js";
import { classifyPromptCategory, type LlmBenchmarkCategory } from "./llmbenchmark.js";
import {
  canonicalModelKey,
  classifyPromptForAA,
  type AaCategoryLadders,
  type AaRoutingCategory,
  computePromptComplexity,
} from "./benchmark-ladder.js";
import { aaScoreOf, aaScoresFor } from "./aa-order.js";
import { routeNote } from "./route-note.js";
import { DIFFICULTY_FOR_TIER, snapTier, type Tier } from "./tier-shift.js";
import {
  complexityIndex,
  difficultyIndex,
  frontierRungs,
  presetCeiling,
  rungCandidates,
  type DepthSignals,
  type Rung,
  type RungCandidate,
} from "./ladder-plan.js";
import { familyOf } from "./prompt-shape/family.js";
import { shapePrompt, type ShapeRecord } from "./prompt-shape/shape.js";

const TIERS_SET = new Set<string>(["savings", "balanced", "expensive"]);

export type QuotaInput = {
  cursorLeft: number | null;
  groups: Record<string, number | null>;
  claudeOn: boolean;
  antiOn: boolean;
  /** The Grok Build command-line leg is ready. */
  grokOn?: boolean;
  poolOn?: boolean;
  poolLeft?: number | null;
  poolModel?: string | null;
  poolModels?: string[];
  /** Models on credit hold, with the minutes until each is tried again. */
  creditsOut?: Record<string, number>;
};

const OPEN: QuotaInput = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};

export type PromptRoute = {
  mode: "manual" | "auto";
  preset: string | null;
  pick: LadderModel;
  stage1: Stage1Result | null;
  /** One line for the live feed: why the prompt went to this model. */
  note: string;
  /** No model this route could use has quota left, so none can take the prompt. */
  nothingFunded: boolean;
  /** The text the model receives: the user's words, with any missing sections added (prompt-shape). */
  sentText: string;
  /** What shaping added to sentText, and for which model family. */
  shape: ShapeRecord;
  /** Specialty benchmark category inferred from the prompt text. */
  category?: LlmBenchmarkCategory;
  /** Artificial Analysis benchmark category chosen by the weighted classifier. */
  aaCategory?: AaRoutingCategory;
  /**
   * The rungs of the route's AA category over the funded, switched-on models, cheapest first. Set only when the route
   * picked by difficulty (an AA ladder exists). A failed route tries these in rungFailoverOrder.
   */
  rungs?: Rung<RoutedRungCandidate>[];
  /** The index in `rungs` the route picked. */
  rungIndex?: number;
  /**
   * Cloud mode locked this route to one cloud path (cloud-route.ts). A locked route has no rungs and no fallback, and
   * it stops on a quota hit instead of moving to another model.
   */
  locked?: boolean;
  /**
   * The Stage 1 explanation as feed lines: the reason, the rung limit, the rung suggested for the prompt, and the rung
   * picked, with why it differs. Unset when the route has no AA rungs (then `note` is the whole explanation).
   */
  stageLines?: string[];
};

/** The facts the Stage 1 explanation is built from. */
export type RungExplainInput = {
  baseNote: string;
  difficulty: number;
  deepest: boolean;
  named: string | null;
  category: string;
  /** Funded rungs the route picks from. */
  fundedCount: number;
  /** Index of the rung the tier limit allows (0-based, among the funded rungs). */
  cap: number;
  limit: { label: string; price: number } | null;
  picked: { label: string; score: number; price: number; leg: string; index: number };
  pickLeg: string;
  /** The funded rung the difficulty suggests, before the limit. */
  suggestedFundedIndex: number;
  /** The rung the prompt suggests on the full ladder, funded or not. */
  ideal: {
    label: string;
    score: number;
    price: number;
    index: number;
    total: number;
    funded: boolean;
    heldMinutes: number | null;
  } | null;
};

/**
 * The Stage 1 explanation as feed lines: why the start was set, the rung limit and its reason, the rung suggested for
 * the prompt, and the rung picked, with the reason it differs (funding, the limit, or a funded CLI for the same model).
 */
export function explainRungs(x: RungExplainInput): string[] {
  const usd = (n: number) => `$${Number(n).toFixed(2)}/M`;
  const capWords =
    x.named === "savings"
      ? "Savings caps at $1.50/M."
      : x.named === "balanced"
        ? "Balanced caps at $5/M."
        : x.named === "expensive"
          ? "Expensive has no price cap."
          : "Auto has no price cap.";
  const lines = [x.baseNote];
  lines.push(
    x.limit
      ? `Rung limit: rung ${x.cap + 1} of ${x.fundedCount} (${x.limit.label}, ${usd(x.limit.price)}). ${capWords}`
      : "Rung limit: none. No funded rung fits the limit, so the cheapest is used.",
  );
  if (x.ideal) {
    const held = x.ideal.heldMinutes;
    const fund = x.ideal.funded
      ? ""
      : held != null
        ? ` — held for ${held} more min, so not funded now`
        : " — out of quota, so not funded now";
    lines.push(
      `Suggested rung: rung ${x.ideal.index + 1} of ${x.ideal.total} (${x.ideal.label}, AA ${x.category} ${x.ideal.score}%, ${usd(x.ideal.price)}), from difficulty ${x.difficulty}${x.deepest ? " (deepest)" : ""}${fund}.`,
    );
  } else {
    lines.push(`Suggested rung: none. The AA ladder has no priced model for ${x.category}.`);
  }
  let why: string;
  if (x.ideal && !x.ideal.funded) {
    why = `the suggested rung is not funded (${x.ideal.heldMinutes != null ? "held" : "out of quota"}), so the nearest funded rung is used`;
  } else if (x.suggestedFundedIndex > x.cap) {
    why = "the suggested rung is above the limit, so the limit caps it";
  } else if (x.pickLeg !== x.picked.leg) {
    why = `the same model is funded on its own ${x.pickLeg} CLI, so it runs there`;
  } else {
    why = `the suggested rung is funded and within the limit, chosen on AA ${x.category} score ${x.picked.score}%`;
  }
  lines.push(
    `Picked rung: rung ${x.picked.index + 1} of ${x.fundedCount} funded (${x.picked.label}, AA ${x.category} ${x.picked.score}%, ${usd(x.picked.price)}) — ${why}.`,
  );
  return lines;
}

/** A rung candidate that still carries the ladder model it was built from. */
export type RoutedRungCandidate = RungCandidate & { model: LadderModel };

function isBetterCandidate(
  score: number,
  candidate: LadderModel,
  bestScore: number,
  best: LadderModel | null,
): boolean {
  if (score !== bestScore || !best) return score > bestScore;
  const lp = legPriority(candidate) - legPriority(best);
  return lp !== 0 ? lp > 0 : candidate.remainingPct > best.remainingPct;
}

/**
 * Prefer a funded native CLI for the chosen model before falling back to the Venice/LiteLLM pool.
 * Models with no dedicated CLI stay on the pool immediately.
 */
function preferNativeCli(pick: LadderModel, eligible: LadderModel[]): LadderModel {
  if (pick.leg !== "pool") return pick;
  const targetKey = canonicalModelKey(pick.label) || canonicalModelKey(pick.id);
  if (!targetKey) return pick;
  const nativeMatches = eligible.filter((m) => {
    if (m.leg === "pool" || m.remainingPct <= 0) return false;
    return (
      canonicalModelKey(m.label) === targetKey ||
      (m.pickerLabel ? canonicalModelKey(m.pickerLabel) === targetKey : false) ||
      canonicalModelKey(m.id) === targetKey
    );
  });
  if (!nativeMatches.length) return pick;
  nativeMatches.sort((a, b) => legPriority(b) - legPriority(a) || b.remainingPct - a.remainingPct);
  return nativeMatches[0]!;
}

/** Shapes the text for the model the route picked. Routing never reads this result. */
function sent(
  text: string,
  pick: LadderModel,
  verifyCommands: string[] | undefined,
): Pick<PromptRoute, "sentText" | "shape"> {
  const shaped = shapePrompt(text, familyOf(pick.id, pick.label), verifyCommands ?? []);
  return { sentText: shaped.text, shape: shaped.record };
}

/**
 * Stage1 + Grok ladder for phone prompts (Manual bypasses classifier). Auto and the presets may run on any
 * leg; a Manual model pick stays on its own leg (see pinnedLeg).
 */
export function routePrompt(opts: {
  text: string;
  preset?: string | undefined;
  model?: string | undefined;
  fallbackModel?: string | undefined;
  quota?: QuotaInput | undefined;
  /** The repo's own pass-or-fail commands, which shaping may name in the sent text. */
  verifyCommands?: string[] | undefined;
  /** The repo's pending change (changed files, diff size). Stage 1 reads it to decide how hard the work is. */
  repo?: RepoSignals | undefined;
  /** Artificial Analysis per-category ladders (canonical model key -> score 0-100). The only ordering source. */
  aaLadders?: Partial<AaCategoryLadders> | undefined;
  /** Tiers the user switched off. No model from one is picked, and a route aimed at one moves to the nearest tier left on. */
  disabledTiers?: readonly Tier[] | undefined;
  /** The prompt asks for depth (for example "in depth" or "be thorough"). Lets difficulty 5 reach the dearest rung. */
  asksForDepth?: boolean | undefined;
  /** Optional Step-1 LLM triage override (category, difficulty, deepest flag, and the tier that difficulty stands for). */
  triage?:
    | {
        category?: AaRoutingCategory;
        difficulty?: number;
        complexity?: number;
        deepest?: boolean;
        tier?: "savings" | "balanced" | "expensive";
        reason?: string;
      }
    | undefined;
}): PromptRoute {
  const category = classifyPromptCategory(opts.text);
  const aaClass = opts.triage?.category
    ? { category: opts.triage.category, confidence: 1, signals: ["llm-triage"] }
    : classifyPromptForAA(opts.text);
  const quota = opts.quota ?? OPEN;
  const holds = quota.creditsOut ?? {};
  if (opts.preset === "manual") {
    const pick = findLadderModel(opts.model || opts.fallbackModel || "grok-4.7:medium", quota);
    const minutes = holds[pick.id];
    return {
      mode: "manual",
      preset: "manual",
      pick,
      stage1: null,
      nothingFunded: pick.remainingPct <= 0,
      ...sent(opts.text, pick, opts.verifyCommands),
      note: routeNote({
        mode: "manual",
        named: null,
        preset: null,
        stage1: null,
        pickLabel: pick.label,
        skipped: minutes === undefined ? null : { label: pick.label, minutes },
      }),
    };
  }

  const named = ["savings", "balanced", "expensive"].includes(opts.preset ?? "")
    ? (opts.preset as string)
    : null;
  const ceiling = opts.preset === "auto" || !named ? "expensive" : named;
  const stage1 = classifyStage1({ prompt: opts.text, ...(opts.repo ? { repo: opts.repo } : {}) });
  // Auto starts on Savings and Stage 1 ramps up only when the prompt or the repo's change asks for more.
  // A named preset is the user's own choice, so when Stage 1 is unsure it keeps that tier.
  const start = stage1.kind === "preset" ? stage1.preset : (named ?? "savings");
  const suggested = opts.triage?.tier ?? start;
  // A named Expensive always picks from the Expensive tier, so its fallbacks come from that tier too.
  const wantedPreset = named === "expensive" ? "expensive" : capPreset(suggested, ceiling);
  const off = opts.disabledTiers ?? [];
  // A tier the user switched off is never used: the route moves to the nearest tier that is on.
  const preset = TIERS_SET.has(wantedPreset) ? snapTier(wantedPreset as Tier, off) : wantedPreset;
  const tierOn = (m: LadderModel) => !off.includes(m.level);
  // Primary source of truth: Artificial Analysis per-category ladder (canonical model matching).
  const aaScores = aaScoresFor(aaClass.category, opts.aaLadders);
  // With an AA ladder the route picks a rung by difficulty; the preset clips it. Without one, the tier path below runs.
  const depth: DepthSignals = {
    deepest: opts.triage?.deepest === true,
    asksForDepth: opts.asksForDepth === true,
  };
  const fundedOnRungs = ladderInventory(quota).filter((m) => m.remainingPct > 0 && tierOn(m));
  const rungs = aaScores
    ? frontierRungs(rungCandidates(fundedOnRungs, aaScores), { collapse: false, includeFree: true })
    : [];
  if (rungs.length) {
    const difficulty =
      opts.triage?.difficulty ?? DIFFICULTY_FOR_TIER[(opts.triage?.tier ?? start) as Tier];
    const complexity = opts.triage?.complexity ?? computePromptComplexity(opts.text);
    // A tier-only triage (no difficulty, from an older triage or a bot) still caps the route at its tier.
    const tierOnly = opts.triage?.difficulty === undefined ? opts.triage?.tier : undefined;
    const cap = Math.min(
      presetCeiling(
        rungs,
        (named ?? "auto") as "savings" | "balanced" | "expensive" | "auto",
        depth,
      ),
      tierOnly ? presetCeiling(rungs, tierOnly, depth) : Number.POSITIVE_INFINITY,
    );
    const rawIdx =
      opts.triage?.complexity !== undefined || opts.triage?.difficulty === undefined
        ? complexityIndex(rungs, complexity, depth)
        : difficultyIndex(rungs, difficulty, depth);
    const index = Math.max(0, Math.min(rawIdx, cap));
    const picked = rungs[index]!;
    const pick = preferNativeCli(picked.model, fundedOnRungs);
    const rungNote = `difficulty ${difficulty}, rung ${index + 1} of ${rungs.length}`;
    const baseNote = routeNote({
      mode: "auto",
      named,
      preset: pick.level,
      stage1,
      pickLabel: pick.label,
      skipped: null,
    });
    const note = `${baseNote} · ${rungNote} · AA ${aaClass.category} (${picked.score}%)`;
    // The full ladder, funded or not, so a suggested rung that is held or out of quota can be named.
    const everyRung = frontierRungs(
      rungCandidates(ladderInventory({ ...quota, creditsOut: {} }).filter(tierOn), aaScores),
      { collapse: false, includeFree: true },
    );
    const ideal = everyRung.length ? difficultyIndex(everyRung, difficulty, depth) : -1;
    const idealRung = ideal >= 0 ? everyRung[ideal] : undefined;
    const limitIndex = Math.max(0, cap);
    const limitRung = rungs[limitIndex];
    const stageLines = explainRungs({
      baseNote,
      difficulty,
      deepest: depth.deepest,
      named,
      category: aaClass.category,
      fundedCount: rungs.length,
      cap: limitIndex,
      limit: limitRung ? { label: limitRung.label, price: limitRung.price } : null,
      picked: {
        label: picked.label,
        score: picked.score,
        price: picked.price,
        leg: picked.leg,
        index,
      },
      pickLeg: pick.leg,
      suggestedFundedIndex: difficultyIndex(rungs, difficulty, depth),
      ideal: idealRung
        ? {
            label: idealRung.label,
            score: idealRung.score,
            price: idealRung.price,
            index: ideal,
            total: everyRung.length,
            funded: idealRung.funded && holds[idealRung.model.id] === undefined,
            heldMinutes: holds[idealRung.model.id] ?? null,
          }
        : null,
    });
    return {
      mode: "auto",
      preset: pick.level,
      pick,
      stage1,
      category,
      aaCategory: aaClass.category,
      nothingFunded: pick.remainingPct <= 0,
      ...sent(opts.text, pick, opts.verifyCommands),
      note,
      rungs,
      rungIndex: index,
      stageLines,
    };
  }
  let pick = pickDownLadder(preset, quota, tierOn, aaScores);
  const TIER_ORDER = ["savings", "balanced", "expensive"];
  // Strictly enforce the chosen preset tier and Pareto-dominance: never pick a higher-band model with a lower AA score than a lower band.
  const maxTierIdx = TIER_ORDER.indexOf(preset);
  const fundedOn = ladderInventory(quota).filter(
    (m) =>
      m.remainingPct > 0 &&
      tierOn(m) &&
      (maxTierIdx < 0 || TIER_ORDER.indexOf(m.level) <= maxTierIdx),
  );
  const bestScoreByTier = new Map<string, number>();
  for (const m of fundedOn) {
    const s = aaScoreOf(m, aaScores);
    if (s !== null && s > (bestScoreByTier.get(m.level) ?? -1)) bestScoreByTier.set(m.level, s);
  }
  const eligible = fundedOn.filter((m) => {
    const s = aaScoreOf(m, aaScores);
    if (s === null) return true;
    const mIdx = TIER_ORDER.indexOf(m.level);
    for (let j = 0; j < mIdx; j++) {
      const lowerBest = bestScoreByTier.get(TIER_ORDER[j]!);
      if (lowerBest !== undefined && s < lowerBest) return false;
    }
    return true;
  });

  let aaBestScore: number | null = null;
  if (aaScores) {
    let best: LadderModel | null = null;
    let bestScore = -1;
    for (const m of eligible) {
      const s = aaScoreOf(m, aaScores);
      if (s !== null && isBetterCandidate(s, m, bestScore, best)) {
        bestScore = s;
        best = m;
      }
    }
    if (best) {
      pick = best;
      aaBestScore = bestScore;
    }
  }
  pick = preferNativeCli(pick, eligible);
  // The model this prompt would have gone to if nothing were on hold, so the feed can say what moved.
  const wanted = pickDownLadder(preset, { ...quota, creditsOut: {} }, tierOn, aaScores);
  const heldMinutes = holds[wanted.id];
  const skipped =
    wanted.id !== pick.id && heldMinutes !== undefined
      ? { label: wanted.label, minutes: heldMinutes }
      : null;
  const baseNote = opts.triage?.tier
    ? `Auto: Triage rated it ${preset.charAt(0).toUpperCase() + preset.slice(1)}.`
    : routeNote({
        mode: "auto",
        named,
        preset,
        stage1,
        pickLabel: pick.label,
        skipped,
      });
  const withAa =
    aaBestScore != null ? `${baseNote} · AA ${aaClass.category} (${aaBestScore}%)` : baseNote;
  const note =
    preset !== wantedPreset
      ? `${withAa} · ${wantedPreset.charAt(0).toUpperCase() + wantedPreset.slice(1)} is switched off`
      : withAa;
  return {
    mode: "auto",
    preset,
    pick,
    stage1,
    category,
    aaCategory: aaClass.category,
    nothingFunded: pick.remainingPct <= 0,
    ...sent(opts.text, pick, opts.verifyCommands),
    note,
  };
}
