const PASSIVE_ADVICE_RE =
  /\b(you can run|please run|next steps?:|recommended steps?:|to finish, run|run the following|you should run|i could not|unable to complete|cannot be run|cannot run|can't run|manually run|needs your decision|want your yes|tell me the intended|ask before|would you like me to|shall i|should i proceed|waiting for your decision|let me know|stopped before|left to do|not yet fixed|not yet implemented|remaining work|remaining issues|remaining tasks?|still needs?|still requires?|will be handled|outstanding items?|please confirm|confirm if you)\b/i;

/** Shared policy appended to coding turns so every leg monitors CI until green and fixes failures. */
export const CI_MONITORING_POLICY =
  "CI Monitoring & Fix Loop: Never give up while CI checks, builds, or release workflows are queued, running, or red. Watch them to completion with `gh run watch <id> --exit-status --compact` (or `gh pr checks --watch`) rather than stopping early or running blind empty sleep loops. If any check comes back red or a PR has merge conflicts, fetch the failing log (`gh run view <id> --log-failed`), fix the root cause, commit, push, and watch the rerun until every required check goes green and the task is fully complete. Stop only once CI is green or a true external OAuth/2FA/CAPTCHA/payment gate blocks you.";

const UNFINISHED_CI_RE =
  /\b(?:checks?|ci|runners?|workflows?|builds?)\s+(?:(?:are|is|remain|remains)(?:\s+still)?|still)\s+(?:pending|queued|running|in progress|failing|red|broken)\b|\bstopped\s+(?:before|waiting)[^.\n]{0,120}\b(?:queued|pending|running|ci|checks?|runners?|failing|red)\b|\b(?:check|ci|workflow|build)\s+(?:failed|came back red|is red|turned red)\b/i;

const CI_NUDGE_MESSAGE =
  "RELENTLESS CI MONITORING REQUIRED: Do NOT stop while CI checks, builds, or release workflows are queued, running, or failing. Run `gh run watch <id> --exit-status --compact` (or `gh pr checks --watch`) until every required check completes. If any check is red, inspect `gh run view <id> --log-failed`, diagnose and fix the root cause, commit, push, and watch the rerun until CI goes green and the request is completely done.";

/** True when a reply stops while CI checks/builds are still queued, running, or failing. */
export function isUnfinishedCiReply(text: string): boolean {
  return UNFINISHED_CI_RE.test(String(text || ""));
}

const CONTEXTUAL_HUMAN_GATE_RE =
  /\b(?:oauth(?:\s+login|\s+approval|\s+sign-?in)?\s+(?:is\s+)?required|(?:blocked\s+by|waiting\s+for(?:\s+your)?|requires?(?:\s+you\s+to)?|please\s+(?:enter|paste|complete|approve)|need\s+your\s+live)\s+[^.\n]{0,50}\b(?:oauth|2fa|two-factor|mfa|captcha|live\s+credit\s+card|secret\s+api\s+key|production\s+deploy))\b/i;

/**
 * Contextual human-only gate check (#103): distinguishes real external MFA/OAuth/CAPTCHA
 * blockers from ordinary code mentions like `src/billing.ts`, `login.tsx`, or `apiKey`.
 */
export function isContextualHumanGate(text: string): boolean {
  const scrubbed = String(text || "").replace(
    /\b[\w./\\-]+\.(?:ts|tsx|js|jsx|py|go|rs|java|kt|json|md)\b/gi,
    "[file]",
  );
  return CONTEXTUAL_HUMAN_GATE_RE.test(scrubbed);
}

export type CompletionDecision =
  | { action: "accept" }
  | {
      action: "nudge";
      reason: "unverified_edits" | "unfinished_ci" | "unattempted_recommendations";
      message: string;
    };

/**
 * Automatic Finish & Verify + "Skip the Human" continuation guard (#59, #60).
 * Pushes the agent to verify edits and resolve fixable recommendations itself unless a true human-only gate applies.
 */
export function evaluateTurnCompletion(opts: {
  replyText: string;
  modifiedCount: number;
  ranVerifyCmd: boolean;
  hasCommandTool: boolean;
  nudgesUsed: number;
  maxNudges?: number;
}): CompletionDecision {
  const maxNudges = opts.maxNudges ?? 16;
  if (opts.nudgesUsed >= maxNudges) return { action: "accept" };

  if (opts.modifiedCount > 0 && !opts.ranVerifyCmd && opts.hasCommandTool) {
    return {
      action: "nudge",
      reason: "unverified_edits",
      message:
        "You modified files without running verification. Run the relevant lint, typecheck, or test command via propose_command now and fix any failures before replying.",
    };
  }

  const text = String(opts.replyText || "");
  if (opts.hasCommandTool && !isContextualHumanGate(text) && isUnfinishedCiReply(text)) {
    return {
      action: "nudge",
      reason: "unfinished_ci",
      message: CI_NUDGE_MESSAGE,
    };
  }
  if (opts.hasCommandTool && PASSIVE_ADVICE_RE.test(text) && !isContextualHumanGate(text)) {
    return {
      action: "nudge",
      reason: "unattempted_recommendations",
      message:
        "RELENTLESS EXECUTION REQUIRED: Do NOT stop, ask for confirmation, or leave recommendations/blockers for the user. Analyze the codebase/errors, make the most logical engineering choice, fix every side task, test failure, dependency, or blocker yourself, verify everything passes, and finish the entire request end-to-end unless blocked by an external OAuth/2FA/CAPTCHA/payment gate.",
    };
  }

  return { action: "accept" };
}

import { normalizeErrorFingerprint } from "./pool-guard-repeat.js";

/**
 * Stuck-loop detector (#64): tracks (toolName, normalizedErrorSignature) and consecutive errors
 * so repeated failures trigger mid-turn escalation or loop-breaking.
 */
export class StuckLoopTracker {
  private readonly counts = new Map<string, number>();
  private consecutiveErrors = 0;

  recordSuccess(): void {
    this.consecutiveErrors = 0;
  }

  recordError(
    toolName: string,
    errorText: string,
  ): { escalate: boolean; reason: string; repeatCount: number } {
    this.consecutiveErrors += 1;
    const sig = `${toolName}:${normalizeErrorFingerprint(errorText)}`;
    const next = (this.counts.get(sig) ?? 0) + 1;
    this.counts.set(sig, next);
    if (next >= 2) {
      return {
        escalate: true,
        reason: `repeated error (${next}x) on ${toolName}`,
        repeatCount: next,
      };
    }
    if (this.consecutiveErrors >= 3) {
      return {
        escalate: true,
        reason: `${this.consecutiveErrors} consecutive tool errors`,
        repeatCount: next,
      };
    }
    return { escalate: false, reason: "", repeatCount: next };
  }
}
