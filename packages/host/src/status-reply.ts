import type { AaCategoryLadders } from "./benchmark-ladder.js";
import { buildLadderPlan } from "./ladder-plan.js";
import { fastInitialUsage, type snapshotLegs } from "./legs.js";

/** The legs, models and usage the host knows at one moment, as a status reply carries them. */
export type StatusSnapshot = Pick<
  Awaited<ReturnType<typeof snapshotLegs>>,
  "bestLeg" | "legs" | "models" | "poolModels" | "usage" | "pickedModel" | "githubAuth"
>;

export type StatusReplyOpts = {
  fingerprint: string;
  snap: StatusSnapshot;
  /** The live AA ladders, when they could be loaded. Without them the plan keeps to leg order. */
  ladderAa: Partial<AaCategoryLadders> | undefined;
  remoteAccess: unknown;
  releaseWatch: unknown;
  /** The gist this host publishes to, or null when there is none. */
  remoteGist: string | null;
};

/**
 * The status message a paired phone gets. The reply to a pairing and the reply to a status request are built here,
 * so a phone that has just paired gets the routing plan too, not only after it asks for status.
 */
export function statusReply(opts: StatusReplyOpts) {
  return {
    type: "status" as const,
    paired: true as const,
    fingerprint: opts.fingerprint,
    bestLeg: opts.snap.bestLeg,
    legs: opts.snap.legs,
    models: opts.snap.models,
    poolModels: opts.snap.poolModels,
    ladderPlan: buildLadderPlan(opts.snap.models, opts.ladderAa),
    usage: opts.snap.usage?.products?.length ? opts.snap.usage : fastInitialUsage(),
    pickedModel: opts.snap.pickedModel,
    githubAuth: opts.snap.githubAuth,
    remoteAccess: opts.remoteAccess,
    releaseWatch: opts.releaseWatch,
    remote: { gist: opts.remoteGist },
  };
}
