import { randomBytes } from "node:crypto";

/** How long a phone waits for the PC to allow or deny it. */
export const APPROVAL_TTL_MS = 120_000;
/** How many phones may wait for a decision at once. */
export const APPROVAL_MAX = 5;

export type ApprovalOutcome = "allow" | "deny" | "timeout";

export interface PendingApproval {
  id: string;
  label: string;
  requestedAt: number;
  expiresAt: number;
}

export interface PendingApprovals {
  /** Parks a request. `settle` runs once, with the outcome. Null when the list is full. */
  add(label: string, settle: (outcome: ApprovalOutcome) => void): PendingApproval | null;
  /** The PC's answer. False when no request has that id. */
  decide(id: string, allow: boolean): boolean;
  /** Takes a request off the list without deciding it, for example when its phone has gone. */
  drop(id: string): boolean;
  list(): PendingApproval[];
}

export interface PendingApprovalOptions {
  ttlMs?: number;
  max?: number;
  now?: () => number;
  random?: () => string;
}

type Entry = PendingApproval & {
  settle: (outcome: ApprovalOutcome) => void;
  timer: ReturnType<typeof setTimeout>;
};

/** The phones waiting for the PC's decision. A request nobody decides in time is settled as a timeout. */
export function createPendingApprovals(opts: PendingApprovalOptions = {}): PendingApprovals {
  const ttlMs = opts.ttlMs ?? APPROVAL_TTL_MS;
  const max = opts.max ?? APPROVAL_MAX;
  const now = opts.now ?? Date.now;
  const random = opts.random ?? (() => randomBytes(8).toString("hex"));
  const entries = new Map<string, Entry>();

  function take(id: string): Entry | undefined {
    const entry = entries.get(id);
    if (!entry) return undefined;
    clearTimeout(entry.timer);
    entries.delete(id);
    return entry;
  }

  return {
    add(label, settle) {
      if (entries.size >= max) return null;
      const id = random();
      const requestedAt = now();
      const expiresAt = requestedAt + ttlMs;
      const timer = setTimeout(() => take(id)?.settle("timeout"), ttlMs);
      timer.unref?.();
      entries.set(id, { id, label, requestedAt, expiresAt, settle, timer });
      return { id, label, requestedAt, expiresAt };
    },
    decide(id, allow) {
      const entry = take(id);
      if (!entry) return false;
      entry.settle(allow ? "allow" : "deny");
      return true;
    },
    drop(id) {
      return take(id) !== undefined;
    },
    list() {
      return [...entries.values()].map(({ id, label, requestedAt, expiresAt }) => ({
        id,
        label,
        requestedAt,
        expiresAt,
      }));
    },
  };
}
