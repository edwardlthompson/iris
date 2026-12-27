import { canonicalModelKey } from "./benchmark-ladder.js";
import { aaLocalScoreOf, aaTableState, isLocalModelRef, type AaRow } from "./aa-table.js";
import { providerOutputPrice } from "./provider-prices.js";

/** The four routing tiers, cheapest first in the names: free, savings, balanced, expensive. */
export type AaTier = "expensive" | "balanced" | "savings" | "free";

/** A ladder model. Its picker label names the model its leg actually runs, which its label may not. */
export type NamedModel = { id: string; label: string; pickerLabel?: string };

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
  // Word boundaries prevent substrings like "ge[mini]" from matching "mini".
  [/\b(?:flash|mini|nano|lite|haiku|3b|7b)\b/i, "savings"],
  // Frontier-sounding names were Performance before the collapse, and Performance is now Balanced. "Pro" is too
  // generic to mean Expensive: DeepSeek V4 Pro is priced at $3.96.
  [/\b(?:opus|fable|ultra|pro|max|astra|terra)\b/i, "balanced"],
];

/** The AA row for a canonical key, from the snapshot the daily job keeps current. */
function aaEntry(key: string): AaRow | undefined {
  return aaTableState().table.get(key);
}

/** The names a model goes by, the one it runs first: picker label, then label, then id. */
function namesOf(model: NamedModel): string[] {
  return [model.pickerLabel, model.label, model.id].filter((text): text is string => Boolean(text));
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

/** The AA output price (USD per million tokens) for a model, or undefined when AA does not price it. */
export function aaPriceOf(model: NamedModel): number | undefined {
  if (model.id.startsWith("ollama:") || model.id.startsWith("llamacpp:")) return 0;
  for (const text of namesOf(model)) {
    const hit = aaEntry(priceKey(text));
    if (hit) return hit.price;
  }
  return undefined;
}

/** The static AA coding score for a model, or undefined when AA does not list it. The live ladder takes precedence. */
export function aaStaticScoreOf(model: NamedModel): number | undefined {
  for (const text of namesOf(model)) {
    const hit = aaEntry(priceKey(text));
    if (hit && hit.score !== null) return hit.score;
  }
  if (isLocalModelRef(model)) return aaLocalScoreOf(model) ?? undefined;
  return undefined;
}

/**
 * A model with no AA or provider price is tiered by its name alone. The effort word is not read here, so "Haiku 5.5 ·
 * max" stays Savings. Balanced is the last resort.
 */
function unpricedTier(model: NamedModel): AaTier {
  for (const text of namesOf(model)) {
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
 * The tier a model sits in. Its AA output price decides it when AA prices it. A model AA does not list takes its
 * provider's output price (provider-prices.ts). Only a model with neither is tiered by its name. CursorBench plays no
 * part, so the tier is the same whichever benchmark the chart shows.
 */
export function tierForModel(model: NamedModel): AaTier {
  if (model.id.startsWith("ollama:") || model.id.startsWith("llamacpp:")) return "free";
  const price = aaPriceOf(model) ?? providerOutputPrice(model);
  return price === undefined ? unpricedTier(model) : bandForOutputPrice(price);
}
