import { runCrossModelAdversaryGate } from "./adversary.js";
import { buildGroundTruthAuditPacket } from "./audit-packet.js";
import type { PostBodyStage } from "./pipeline-types.js";

export const CROSS_MODEL_ADVERSARY_STAGE: PostBodyStage = {
  id: "cross_model_adversary",
  run: async (ctx) => {
    if (
      ctx.chatOnly ||
      ctx.readOnly ||
      ctx.depth !== 0 ||
      ctx.modifiedPaths.size === 0 ||
      ctx.skipCompletionCheck ||
      ctx.step >= ctx.maxSteps - 1
    ) {
      return { action: "pass" };
    }
    const round = ctx.counters.adversaryRounds ?? 0;
    const packet = await buildGroundTruthAuditPacket({
      repoRoot: ctx.workRoot,
      baseRef: ctx.turnCheckpoint?.baseRef,
      checklist: ctx.checklist ?? [],
      modifiedPaths: ctx.modifiedPaths,
      guardLedger: ctx.guardLedger,
      workerClaim: ctx.replyBody,
      ...(ctx.screenshotPath ? { screenshotPath: ctx.screenshotPath } : {}),
    });
    const receipt = await runCrossModelAdversaryGate({
      repoRoot: ctx.workRoot,
      packet,
      authorModel: ctx.lastModel,
      round,
      poolModels: ctx.poolModels,
      spentUsd: ctx.counters.adversarySpentUsd ?? 0,
    });
    ctx.counters.adversaryRounds = round + 1;
    ctx.counters.adversarySpentUsd = (ctx.counters.adversarySpentUsd ?? 0) + receipt.costUsd;
    ctx.onProofReceipt?.(receipt);
    if (receipt.approved) return { action: "pass" };
    const reasons = receipt.objections.map((o) => `- [${o.reqId}] ${o.reason}`).join("\n");
    ctx.onNote?.(
      `Cross-Model Adversary (${receipt.reviewerModel}) flagged ${receipt.objections.length} ground-truth gap(s).`,
    );
    return {
      action: "continue",
      stage: "cross_model_adversary",
      appendAssistant: ctx.replyBody,
      appendUser: `CROSS-MODEL ADVERSARY REVIEW (${receipt.reviewerModel}, round ${receipt.round}/2) found ground-truth gaps:\n${reasons}\n\nFix the cited file(s) and re-run verification before finishing.`,
    };
  },
};
