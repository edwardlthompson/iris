import type { AaRoutingCategory } from "../benchmark-ladder.js";
import { tierForDifficulty, type Tier } from "../tier-shift.js";
import { readJevApiKey, SystemOneClient } from "./systemone.js";

const AA_CATEGORIES: readonly AaRoutingCategory[] = [
  "aa_coding_agent",
  "aa_terminal_bench",
  "aa_frontiercode",
  "aa_reasoning",
  "aa_math",
  "aa_knowledge",
  "aa_agentic",
  "design",
];

const CODING_CATS = new Set<AaRoutingCategory>([
  "aa_coding_agent",
  "aa_frontiercode",
  "aa_agentic",
  "aa_terminal_bench",
]);

export type CalibratedTriageOutput = {
  category: AaRoutingCategory;
  difficulty: number;
  complexity: number;
  deepest: boolean;
  tier: Tier;
  rewrittenPrompt: string;
  reason: string;
  usedLlm: boolean;
  triageModel: string;
  confidence: number;
  needsDeepReasoningProb: number;
  isEditProb: number;
  safetyRungShift: 0 | 1;
};

export function computeSafetyRungShift(opts: {
  confidence?: number | undefined;
  needsDeepReasoningProb?: number | undefined;
}): 0 | 1 {
  if (opts.confidence !== undefined && opts.confidence < 0.6) return 1;
  if (opts.needsDeepReasoningProb !== undefined && opts.needsDeepReasoningProb >= 0.7) return 1;
  return 0;
}

/**
 * Evaluates all four orthogonal Step-1 routing signals in a single `/v1/systemone` batch:
 * `category` (choice), `complexity` (score 0..100), `needs_deep_reasoning` (noul), and `is_edit_run` (noul).
 */
export async function triageWithSystemOne(opts: {
  text: string;
  client?: SystemOneClient;
  jevApiKey?: string | null;
}): Promise<CalibratedTriageOutput | null> {
  const key = opts.jevApiKey !== undefined ? opts.jevApiKey : readJevApiKey();
  if (!opts.client && !key) return null;
  const client = opts.client ?? new SystemOneClient({ apiKey: key });
  const res = await client.evaluate({
    state: opts.text,
    questions: [
      {
        id: "category",
        type: "choice",
        prompt: "Which Artificial Analysis benchmark category best matches this request?",
        choices: AA_CATEGORIES,
      },
      {
        id: "complexity",
        type: "score",
        prompt:
          "Rate implementation & reasoning complexity from 0 (trivial Q&A) to 100 (novel multi-system architecture/proof).",
      },
      {
        id: "needs_deep_reasoning",
        type: "noul",
        prompt:
          "Does this prompt require deep_reasoning (subtle root cause, race condition, formal proof, or deceptive complexity)?",
      },
      {
        id: "is_edit_run",
        type: "noul",
        prompt: "Does this prompt ask to edit, create, fix, or modify files in the repository?",
      },
    ],
  });

  const catAns = res.answers.category;
  const compAns = res.answers.complexity;
  const deepAns = res.answers.needs_deep_reasoning;
  const editAns = res.answers.is_edit_run;

  const category = (
    catAns?.type === "choice" && AA_CATEGORIES.includes(catAns.value as AaRoutingCategory)
      ? catAns.value
      : "aa_coding_agent"
  ) as AaRoutingCategory;
  const confidence = catAns?.type === "choice" ? catAns.confidence : 0.7;
  const complexity = compAns?.type === "score" ? compAns.value : 50;
  const needsDeepReasoningProb = deepAns?.type === "noul" ? deepAns.probability : 0.25;
  const isEditProb = editAns?.type === "noul" ? editAns.probability : 0.5;
  const codingFloor =
    (CODING_CATS.has(category) || isEditProb >= 0.55) && opts.text.trim().length >= 24 ? 2 : 1;
  const mappedDifficulty = Math.max(1, Math.min(5, Math.ceil(Math.max(1, complexity) / 20)));
  const difficulty = Math.max(codingFloor, mappedDifficulty);
  const deepest = complexity >= 85 && needsDeepReasoningProb >= 0.8;
  const safetyRungShift = computeSafetyRungShift({ confidence, needsDeepReasoningProb });

  return {
    category,
    difficulty,
    complexity,
    deepest,
    tier: tierForDifficulty(difficulty),
    rewrittenPrompt: opts.text,
    reason: `SystemOne (${res.model}): ${category} · score ${Math.round(complexity)} · conf ${(confidence * 100).toFixed(0)}%${safetyRungShift ? " · +1 safety rung" : ""}`,
    usedLlm: res.source !== "deterministic",
    triageModel: res.model,
    confidence,
    needsDeepReasoningProb,
    isEditProb,
    safetyRungShift,
  };
}
