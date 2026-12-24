import { aaTableState } from "./aa-table.js";
import { isLocalModelId } from "./local-model-ref.js";

/** Normalize a provider-prefixed model ID (e.g. `pool:venice/claude-sonnet-5-5`) into an AA lookup key. */
function lookupKey(model: string): string {
  const bare = model
    .replace(/^pool:/i, "")
    .replace(
      /^(?:venice|openrouter|anthropic|openai|google|meta|xai|deepseek|qwen|zai|z-ai)\//i,
      "",
    )
    .toLowerCase();
  return bare.replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Fallback USD cost estimate when upstream proxy headers omit `x-litellm-response-cost` (e.g.
 * custom Venice aliases or CLI subscription runs). Returns `0` for local models.
 * Uses the AA output USD/M prices from the ladder snapshot, with typical input=0.25x, cacheRead=0.1x input,
 * cacheWrite=1.25x input ratios when exact per-tier tables aren't present.
 */
export function estimateTurnCostUsd(opts: {
  model: string;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number | undefined;
  cacheWriteTokens?: number | undefined;
}): number {
  if (!opts.model || isLocalModelId(opts.model) || opts.model === "cli:local") return 0;
  const totalIn = Math.max(0, Number(opts.inputTokens || 0));
  const outTok = Math.max(0, Number(opts.outputTokens || 0));
  if (totalIn === 0 && outTok === 0) return 0;
  const cacheRead = Math.min(totalIn, Math.max(0, Number(opts.cacheReadTokens || 0)));
  const cacheWrite = Math.min(totalIn - cacheRead, Math.max(0, Number(opts.cacheWriteTokens || 0)));
  const freshIn = Math.max(0, totalIn - cacheRead - cacheWrite);

  const key = lookupKey(opts.model);
  const table = aaTableState().table;
  let outPerM = table.get(key)?.price;
  if (outPerM === undefined) {
    // Prefix/partial match against AA catalog (e.g. "claude sonnet 5 5" or "qwen 3 8 27b").
    for (const [k, v] of table) {
      if (key.includes(k) || k.includes(key)) {
        outPerM = v.price;
        break;
      }
    }
  }
  if (outPerM === undefined) {
    if (/haiku|flash|mini|nano|lite/i.test(key)) outPerM = 1.0;
    else if (/opus|fable/i.test(key)) outPerM = 20.0;
    else if (/sonnet|pro|max/i.test(key)) outPerM = 10.0;
    else if (/qwen|llama|mistral|glm|deepseek|gemma/i.test(key)) outPerM = 0.8;
    else outPerM = 3.0;
  }
  const inPerM = outPerM * 0.25;
  const usd =
    (freshIn * inPerM + cacheRead * inPerM * 0.1 + cacheWrite * inPerM * 1.25 + outTok * outPerM) /
    1_000_000;
  return Math.round(usd * 1_000_000) / 1_000_000;
}
