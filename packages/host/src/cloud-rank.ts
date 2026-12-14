import { aaScoreOf, type AaScores } from "./aa-order.js";
import { aaStaticScoreOf } from "./aa-tier.js";

/** A capability the router can require for a cloud model or agent. */
export type CloudCapability = "coding" | "chat" | "image";

/** One cloud model or agent with the capabilities it has. */
export type CloudCandidate = {
  id: string;
  label: string;
  caps: readonly CloudCapability[];
  /** Output price in USD per million tokens, or null or absent when unknown. */
  costOutPerM?: number | null;
};

/**
 * The candidates that have `need`, best AA score first. A null score sorts after every scored model, and ties fall to
 * id order. The input is not changed. With no ladder, every capable model keeps its id order.
 */
export function rankCloudCandidates(
  candidates: readonly CloudCandidate[],
  need: CloudCapability,
  scores: AaScores | undefined,
): CloudCandidate[] {
  const scored = candidates
    .filter((c) => c.caps.includes(need))
    .map((c) => ({ c, score: aaScoreOf(c, scores) }));
  scored.sort((x, y) => {
    if (x.score !== y.score) {
      if (x.score === null) return 1;
      if (y.score === null) return -1;
      return y.score - x.score;
    }
    return x.c.id < y.c.id ? -1 : x.c.id > y.c.id ? 1 : 0;
  });
  return scored.map((s) => s.c);
}

const IMAGE_NAME = /image|imagen|dall|flux|sdxl|stable[ -]?diffusion|midjourney/i;

/**
 * The capabilities a cloud model has, for the router's capability matrix. Image models (by name) are image only. A
 * model on the AA coding ladder is coding and chat. Any other text model is chat only.
 */
export function cloudCapsOf(model: { id: string; label: string }): CloudCapability[] {
  if (IMAGE_NAME.test(model.label) || IMAGE_NAME.test(model.id)) return ["image"];
  if (aaStaticScoreOf(model) !== undefined) return ["coding", "chat"];
  return ["chat"];
}

/** The cloud path the router picked for one piece of work, and the capability that picked it. */
export type CloudPathChoice = {
  candidate: CloudCandidate;
  need: CloudCapability;
  reason: string;
};

/**
 * Picks the cloud path for one piece of work. The best-scored candidate with `need` wins, skipping any whose output
 * price is over the remaining budget. A candidate with no price is kept, since its cost is unknown. A spent budget
 * (`remainingUsd` of zero or less) gives no path, so no cloud call starts. The caller keeps the returned choice for
 * the whole work, which is the lock. Null means nothing can be used.
 */
export function chooseCloudPath(opts: {
  candidates: readonly CloudCandidate[];
  need: CloudCapability;
  scores: AaScores | undefined;
  remainingUsd: number | null;
}): CloudPathChoice | null {
  if (opts.remainingUsd !== null && opts.remainingUsd <= 0) return null;
  const ranked = rankCloudCandidates(opts.candidates, opts.need, opts.scores);
  for (const candidate of ranked) {
    const price = candidate.costOutPerM;
    if (opts.remainingUsd !== null && typeof price === "number" && price > opts.remainingUsd)
      continue;
    const score = aaScoreOf(candidate, opts.scores);
    const scoreText = score === null ? "no AA score" : `AA ${score}`;
    return {
      candidate,
      need: opts.need,
      reason: `Best ${opts.need} path (${candidate.label}, ${scoreText})`,
    };
  }
  return null;
}
