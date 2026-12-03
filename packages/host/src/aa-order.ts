import {
  canonicalModelKey,
  type AaCategoryLadders,
  type AaRoutingCategory,
} from "./benchmark-ladder.js";

/** One Artificial Analysis category ladder: canonical model key -> score (0-100). */
export type AaScores = Record<string, number>;

/**
 * The AA score for a model on one category ladder, or null when that ladder does not list it.
 * AA is the only ordering source for the ladder, so a null sorts after every scored model.
 */
export function aaScoreOf(
  model: { id: string; label: string },
  scores: AaScores | undefined,
): number | null {
  if (!scores) return null;
  const hit = scores[canonicalModelKey(model.label)] ?? scores[canonicalModelKey(model.id)];
  return typeof hit === "number" ? hit : null;
}

/** The ladder a prompt's category uses, falling back to the coding-agent ladder when that category has none. */
export function aaScoresFor(
  category: AaRoutingCategory | undefined,
  ladders: Partial<AaCategoryLadders> | undefined,
): AaScores | undefined {
  if (!ladders) return undefined;
  return (category ? ladders[category] : undefined) ?? ladders.aa_coding_agent;
}
