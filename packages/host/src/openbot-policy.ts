import { isBillingRefusal } from "./leg-limit-patterns.js";

/**
 * Clean-room OpenBot parity: approval outcomes, standing rules, turn origins,
 * work-owner metadata, and unified model-call retry/exhaustion classification.
 * Adapted from CopilotKit/OpenBot (MIT, b267acafb2f9aed9a8c8182c3fdb774f6b28ad63).
 */
export type ApprovalOutcomeKind = "allowed" | "denied" | "expired" | "blocked" | "hand_off";
export type PreExecRule = "ask_first" | "allowed" | "off";
export type TurnOrigin = "user" | "schedule" | "chief_of_staff" | "peer" | "routine";

export type WorkOwner = {
  botId: string;
  botName: string;
  origin: TurnOrigin;
  startedAt: number;
};

export type ApprovalActionMeta = {
  policy?:
    | {
        source: string;
        behaviour?: string | undefined;
        closed?: boolean | undefined;
      }
    | undefined;
};

/**
 * Standing rules ("Always allow for this Bot" / "Allow for this conversation") are offered
 * except on task-triggered actions, admin-closed kinds, or human hand-offs.
 */
export function offersStandingRule(action: ApprovalActionMeta): boolean {
  const policy = action.policy;
  return policy?.source !== "task" && policy?.closed !== true && policy?.behaviour !== "hand_off";
}

/** Message returned to the model when an action did not execute through the bot. */
export function outcomeForModel(kind: ApprovalOutcomeKind, detail?: string): string {
  const note = detail?.trim() ? ` (${detail.trim().slice(0, 160)})` : "";
  switch (kind) {
    case "allowed":
      return `Approved by the owner.${note}`;
    case "denied":
      return `The owner declined this action${note}. Do not retry it via another command or path.`;
    case "expired":
      return `This approval request expired before the owner answered${note}. Stop and ask before retrying.`;
    case "blocked":
      return `Blocked by policy${note}. Report this clearly and do not bypass it.`;
    case "hand_off":
      return `Handed off to the owner to complete directly${note}.`;
  }
}

/** Human-facing copy for the same outcome (never shows model scolding to the person). */
export function outcomeForPerson(kind: ApprovalOutcomeKind, detail?: string): string {
  const note = detail?.trim() ? `: ${detail.trim().slice(0, 160)}` : "";
  switch (kind) {
    case "allowed":
      return `Allowed${note}`;
    case "denied":
      return `You declined this action${note}`;
    case "expired":
      return `Approval timed out${note}`;
    case "blocked":
      return `Blocked by approval rule${note}`;
    case "hand_off":
      return `Waiting for you to finish this step${note}`;
  }
}

export function resolveTurnOrigin(opts: {
  askedBy?: string | undefined;
  scheduled?: boolean | undefined;
  chiefOfStaff?: boolean | undefined;
  routine?: boolean | undefined;
}): TurnOrigin {
  if (opts.askedBy) return "peer";
  if (opts.chiefOfStaff) return "chief_of_staff";
  if (opts.routine) return "routine";
  if (opts.scheduled) return "schedule";
  return "user";
}

export type ModelErrorClass = "temporary" | "needs_person";

export type RetryDecision = {
  kind: ModelErrorClass;
  retryable: boolean;
  delayMs: number;
  reason: string;
};

export const MODEL_RETRY_POLICY = {
  maxAttempts: 10,
  baseDelayMs: 500,
  maxDelayMs: 32_000,
} as const;

const NEEDS_PERSON_RE =
  /\b(insufficient[_\s-]*(?:quota|balance|credit|funds)|billing|spend[_\s-]*limit|credit[_\s-]*balance|out of credits|payment required|invalid[_\s-]*api[_\s-]*key|unauthorized|forbidden|authentication failed|daily quota|account suspended)\b/i;

const TEMPORARY_RE =
  /\b(overloaded|rate[_\s-]*limit|too many requests|timeout|timed out|etimedout|econnreset|socket hang up|service unavailable|bad gateway|gateway timeout|stream stalled)\b/i;

/**
 * OpenBot's single retry classification rule:
 * - spend-limit 429s, 401/402/403, and exhausted credits -> `needs_person` (never retry)
 * - transient 429 throttle, 5xx, 529, timeouts, resets -> `temporary` with exp backoff 500ms..32s
 */
export function classifyModelError(
  errorText: string,
  httpStatus?: number,
  attempt = 0,
): RetryDecision {
  const msg = String(errorText || "");
  if (
    httpStatus === 401 ||
    httpStatus === 402 ||
    httpStatus === 403 ||
    NEEDS_PERSON_RE.test(msg) ||
    isBillingRefusal(msg)
  ) {
    return {
      kind: "needs_person",
      retryable: false,
      delayMs: 0,
      reason: "Account, key, or balance limit requires owner action.",
    };
  }
  const transientStatus =
    httpStatus === 408 ||
    httpStatus === 429 ||
    httpStatus === 500 ||
    httpStatus === 502 ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    httpStatus === 529;
  if (transientStatus || TEMPORARY_RE.test(msg)) {
    const exp = Math.max(0, Math.min(attempt, 8));
    const delayMs = Math.min(
      MODEL_RETRY_POLICY.maxDelayMs,
      MODEL_RETRY_POLICY.baseDelayMs * 2 ** exp,
    );
    const retryable = attempt < MODEL_RETRY_POLICY.maxAttempts;
    return {
      kind: "temporary",
      retryable,
      delayMs: retryable ? delayMs : 0,
      reason: retryable
        ? `Temporary provider error; retry in ${Math.round(delayMs / 1000)}s.`
        : "Temporary provider error exceeded retry cap.",
    };
  }
  return {
    kind: "needs_person",
    retryable: false,
    delayMs: 0,
    reason: "Non-transient error; stop retrying this model.",
  };
}
