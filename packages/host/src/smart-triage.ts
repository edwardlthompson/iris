import {
  canonicalModelKey,
  classifyPromptForAA,
  computePromptComplexity,
  type AaCategoryLadders,
  type AaRoutingCategory,
} from "./benchmark-ladder.js";
import { aaPriceOf } from "./aa-tier.js";
import { DIFFICULTY_FOR_TIER, tierForDifficulty, type Tier } from "./tier-shift.js";
import type { SystemOneClient } from "./supervisor/systemone.js";
import { triageWithSystemOne } from "./supervisor/triage-systemone.js";

export type TriageTier = Tier;

export type SmartTriageResult = {
  category: AaRoutingCategory;
  /** How hard the work is, 1 (cheapest rung) to 5 (the failure step, when the prompt is deepest). */
  difficulty: number;
  /** Continuous 0-100 complexity score addressing all N Pareto frontier rungs. */
  complexity?: number;
  /** True when the prompt is the deepest kind of work. Only then may difficulty 5 reach the dearest rung. */
  deepest: boolean;
  /** The tier the difficulty stands for, for callers that still speak tiers (see tierForDifficulty). */
  tier: TriageTier;
  rewrittenPrompt: string;
  reason: string;
  usedLlm: boolean;
  triageModel?: string;
  /** Calibrated choice confidence in [0, 1] when evaluated via SystemOne. */
  confidence?: number;
  /** Calibrated [0, 1] probability that deep multi-step reasoning is required. */
  needsDeepReasoningProb?: number;
  /** Calibrated [0, 1] probability that the brief modifies repository files. */
  isEditProb?: number;
  /** +1 safety-rung shift when confidence < 0.60 or needsDeepReasoningProb >= 0.70. */
  safetyRungShift?: 0 | 1;
};

const VALID_CATEGORIES = new Set<AaRoutingCategory>([
  "aa_coding_agent",
  "aa_terminal_bench",
  "aa_frontiercode",
  "aa_reasoning",
  "aa_math",
  "aa_knowledge",
  "aa_agentic",
  "design",
]);

const TRIAGE_SYSTEM_PROMPT = `You are Iris's Step-1 Prompt Triage & Rewriter.
Given a user prompt (and optional recent chat context), return ONLY valid JSON with:
{
  "category": one of ["aa_coding_agent","aa_terminal_bench","aa_frontiercode","aa_reasoning","aa_math","aa_knowledge","aa_agentic","design"],
  "difficulty": an integer 1-5 for how hard the work is (1 = trivial, 3 = a standard coding change, 5 = the hardest work),
  "deepest": true only when the user asks for max or deepest reasoning, or the work is genuinely novel architecture, deep proofs, or critical security design; otherwise false,
  "rewrittenPrompt": "A concise, decisive rewrite of the user's request preserving exact intent, imperative action tone (NEVER turn an action command or bug report into a passive 'Investigate why...' or 'How do I...' question), file paths, and constraints (do NOT answer the prompt; only clarify/tighten it for the coding agent)",
  "reason": "One short sentence explaining the category and difficulty choice"
}
Category & action guidance:
- NEVER classify a bug report, broken feature, or code/UI change request as aa_knowledge. Classify bug reports and fixes as aa_coding_agent or aa_frontiercode (balanced).
- When the user describes something broken or not working, rewrite rewrittenPrompt as an imperative fix ("Locate the root cause and fix..." / "Update the code to resolve..."), NOT as a read-only investigation.
Difficulty guidance (the router maps it onto the rungs of the category's price/performance ladder):
- 1: ONLY pure non-code Q&A or single-command status/git checks (never 1 for bug fixes or code changes)
- 2-3: standard coding tasks, multi-file refactors, tricky cross-module debugging, non-trivial features, bug fixes, multi-item fixes, test updates, UI tweaks, release preparation, CI/lint fixes, workflows
- 4: genuinely hard novel system architecture or critical cryptography/security design
- 5: only when the user explicitly asks for max/deepest reasoning, or the work is a deep mathematical proof.`;

const FAST_SLASH_MAP: Array<{
  re: RegExp;
  category: AaRoutingCategory;
  tier: TriageTier;
  reason: string;
}> = [
  {
    re: /^(?:\/audit\b|#.*audit\b)|feedback-inbox.*CODE_REVIEW\.md/is,
    category: "aa_agentic",
    tier: "balanced",
    reason: "Fast-path: repo /audit workflow (aa_agentic · balanced)",
  },
  {
    re: /^\/(?:gates|verify|ci|cleanup|docs)\b/i,
    category: "aa_terminal_bench",
    tier: "balanced",
    reason: "Fast-path: repo gate/cleanup command (aa_terminal_bench · balanced)",
  },
  {
    re: /^\/(?:release|ship)\b/i,
    category: "aa_agentic",
    tier: "balanced",
    reason: "Fast-path: release workflow (aa_agentic · balanced)",
  },
  {
    re: /^\/(?:status|tour|mode|lean|balanced|speed)\b/i,
    category: "aa_knowledge",
    tier: "savings",
    reason: "Fast-path: status/info command (aa_knowledge · savings)",
  },
];

function fastPathTriage(text: string): SmartTriageResult | null {
  const trimmed = text.trim();
  for (const rule of FAST_SLASH_MAP) {
    if (rule.re.test(trimmed)) {
      return {
        category: rule.category,
        difficulty: DIFFICULTY_FOR_TIER[rule.tier],
        complexity: rule.tier === "savings" ? 10 : computePromptComplexity(text),
        deepest: false,
        tier: rule.tier,
        rewrittenPrompt: text,
        reason: rule.reason,
        usedLlm: false,
      };
    }
  }
  return null;
}

const FAST_TRIAGE_CANDIDATES = [
  "venice/gemini-3-8-flash",
  "venice/deepseek-v4-1-flash",
  "venice/qwen3-5-35b-a3b",
  "venice/openai-gpt-54-mini",
  "venice/openai-gpt-4o-mini-2024-07-18",
];

/** Below this coding score a fast model is too weak to triage a prompt, however cheap it is. */
const TRIAGE_MIN_SCORE = 25;

/**
 * The fast triage model: the cheapest candidate whose AA coding score is at least 25. A cheap model that scores under
 * 25 is passed over, and an unpriced one sorts last. With no ladder, or when no candidate qualifies, the first
 * candidate is used.
 */
export function pickBenchmarkTriageModel(
  aaLadders?: Partial<AaCategoryLadders>,
  poolModels?: string[],
): string {
  const available = poolModels?.length
    ? FAST_TRIAGE_CANDIDATES.filter((m) => poolModels.includes(m))
    : FAST_TRIAGE_CANDIDATES;
  const candidates = available.length ? available : FAST_TRIAGE_CANDIDATES;
  const ladder = aaLadders?.aa_coding_agent ?? aaLadders?.aa_knowledge;
  const strip = (id: string) => id.replace(/^venice\//, "");
  if (!ladder) return strip(candidates[0]!);
  const qualifying = candidates.filter((id) => {
    const score = ladder[canonicalModelKey(id)];
    return typeof score === "number" && score >= TRIAGE_MIN_SCORE;
  });
  if (!qualifying.length) return strip(candidates[0]!);
  const priceOf = (id: string) => aaPriceOf({ id, label: id }) ?? Infinity;
  const cheapest = qualifying.reduce((best, id) => (priceOf(id) < priceOf(best) ? id : best));
  return strip(cheapest);
}

const CODING_CATS = new Set<AaRoutingCategory>([
  "aa_coding_agent",
  "aa_frontiercode",
  "aa_agentic",
  "aa_terminal_bench",
]);

/**
 * The longest prompt whose rewrite the agent may receive in place of the user's text. A rewrite is capped at 512
 * output tokens, so it cannot keep the commands, file lists and counts of a longer prompt: a 6.4K-character brief once
 * reached a small local model as a 1.6K-character paraphrase with its build commands gone. Above this length the agent
 * gets the user's own text; the triage still sets the category and the difficulty.
 */
export const TRIAGE_REWRITE_MAX_INPUT_CHARS = 1200;

/**
 * Step 1 of the 2-step smart router:
 * Uses the top AA-benchmarked fast model on Venice to classify the prompt's
 * Artificial Analysis category + tier and tighten/clarify the prompt before Step 2 routes it.
 * Fast-paths known repo slash commands in <1ms and falls back to local weighted classification when unavailable.
 */
export async function smartTriagePrompt(opts: {
  text: string;
  apiKey?: string;
  model?: string;
  aaLadders?: Partial<AaCategoryLadders> | undefined;
  poolModels?: string[];
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  turbo?: boolean | undefined;
  systemOne?: SystemOneClient | undefined;
  jevApiKey?: string | null | undefined;
}): Promise<SmartTriageResult> {
  const fast = fastPathTriage(opts.text);
  if (fast) return fast;

  if (opts.text.trim().length >= 6 && (opts.systemOne || opts.jevApiKey)) {
    const s1 = await triageWithSystemOne({
      text: opts.text,
      ...(opts.systemOne ? { client: opts.systemOne } : {}),
      ...(opts.jevApiKey !== undefined ? { jevApiKey: opts.jevApiKey } : {}),
    }).catch(() => null);
    if (s1) return s1;
  }

  const local = classifyPromptForAA(opts.text);
  const fallback: SmartTriageResult = {
    category: local.category,
    difficulty: DIFFICULTY_FOR_TIER.balanced,
    deepest: false,
    tier: "balanced",
    rewrittenPrompt: opts.text,
    reason: `Local classifier (${local.category})`,
    usedLlm: false,
  };

  const apiKey = (opts.apiKey ?? process.env.VENICE_API_KEY ?? "").trim();
  if (!apiKey || opts.text.trim().length < 6) return fallback;

  const model = opts.model ?? pickBenchmarkTriageModel(opts.aaLadders, opts.poolModels);
  const fetchImpl = opts.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 5000);

  try {
    const res = await fetchImpl("https://api.venice.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: ctrl.signal,
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 512,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: opts.turbo
              ? `${TRIAGE_SYSTEM_PROMPT}\n\nExecution mode: Turbo (YOLO). The coding agent has full permission to edit files and run commands immediately—frame bug reports and change requests to fix and verify directly, never as read-only analysis.`
              : TRIAGE_SYSTEM_PROMPT,
          },
          { role: "user", content: opts.text },
        ],
      }),
    });
    if (!res.ok) return fallback;
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = json.choices?.[0]?.message?.content?.trim() ?? "";
    const match = raw.match(/\{[\s\S]*\}/);
    if (!match) return fallback;
    const parsed = JSON.parse(match[0]) as {
      category?: string;
      difficulty?: number | string;
      deepest?: boolean;
      rewrittenPrompt?: string;
      reason?: string;
    };
    const category = VALID_CATEGORIES.has(parsed.category as AaRoutingCategory)
      ? (parsed.category as AaRoutingCategory)
      : local.category;
    const parsedDifficulty = Number(parsed.difficulty);
    const asked = Number.isFinite(parsedDifficulty) ? Math.round(parsedDifficulty) : 3;
    // Coding work is at least difficulty 2 (Balanced), so it reaches the top benchmarked coding agents.
    const codingFloor = CODING_CATS.has(category) && opts.text.trim().length >= 30 ? 2 : 1;
    const difficulty = Math.min(5, Math.max(codingFloor, asked));
    const deepest = parsed.deepest === true;
    const rewrittenPrompt =
      opts.text.length <= TRIAGE_REWRITE_MAX_INPUT_CHARS &&
      typeof parsed.rewrittenPrompt === "string" &&
      parsed.rewrittenPrompt.trim().length >= 4
        ? parsed.rewrittenPrompt.trim()
        : opts.text;
    const reason =
      typeof parsed.reason === "string" && parsed.reason.trim()
        ? parsed.reason.trim()
        : `Triaged as ${category} (difficulty ${difficulty})`;
    return {
      category,
      difficulty,
      deepest,
      tier: tierForDifficulty(difficulty),
      rewrittenPrompt,
      reason,
      usedLlm: true,
      triageModel: model,
    };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
