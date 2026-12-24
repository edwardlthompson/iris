import { canonicalModelKey } from "./benchmark-ladder.js";
import { aaTableState, type AaRow } from "./aa-table.js";

/** The four routing tiers, cheapest first in the names: free, savings, balanced, expensive. */
export type AaTier = "expensive" | "balanced" | "savings" | "free";

/**
 * AA output-price floors, in USD per million tokens. The same floors as the settings chart's price bands, so a model
 * sits in the same band on the chart and in the ladder.
 */
export const AA_BAND_FLOORS = { expensive: 5, balanced: 1.5 } as const;

/**
 * The tier for an AA output price. Performance is gone: its models at $3.50 to $4.99 sit in Balanced, and $5 and up is
 * Expensive (the old Max band).
 */
export function bandForOutputPrice(price: number): AaTier {
  if (price >= AA_BAND_FLOORS.expensive) return "expensive";
  if (price >= AA_BAND_FLOORS.balanced) return "balanced";
  return "savings";
}

const NAME_TIER: ReadonlyArray<[RegExp, AaTier]> = [
  [/flash|mini|nano|lite|haiku|3b|7b/i, "savings"],
  // Frontier-sounding names were Performance before the collapse, and Performance is now Balanced. "Pro" is too
  // generic to mean Expensive: DeepSeek V4 Pro is priced at $3.96.
  [/opus|fable|ultra|pro|max|astra|terra/i, "balanced"],
];

/** The AA row for a canonical key, from the snapshot the daily job keeps current. */
function aaEntry(key: string): AaRow | undefined {
  return aaTableState().table.get(key);
}

/**
 * The price lookup key: the canonical name. A trailing effort word is dropped only when the full name is not an AA
 * model, so "Opus 5.5 High" finds "Opus 5.5" while "Qwen 3.8 Max" keeps its own key.
 */
function priceKey(text: string): string {
  const full = canonicalModelKey(text);
  if (aaEntry(full)) return full;
  return full.replace(/ (minimal|low|medium|high|xhigh|max)$/, "");
}

/** The AA output price (USD per million tokens) for a model, or undefined when AA does not price it. Label first, then id. */
export function aaPriceOf(model: { id: string; label: string }): number | undefined {
  if (model.id.startsWith("ollama:")) return 0;
  for (const text of [model.label, model.id]) {
    const hit = aaEntry(priceKey(text));
    if (hit) return hit.price;
  }
  return undefined;
}

/** The static AA coding score for a model, or undefined when AA does not list it. The live ladder takes precedence. */
export function aaStaticScoreOf(model: { id: string; label: string }): number | undefined {
  for (const text of [model.label, model.id]) {
    const hit = aaEntry(priceKey(text));
    if (hit) return hit.score ?? undefined;
  }
  return undefined;
}

/**
 * A model AA does not price is tiered by its name alone. The effort word is not read here, so "Haiku 5.5 · max" stays
 * Savings. Balanced is the last resort.
 */
function unpricedTier(model: { id: string; label: string }): AaTier {
  for (const text of [model.label, model.id]) {
    const name = withoutEffort(text);
    for (const [pattern, tier] of NAME_TIER) if (pattern.test(name)) return tier;
  }
  return "balanced";
}

const EFFORT_SUFFIX = /(\s·\s|:)(minimal|low|medium|high|xhigh|max)$/i;

/** The name without a trailing effort word ("· max" or ":max"), so "max" in "Mystery · max" is not read as a name. */
function withoutEffort(text: string): string {
  return text.replace(EFFORT_SUFFIX, "");
}

/**
 * The tier a model sits in. Its AA output price decides it when AA prices it. CursorBench plays no part, so the tier
 * is the same whichever benchmark the chart shows.
 */
export function tierForModel(model: { id: string; label: string }): AaTier {
  if (model.id.startsWith("ollama:")) return "free";
  const price = aaPriceOf(model);
  return price === undefined ? unpricedTier(model) : bandForOutputPrice(price);
}
