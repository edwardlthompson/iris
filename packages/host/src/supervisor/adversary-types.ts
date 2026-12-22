/**
 * Types and citation post-filter for the Cross-Model Adversary gate (#102).
 */

import { isIgnoredAuditPath, type GroundTruthAuditPacket } from "./audit-packet.js";

export const ADVERSARY_MAX_ROUNDS = 2;
export const REQUIREMENT_MET_THRESHOLD = 0.8;

export type AdversaryObjection = {
  reqId: string;
  citedPath?: string;
  citedQuote?: string;
  probability: number;
  reason: string;
};

export type AdversaryReceipt = {
  approved: boolean;
  reviewerModel: string;
  reviewerKind: "jev" | "pool" | "ollama" | "skipped";
  latencyMs: number;
  costUsd: number;
  round: number;
  disputeCapReached?: boolean | undefined;
  itemScores: Record<string, number>;
  objections: AdversaryObjection[];
  visualCheck?:
    | {
        renderedCleanlyProb: number;
        targetPresentProb: number;
        targetBounds: [number, number, number, number];
      }
    | undefined;
  jevTokensRemaining?: number | null | undefined;
};

const NITPICK_RE =
  /\b(?:nit:|nitpick|style\s+preference|consider\s+renaming|optional\s+suggestion|minor\s+formatting|aesthetic\s+only)\b/i;

/**
 * Strip uncited or purely stylistic nitpicks: an objection survives ONLY if it is not a
 * subjective nitpick AND cites both a requirement id (`R#` / `STUB` / `UI`) AND either
 * a real file path in `manifest` OR a >=8-char verbatim quote from diff/ledger output.
 */
export function filterActionableObjections(
  candidates: readonly AdversaryObjection[],
  pkt: GroundTruthAuditPacket,
): AdversaryObjection[] {
  const manifestPaths = pkt.manifest
    .map((m) => m.path.replace(/\\/g, "/").toLowerCase())
    .filter((mp) => !isIgnoredAuditPath(mp));
  const haystack = `${pkt.diffHunks}\n${pkt.commandRuns.map((c) => c.tail).join("\n")}`;

  return candidates.filter((obj) => {
    if (!obj.reqId || !/^(?:R\d+|STUB|UI)$/i.test(obj.reqId)) return false;
    if (NITPICK_RE.test(obj.reason)) return false;
    if (obj.citedPath && isIgnoredAuditPath(obj.citedPath)) return false;
    const citedPathOk = Boolean(
      obj.citedPath &&
      manifestPaths.some((mp) => {
        const cp = obj.citedPath!.replace(/\\/g, "/").toLowerCase();
        return mp === cp || mp.endsWith(`/${cp}`) || cp.endsWith(`/${mp}`);
      }),
    );
    const quoteOk = Boolean(
      obj.citedQuote &&
      obj.citedQuote.trim().length >= 8 &&
      haystack.includes(obj.citedQuote.trim()),
    );
    return citedPathOk || quoteOk;
  });
}
