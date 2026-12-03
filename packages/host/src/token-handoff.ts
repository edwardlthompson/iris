import { AmbiguousSubmitError } from "./leg-failover.js";

/** What a model said before it ran out of tokens, kept so the next agent in line can pick the work up. */
export type TokenHandoff = {
  /** The model that ran out, as the phone names it. */
  from: string;
  /** Its last words or the error it reported, trimmed. */
  partial: string;
};

const OUT_OF_TOKENS =
  /context (window|limit)|maximum context|prompt is too long|token limit|out of tokens|too many tokens|max_tokens|usage limit|quota (reached|exceeded|exhausted|limit)|resource_exhausted|rate[ -]?limit|\b429\b|\b529\b|hit (your|the) limit|limit reached|cap reached|insufficient (credits|quota|balance)|out of credits|credit balance|overloaded_error/i;

/**
 * True when a model stopped because it ran out of tokens, hit a rate/quota limit, or exhausted credits.
 */
export function outOfTokens(err: unknown): boolean {
  if (err instanceof AmbiguousSubmitError) return false;
  const text = err instanceof Error ? err.message : String(err ?? "");
  return OUT_OF_TOKENS.test(text);
}

/** True when a model exited normally (without throwing) but its stopReason or short reply is actually a limit/quota error. */
export function replyHitTokenLimit(text: string, stopReason?: string): boolean {
  if (stopReason && /max_tokens|quota|rate_limit|credit/i.test(stopReason)) return true;
  const trimmed = String(text ?? "").trim();
  // Only treat short error-like replies (< 600 chars) as limit hits so normal long answers discussing rate limits aren't misclassified.
  return trimmed.length > 0 && trimmed.length < 600 && OUT_OF_TOKENS.test(trimmed);
}

const PARTIAL_CHARS = 1200;

/**
 * The prompt the next agent gets after a hand-off. It carries the original request and what the last agent
 * reported, and it tells the agent to check the repo before it changes anything, because the last agent may
 * have edited files before it stopped.
 */
export function tokenHandoffPrompt(original: string, handoffs: TokenHandoff[]): string {
  const last = handoffs[handoffs.length - 1];
  const from = handoffs.map((h) => h.from).join(", then ");
  const said = (last?.partial ?? "").replace(/\s+/g, " ").trim().slice(0, PARTIAL_CHARS);
  const lines = [
    `Continue this task. ${from} ran out of tokens partway through, so you are picking up its work.`,
    "",
    "Original request:",
    original,
    "",
    said
      ? `What ${last?.from} reported before it stopped: ${said}`
      : `${last?.from} stopped without a report.`,
    "",
    "It may already have edited files. Check the repo and the live feed before you change anything, do not redo finished steps, and finish what is left.",
  ];
  return lines.join("\n");
}
