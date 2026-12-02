import { capPreset } from "@iris/adapter-cursor";
import { classifyStage1, type Stage1Result } from "@iris/router";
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
} from "./benchmark-ladder.js";
import { routeNote } from "./route-note.js";
import { familyOf } from "./prompt-shape/family.js";
import { shapePrompt, type ShapeRecord } from "./prompt-shape/shape.js";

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
};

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
  /** Optional LLMBenchmark.ai scores keyed by category -> lowercase model label -> score (0-100). */
  benchmarkScores?: Partial<Record<LlmBenchmarkCategory, Record<string, number>>> | undefined;
  /** Primary Artificial Analysis per-category ladders (canonical model key -> score 0-100). */
  aaLadders?: Partial<AaCategoryLadders> | undefined;
  /** Optional Step-1 LLM triage override (category + tier + reason). */
  triage?:
    | {
        category?: AaRoutingCategory;
        tier?: "savings" | "balanced" | "performance" | "max";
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

  const named = ["savings", "balanced", "performance", "max"].includes(opts.preset ?? "")
    ? (opts.preset as string)
    : null;
  const ceiling = opts.preset === "auto" || !named ? "max" : named;
  const stage1 = classifyStage1({ prompt: opts.text });
  const suggested =
    opts.triage?.tier ??
    (stage1.kind === "preset" ? stage1.preset : ceiling === "max" ? "balanced" : ceiling);
  // A named Max always picks from the Max tier, so its fallbacks come from that tier too.
  const preset = named === "max" ? "max" : capPreset(suggested, ceiling);
  let pick = pickDownLadder(preset, quota);
  const TIER_ORDER = ["savings", "balanced", "performance", "max"];
  // Strictly enforce the chosen preset tier (e.g. Balanced never jumps up to Max/Fable).
  const maxTierIdx = TIER_ORDER.indexOf(preset);
  const eligible = ladderInventory(quota).filter(
    (m) => m.remainingPct > 0 && (maxTierIdx < 0 || TIER_ORDER.indexOf(m.level) <= maxTierIdx),
  );

  // Primary source of truth: Artificial Analysis per-category ladder (canonical model matching).
  const aaScores = opts.aaLadders?.[aaClass.category] ?? opts.aaLadders?.aa_coding_agent;
  let aaBestScore: number | null = null;
  if (aaScores) {
    let best: LadderModel | null = null;
    let bestScore = -1;
    for (const m of eligible) {
      const kLabel = canonicalModelKey(m.label);
      const kId = canonicalModelKey(m.id);
      const s = aaScores[kLabel] ?? aaScores[kId];
      if (typeof s === "number" && isBetterCandidate(s, m, bestScore, best)) {
        bestScore = s;
        best = m;
      }
    }
    if (best) {
      pick = best;
      aaBestScore = bestScore;
    }
  } else {
    // Fallback to legacy LLMBenchmark.ai category scores if provided directly.
    const catScores = opts.benchmarkScores?.[category];
    if (catScores) {
      let best: LadderModel | null = null;
      let bestScore = -1;
      for (const m of eligible) {
        const s =
          catScores[m.label.toLowerCase()] ??
          catScores[m.id.toLowerCase()] ??
          catScores[canonicalModelKey(m.label)];
        if (typeof s === "number" && isBetterCandidate(s, m, bestScore, best)) {
          bestScore = s;
          best = m;
        }
      }
      if (best) pick = best;
    }
  }
  pick = preferNativeCli(pick, eligible);
  // The model this prompt would have gone to if nothing were on hold, so the feed can say what moved.
  const wanted = pickDownLadder(preset, { ...quota, creditsOut: {} });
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
  const note =
    aaBestScore != null ? `${baseNote} · AA ${aaClass.category} (${aaBestScore}%)` : baseNote;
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
