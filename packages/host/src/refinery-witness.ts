/**
 * Clean-room Refinery (verify-before-merge queue) and Witness (stale-worker detector)
 * (INSP-18, inspired by `steveyegge/gastown` MIT concepts).
 */

export type WorkerHeartbeat = {
  workerId: string;
  rowId: string;
  startedAt: number;
  lastHeartbeatAt: number;
  verified?: boolean;
};

export type MergeQueueCandidate = {
  rowId: string;
  branch: string;
  checksPassed: boolean;
  reviewApproved: boolean;
};

/** Evaluates which merge-queue candidates satisfy Refinery verify-before-merge gates. */
export function evaluateRefineryQueue(queue: readonly MergeQueueCandidate[]): {
  ready: MergeQueueCandidate[];
  held: Array<{ rowId: string; reason: string }>;
} {
  const ready: MergeQueueCandidate[] = [];
  const held: Array<{ rowId: string; reason: string }> = [];
  for (const item of queue) {
    if (!item.checksPassed) held.push({ rowId: item.rowId, reason: "checks_not_green" });
    else if (!item.reviewApproved) held.push({ rowId: item.rowId, reason: "awaiting_review" });
    else ready.push(item);
  }
  return { ready, held };
}

/** Witness patrol: flags workers that stopped sending heartbeats beyond `staleAfterMs`. */
export function detectStaleWorkers(
  workers: readonly WorkerHeartbeat[],
  opts?: { staleAfterMs?: number; now?: number },
): WorkerHeartbeat[] {
  const staleAfterMs = opts?.staleAfterMs ?? 120_000;
  const now = opts?.now ?? Date.now();
  return workers.filter((w) => now - w.lastHeartbeatAt >= staleAfterMs);
}
