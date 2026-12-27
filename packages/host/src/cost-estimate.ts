import { canonicalModelKey } from "./benchmark-ladder.js";
import { aaTableState } from "./aa-table.js";
import { isLocalModelId } from "./local-model-ref.js";
import { providerPriceOf, ratesAt } from "./provider-prices.js";

/**
 * Fallback USD cost estimate when upstream proxy headers omit `x-litellm-response-cost` (e.g.
 * custom Venice aliases or CLI subscription runs). Returns `0` for local models.
 * A model with a provider list price (provider-prices.ts) is billed at that price: its input, cache-read and output
 * rates, at the long-prompt rates when the prompt is long enough. Any other model uses the AA output USD/M price from
 * the ladder snapshot, with the old guessed input=0.25x, cacheRead=0.1x input, cacheWrite=1.25x input ratios.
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

  const provider = providerPriceOf({ id: opts.model, label: opts.model });
  if (provider) {
    // The prompt length counts every input token, cache hits and writes included, as the providers do.
    const rates = ratesAt(provider, totalIn);
    const usd =
      (freshIn * rates.input +
        cacheRead * rates.cachedInput +
        cacheWrite * rates.input * 1.25 +
        outTok * rates.output) /
      1_000_000;
    return Math.round(usd * 1_000_000) / 1_000_000;
  }

  // The same key the AA table is built with and the ladder shows the model's price under (#161).
  const key = canonicalModelKey(opts.model);
  const table = aaTableState().table;
  let outPerM = table.get(key)?.price;
  if (outPerM === undefined && key) {
    // No exact row: the AA name the model's name contains, the longest one (e.g. "gemma 4 31b it" is priced by
    // "gemma 4 31b", not by a shorter "gemma 4" listed first). A zero-priced name is not taken for a paid model.
    let best: { name: string; price: number } | null = null;
    for (const [name, row] of table) {
      if (row.price <= 0 || !(key.includes(name) || name.includes(key))) continue;
      if (!best || name.length > best.name.length) best = { name, price: row.price };
    }
    if (best) outPerM = best.price;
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

/**
 * The cost of a reply that reported no usage (#161): its request and its reply counted as characters, at about four a
 * token, then priced as any other turn. The spend guard then never sees a paid turn as $0.
 */
export function estimateUnreportedCostUsd(
  model: string,
  requestChars: number,
  replyChars: number,
): number {
  return estimateTurnCostUsd({
    model,
    inputTokens: Math.ceil(Math.max(0, requestChars) / 4),
    outputTokens: Math.ceil(Math.max(0, replyChars) / 4),
  });
}
