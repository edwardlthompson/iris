/**
 * Non-cheating Cross-Model Adversary selector (#101).
 * Hard invariant: `canonicalModelKey(adversary) !== canonicalModelKey(author)`.
 * Enforces a $0.05 per-turn Adversary spend cap, preferring Jev SystemOne or a
 * distinct-family fast Flash / second local Ollama model.
 */

import { isLocalModelId } from "../local-model-ref.js";
import { canonicalModelKey } from "../benchmark-ladder.js";
import jevSnapshot from "./jev-capabilities.json" with { type: "json" };

export const ADVERSARY_TURN_BUDGET_USD = 0.05;

export type AdversarySelection =
  | {
      ok: true;
      kind: "jev" | "pool" | "ollama";
      model: string;
      family: string;
      estimatedCostUsd: number;
    }
  | {
      ok: false;
      reason: string;
    };

export function modelFamilyOf(modelId: string): string {
  const lower = String(modelId || "").toLowerCase();
  if (lower.includes("jev")) return "jev";
  if (
    lower.includes("claude") ||
    lower.includes("anthropic") ||
    lower.includes("haiku") ||
    lower.includes("sonnet") ||
    lower.includes("opus")
  )
    return "anthropic";
  if (
    lower.includes("gpt") ||
    lower.includes("codex") ||
    /\bo[134]\b/.test(lower) ||
    lower.includes("openai")
  )
    return "openai";
  if (lower.includes("grok") || lower.includes("xai")) return "xai";
  if (lower.includes("gemini") || lower.includes("google") || lower.includes("gemma"))
    return "google";
  if (lower.includes("qwen")) return "qwen";
  if (lower.includes("deepseek")) return "deepseek";
  if (lower.includes("llama") || lower.includes("meta")) return "meta";
  if (lower.includes("mistral") || lower.includes("codestral")) return "mistral";
  if (lower.includes("glm") || lower.includes("zhipu")) return "glm";
  if (lower.includes("kimi") || lower.includes("moonshot")) return "moonshot";
  return canonicalModelKey(lower).split("-")[0] || "unknown";
}

function fastRankScore(modelId: string, distinctFamily: boolean): number {
  const lower = modelId.toLowerCase();
  let score = distinctFamily ? 100 : 20;
  if (isLocalModelId(lower)) score -= 15;
  if (/flash|mini|haiku|nano|fast|turbo|small/i.test(lower)) score += 30;
  if (/opus|max|pro-preview|xhigh/i.test(lower)) score -= 40;
  return score;
}

function estimateReviewCostUsd(kind: "jev" | "pool" | "ollama", model: string): number {
  if (kind === "ollama") return 0;
  if (kind === "jev") return model === jevSnapshot.freeDefaultModel ? 0 : 0.002;
  if (/flash|mini|haiku|deepseek|qwen/i.test(model)) return 0.004;
  return 0.015;
}

/**
 * Select an independent Adversary model guaranteed to have a different `canonicalModelKey`
 * from `authorModel` and stay within the $0.05 per-turn Adversary budget.
 */
export function pickAdversaryReviewer(opts: {
  authorModel: string;
  jevApiKey?: string | undefined;
  poolModels?: readonly string[] | undefined;
  spentUsd?: number | undefined;
  budgetUsd?: number | undefined;
}): AdversarySelection {
  const authorKey = canonicalModelKey(opts.authorModel || "unknown");
  const authorFamily = modelFamilyOf(opts.authorModel || "");
  const spent = opts.spentUsd ?? 0;
  const budget = opts.budgetUsd ?? ADVERSARY_TURN_BUDGET_USD;
  const remaining = budget - spent;

  // 1. Opt-in Jev SystemOne is calibrated, ultra-fast, and always distinct from coding LLMs.
  const jevKey = (opts.jevApiKey ?? process.env.JEVMODEL_API_KEY ?? "").trim();
  if (jevKey) {
    const jevModel =
      remaining >= 0.002 ? jevSnapshot.paidDefaultModel : jevSnapshot.freeDefaultModel;
    if (canonicalModelKey(jevModel) !== authorKey) {
      return {
        ok: true,
        kind: "jev",
        model: jevModel,
        family: "jev",
        estimatedCostUsd: estimateReviewCostUsd("jev", jevModel),
      };
    }
  }

  // 2. Distinct pool or local Ollama candidates (NEVER allow canonicalModelKey === authorKey).
  const rawPool = opts.poolModels ?? [];
  const distinctCandidates = rawPool.filter((m) => {
    const candKey = canonicalModelKey(m);
    return Boolean(candKey) && candKey !== authorKey;
  });

  if (distinctCandidates.length === 0) {
    return {
      ok: false,
      reason: `No distinct Adversary model available (refusing self-review by ${opts.authorModel || "author"}).`,
    };
  }

  const ranked = [...distinctCandidates].sort((a, b) => {
    const famA = modelFamilyOf(a) !== authorFamily;
    const famB = modelFamilyOf(b) !== authorFamily;
    return fastRankScore(b, famB) - fastRankScore(a, famA);
  });

  for (const cand of ranked) {
    const kind: "ollama" | "pool" = isLocalModelId(cand) ? "ollama" : "pool";
    const est = estimateReviewCostUsd(kind, cand);
    if (spent + est <= budget) {
      return {
        ok: true,
        kind,
        model: cand,
        family: modelFamilyOf(cand),
        estimatedCostUsd: est,
      };
    }
  }

  return {
    ok: false,
    reason: `Adversary per-turn budget ($${budget.toFixed(2)}) exhausted ($${spent.toFixed(3)} spent).`,
  };
}
