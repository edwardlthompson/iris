/** Phone Allow/Deny resumes a host-side tool approval (Cursor canUseTool shape). */
import { emitProducerEvent } from "./feed/feed-producers.js";

type Waiter = (decision: string) => void;

/** How long a tool waits for the phone before it is denied. */
export const PHONE_APPROVAL_TIMEOUT_MS = 2 * 60_000;

/** How long a bot's tool waits for the phone. A bot thread can stay open for a while, so this is longer than the coding chat's wait. */
export const BOT_APPROVAL_TIMEOUT_MS = 30 * 60_000;

const pending = new Map<string, Waiter>();

export function requestPhoneApproval(
  id: string,
  send: (labels: string[]) => void,
  labels = ["Allow", "Deny"],
): Promise<string> {
  send(labels);
  emitProducerEvent("approval.requested", {
    actor: "system",
    refs: [id],
    summary: `Approval requested (${labels.join("/")})`,
  });
  return new Promise((resolve) => {
    pending.set(id, resolve);
  });
}

/**
 * Like requestPhoneApproval, but an answer that never comes counts as the last label (Deny).
 * The phone is not always reachable, and a tool must not stay blocked waiting for it.
 */
export function requestTimedPhoneApproval(
  id: string,
  send: (labels: string[]) => void,
  timeoutMs: number,
  labels = ["Allow", "Deny"],
): Promise<string> {
  const timeoutDecision = labels[labels.length - 1] ?? "Deny";
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (pending.delete(id)) resolve(timeoutDecision);
    }, timeoutMs);
    requestPhoneApproval(id, send, labels).then((decision) => {
      clearTimeout(timer);
      resolve(decision);
    });
  });
}

export function settleApproval(id: string, decision: string): boolean {
  const wait = pending.get(id);
  if (!wait) return false;
  pending.delete(id);
  emitProducerEvent("approval.settled", {
    actor: "owner",
    refs: [id],
    summary: `Approval ${id}: ${decision}`,
  });
  wait(decision);
  return true;
}

/** True while an approval with this id is waiting for the phone. */
export function approvalPending(id: string): boolean {
  return pending.has(id);
}

/** Ends every open approval as Deny (or the given label). Used when the owner hits Stop. */
export function denyAllPending(decision = "Deny"): number {
  const ids = [...pending.keys()];
  for (const id of ids) settleApproval(id, decision);
  return ids.length;
}
