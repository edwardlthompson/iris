const PASSIVE_ADVICE_RE =
  /\b(you can run|please run|next steps?:|recommended steps?:|to finish, run|run the following|you should run|i could not|unable to complete|cannot be run|cannot run|can't run|manually run|needs your decision|want your yes|tell me the intended|ask before|would you like me to|shall i|should i proceed|waiting for your decision|let me know|stopped before|left to do|not yet fixed|not yet implemented|remaining work|remaining issues|remaining tasks?|still needs?|still requires?|will be handled|outstanding items?|please confirm|confirm if you)\b/i;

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
      reason: "unverified_edits" | "unattempted_recommendations";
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
