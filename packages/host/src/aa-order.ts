import { aaLocalScoreOf, isLocalModelRef, localModelScoreKeys } from "./aa-table.js";
import {
  canonicalModelKey,
  type AaCategoryLadders,
  type AaRoutingCategory,
} from "./benchmark-ladder.js";

/** One Artificial Analysis category ladder: canonical model key -> score (0-100). */
export type AaScores = Record<string, number>;

/**
 * The AA score for a model on one category ladder, or null when that ladder does not list it.
 * For local models (`ollama:*`, `llamacpp:*`, `Local · ...`), also tries normalized local keys
 * and falls back to the snapshot's `aaLocal` scores so every installed local model ranks properly.
 */
export function aaScoreOf(
  model: { id: string; label: string },
  scores: AaScores | undefined,
): number | null {
  if (scores) {
    const hit = scores[canonicalModelKey(model.label)] ?? scores[canonicalModelKey(model.id)];
    if (typeof hit === "number") return hit;
  }
  if (isLocalModelRef(model)) {
    if (scores) {
      for (const key of localModelScoreKeys(model)) {
        const hit = scores[key];
        if (typeof hit === "number") return hit;
      }
    }
    return aaLocalScoreOf(model);
  }
  return null;
}

/** The ladder a prompt's category uses, falling back to the coding-agent ladder when that category has none. */
export function aaScoresFor(
  category: AaRoutingCategory | undefined,
  ladders: Partial<AaCategoryLadders> | undefined,
): AaScores | undefined {
  if (!ladders) return undefined;
  return (category ? ladders[category] : undefined) ?? ladders.aa_coding_agent;
}
