import { POST_BODY_STAGES } from "./pipeline-postbody.js";
import { PRE_BODY_STAGES } from "./pipeline-prebody.js";
import type {
  PipelineTurnCounters,
  PostBodyStage,
  PostBodyStageContext,
  PreBodyStage,
  PreBodyStageContext,
  StageVerdict,
} from "./pipeline-types.js";

export * from "./pipeline-types.js";
export { PRE_BODY_STAGES } from "./pipeline-prebody.js";
export { POST_BODY_STAGES } from "./pipeline-postbody.js";

export function createPipelineCounters(): PipelineTurnCounters {
  return {
    dsmlRetries: 0,
    patchRetry: false,
    verifyRounds: 0,
    verifiedAtStep: -1,
    continuationNudges: 0,
    nudged: false,
    turboBailoutNudged: false,
    zeroToolNudged: false,
    buildPlanHallucinationNudged: false,
    buildPlanCheckoffNudges: 0,
    claimNudged: false,
  };
}

/** Runs ordered pre-body end-of-turn supervisor stages until one requests continuation/throw or all pass. */
export async function runPreBodyPipeline(
  ctx: PreBodyStageContext,
  stages: readonly PreBodyStage[] = PRE_BODY_STAGES,
): Promise<StageVerdict> {
  for (const stage of stages) {
    const verdict = await stage.run(ctx);
    if (verdict.action !== "pass") return verdict;
  }
  return { action: "pass" };
}

/** Runs ordered post-body end-of-turn supervisor stages and collects any non-blocking Guardian note. */
export async function runPostBodyPipeline(
  ctx: PostBodyStageContext,
  stages: readonly PostBodyStage[] = POST_BODY_STAGES,
): Promise<StageVerdict> {
  let guardianNote = "";
  for (const stage of stages) {
    const verdict = await stage.run(ctx);
    if (verdict.action !== "pass") return verdict;
    if (verdict.guardianNote) guardianNote += verdict.guardianNote;
  }
  return { action: "pass", ...(guardianNote ? { guardianNote } : {}) };
}
