import type { CostLedgerEntry } from "./cost-ledger.js";

/**
 * Prompt-cache hit/miss telemetry & savings estimator (INSP-08).
 * Inspired by `Helicone/helicone`, `maximhq/bifrost`, and `Portkey-AI/gateway`.
 */

export type PromptCacheSummary = {
  turns: number;
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  hitRatioPct: number;
  estimatedSavingsUsd: number;
};

/** Computes cache hit ratio and estimated USD saved (assuming ~90% discount on cached reads). */
export function summarizePromptCache(
  entries: readonly CostLedgerEntry[],
  opts?: { avgInputUsdPerMillion?: number; discountFactor?: number },
): PromptCacheSummary {
  const ratePerM = opts?.avgInputUsdPerMillion ?? 3.0;
  const discount = opts?.discountFactor ?? 0.9;
  let inputTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  for (const e of entries) {
    inputTokens += Math.max(0, Number(e.inputTokens || 0));
    cacheReadTokens += Math.max(0, Number(e.cacheReadTokens || 0));
    cacheWriteTokens += Math.max(0, Number(e.cacheWriteTokens || 0));
  }
  const denom = inputTokens + cacheReadTokens;
  const hitRatioPct = denom > 0 ? Math.round((cacheReadTokens / denom) * 1000) / 10 : 0;
  const estimatedSavingsUsd =
    Math.round((cacheReadTokens / 1_000_000) * ratePerM * discount * 10_000) / 10_000;
  return {
    turns: entries.length,
    inputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    hitRatioPct,
    estimatedSavingsUsd,
  };
}
