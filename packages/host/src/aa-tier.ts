import { AA_CODING_MODELS } from "./aa-prices.js";
import { canonicalModelKey } from "./benchmark-ladder.js";

export type AaTier = "max" | "performance" | "balanced" | "savings";

/**
 * AA output-price floors, in USD per million tokens. The same floors as the settings chart's price bands, so a model
 * sits in the same band on the chart and in the ladder.
 */
export const AA_BAND_FLOORS = { max: 5, performance: 3.5, balanced: 1.5 } as const;

export function bandForOutputPrice(price: number): AaTier {
  if (price >= AA_BAND_FLOORS.max) return "max";
  if (price >= AA_BAND_FLOORS.performance) return "performance";
  if (price >= AA_BAND_FLOORS.balanced) return "balanced";
  return "savings";
}

const EFFORT_TIER: Readonly<Record<string, AaTier>> = {
  minimal: "savings",
  low: "savings",
  medium: "balanced",
  high: "performance",
  xhigh: "max",
  max: "max",
};

const NAME_TIER: ReadonlyArray<[RegExp, AaTier]> = [
  [/flash|mini|nano|lite|haiku|3b|7b/i, "savings"],
  [/opus|fable|ultra|pro|max|astra|terra/i, "performance"],
];

/** The price lookup key: the canonical name, without a trailing effort word, so "Opus 5.5 High" finds "Opus 5.5". */
function priceKey(text: string): string {
  return canonicalModelKey(text).replace(/ (minimal|low|medium|high|xhigh|max)$/, "");
}

/** The last word of a label or id: "high" in "Grok 4.7 · high" or "grok-4.7:high". */
function lastWord(text: string): string {
  return (
    text
      .split(/[:·\s]+/)
      .filter(Boolean)
      .pop() ?? ""
  ).toLowerCase();
}

/** The AA output price (USD per million tokens) for a model, or undefined when AA does not price it. Label first, then id. */
export function aaPriceOf(model: { id: string; label: string }): number | undefined {
  for (const text of [model.label, model.id]) {
    const hit = AA_CODING_MODELS[priceKey(text)];
    if (hit) return hit.price;
  }
  return undefined;
}

/** The static AA coding score for a model, or undefined when AA does not list it. The live ladder takes precedence. */
export function aaStaticScoreOf(model: { id: string; label: string }): number | undefined {
  for (const text of [model.label, model.id]) {
    const hit = AA_CODING_MODELS[priceKey(text)];
    if (hit) return hit.score;
  }
  return undefined;
}

/** A model AA does not price is tiered by its effort word, else by its name. Balanced is the last resort. */
function unpricedTier(model: { id: string; label: string }): AaTier {
  for (const text of [model.label, model.id]) {
    const effort = EFFORT_TIER[lastWord(text)];
    if (effort) return effort;
  }
  for (const text of [model.label, model.id]) {
    for (const [pattern, tier] of NAME_TIER) if (pattern.test(text)) return tier;
  }
  return "balanced";
}

/**
 * The tier a model sits in. Its AA output price decides it when AA prices it. CursorBench plays no part, so the tier
 * is the same whichever benchmark the chart shows.
 */
export function tierForModel(model: { id: string; label: string }): AaTier {
  const price = aaPriceOf(model);
  return price === undefined ? unpricedTier(model) : bandForOutputPrice(price);
}
