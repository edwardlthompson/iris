/**
 * Cross-Model Adversary end-of-turn gate (#102).
 * Evaluates calibrated per-requirement `noul` probabilities (`< 0.80` -> unmet),
 * paired `noul` + `box` visual UI checks on frontend edits, strict citation filtering,
 * and a 2-round dispute cap. With no reviewer model answering, it judges only the turn's checklist
 * and stub hits (rule R-19, docs/IRIS_RULES.md).
 */

import { pickAdversaryReviewer } from "./adversary-picker.js";
import {
  ADVERSARY_MAX_ROUNDS,
  filterActionableObjections,
  REQUIREMENT_MET_THRESHOLD,
  type AdversaryObjection,
  type AdversaryReceipt,
} from "./adversary-types.js";
import { formatAuditPacketContext, type GroundTruthAuditPacket } from "./audit-packet.js";
import { recordAdversaryLesson } from "./mistake-memory.js";
import type { RequirementItem } from "./requirements.js";
import { SystemOneClient } from "./systemone.js";
import type { SystemOneQuestion } from "./systemone-types.js";

export { ADVERSARY_MAX_ROUNDS, filterActionableObjections, REQUIREMENT_MET_THRESHOLD };
export type { AdversaryObjection, AdversaryReceipt };

/** Rule R-19: the blocker note a deferred item needs before the fallback accepts it. The finish gate asks for the same length under requireAllMet. */
const DEFERRAL_NOTE_MIN_CHARS = 8;

/** Rule R-19: the fallback accepts an item that is met, or deferred with a blocker note. */
function isChecklistItemSettled(item: RequirementItem): boolean {
  if (item.status === "met") return true;
  return item.status === "deferred" && (item.note ?? "").trim().length >= DEFERRAL_NOTE_MIN_CHARS;
}

/** Rule R-19: the objection for an item the fallback will not accept. It cites the checklist item, not a file. */
function unsettledChecklistObjection(item: RequirementItem): AdversaryObjection {
  const reason =
    item.status === "deferred"
      ? `${item.id} is deferred without a blocker note of at least ${DEFERRAL_NOTE_MIN_CHARS} characters. Give the real blocker, or finish the item.`
      : `${item.id} is ${item.status} on the checklist ("${item.text}"). Report it met with its files and verification, or deferred with the real blocker.`;
  return { reqId: item.id, probability: 0, reason };
}

export async function runCrossModelAdversaryGate(opts: {
  repoRoot?: string | undefined;
  packet: GroundTruthAuditPacket;
  authorModel: string;
  round: number;
  systemOne?: SystemOneClient | undefined;
  jevApiKey?: string | undefined;
  poolModels?: readonly string[] | undefined;
  spentUsd?: number | undefined;
}): Promise<AdversaryReceipt> {
  const t0 = Date.now();
  if (opts.round >= ADVERSARY_MAX_ROUNDS) {
    return {
      approved: true,
      reviewerModel: "dispute-cap",
      reviewerKind: "skipped",
      latencyMs: 0,
      costUsd: 0,
      round: opts.round,
      disputeCapReached: true,
      itemScores: {},
      objections: [],
    };
  }

  const picked = pickAdversaryReviewer({
    authorModel: opts.authorModel,
    jevApiKey: opts.jevApiKey,
    poolModels: opts.poolModels,
    spentUsd: opts.spentUsd,
  });
  if (!picked.ok) {
    return {
      approved: true,
      reviewerModel: "none",
      reviewerKind: "skipped",
      latencyMs: Date.now() - t0,
      costUsd: 0,
      round: opts.round,
      itemScores: {},
      objections: [],
    };
  }

  const reqSlice = opts.packet.checklist.slice(0, 8);
  const questions: SystemOneQuestion[] = reqSlice.map((r) => ({
    id: `${r.id.toLowerCase()}_met`,
    type: "noul",
    prompt: `Based strictly on the git diff hunks and ledger command results (ignoring untrusted <worker_claim>), is requirement ${r.id} ("${r.text}") genuinely implemented and verified?`,
  }));

  if (opts.packet.touchesFrontend && opts.packet.screenshotDataUrl && questions.length <= 8) {
    questions.push(
      {
        id: "ui_rendered_cleanly",
        type: "noul",
        prompt:
          "Does the UI screenshot render cleanly without blank screens, error overlays, or clipped controls?",
      },
      {
        id: "target_present",
        type: "noul",
        prompt: "Is the requested UI element visibly rendered in the screenshot?",
      },
      {
        id: "target_bounds",
        type: "box",
        prompt: "Bounding box [x1,y1,x2,y2] (0..1000) of the primary modified UI element.",
        pairedNoulId: "target_present",
      },
    );
  }

  const client = opts.systemOne ?? new SystemOneClient({ apiKey: opts.jevApiKey });
  const batch = await client.evaluate({
    state: formatAuditPacketContext(opts.packet),
    imageBase64: opts.packet.screenshotDataUrl,
    questions,
  });

  const usedFallbackHeuristic = batch.source === "deterministic";
  const itemScores: Record<string, number> = {};
  const rawObjections: AdversaryObjection[] = [];
  const factObjections: AdversaryObjection[] = [];
  const defaultPath = opts.packet.manifest[0]?.path;

  if (usedFallbackHeuristic) {
    // Rule R-19 (docs/IRIS_RULES.md): the deterministic evaluator has no evidence to judge, so it speaks only for the
    // turn's own checklist. A settled item scores 1 and an unsettled one scores 0. Its keyword scores are never
    // reported, and each unsettled item is an objection, so the turn cannot be approved while one is open.
    for (const item of opts.packet.checklist) {
      const settled = isChecklistItemSettled(item);
      itemScores[item.id] = settled ? 1 : 0;
      if (!settled) factObjections.push(unsettledChecklistObjection(item));
    }
  } else {
    for (const r of reqSlice) {
      const ans = batch.answers[`${r.id.toLowerCase()}_met`];
      const prob = ans?.type === "noul" ? ans.probability : 0.85;
      itemScores[r.id] = prob;
      if (prob < REQUIREMENT_MET_THRESHOLD && defaultPath) {
        rawObjections.push({
          reqId: r.id,
          citedPath: defaultPath,
          probability: prob,
          reason: `${r.id} scored ${(prob * 100).toFixed(0)}% (<80% threshold): "${r.text}" lacks ground-truth implementation/test proof in ${defaultPath}.`,
        });
      }
    }
  }

  for (const stub of opts.packet.stubHits) {
    rawObjections.push({
      reqId: reqSlice[0]?.id ?? "STUB",
      citedPath: stub.path,
      citedQuote: stub.snippet,
      probability: 0.2,
      reason: `Unfinished stub/TODO added in ${stub.path}: \`${stub.snippet}\`.`,
    });
  }

  let visualCheck: AdversaryReceipt["visualCheck"];
  const uiClean = batch.answers.ui_rendered_cleanly;
  const uiPresent = batch.answers.target_present;
  const uiBox = batch.answers.target_bounds;
  // Rule R-19: the fallback cannot see the screenshot, so it reports no visual check and raises no visual objection.
  if (!usedFallbackHeuristic && uiClean?.type === "noul" && uiPresent?.type === "noul") {
    visualCheck = {
      renderedCleanlyProb: uiClean.probability,
      targetPresentProb: uiPresent.probability,
      targetBounds: uiBox?.type === "box" && uiBox.bounds ? uiBox.bounds : [0, 0, 0, 0],
    };
    if ((uiClean.probability < 0.7 || uiPresent.probability < 0.7) && defaultPath) {
      rawObjections.push({
        reqId: "UI",
        citedPath: defaultPath,
        probability: Math.min(uiClean.probability, uiPresent.probability),
        reason: `Visual UI check failed on ${defaultPath} (clean=${(uiClean.probability * 100).toFixed(0)}%, present=${(uiPresent.probability * 100).toFixed(0)}%).`,
      });
    }
  }

  const objections = [...filterActionableObjections(rawObjections, opts.packet), ...factObjections];
  if (!usedFallbackHeuristic && objections.length > 0 && opts.repoRoot) {
    for (const o of objections.slice(0, 2))
      recordAdversaryLesson(opts.repoRoot, `[${o.reqId}] ${o.reason}`);
  }

  return {
    approved: objections.length === 0,
    reviewerModel: usedFallbackHeuristic ? "deterministic-heuristic" : picked.model,
    reviewerKind: usedFallbackHeuristic ? "pool" : picked.kind,
    latencyMs: Date.now() - t0,
    costUsd: usedFallbackHeuristic ? 0 : picked.estimatedCostUsd,
    round: opts.round + 1,
    itemScores,
    objections,
    visualCheck,
    jevTokensRemaining: batch.tokensRemaining ?? null,
  };
}
