import { AmbiguousSubmitError } from "./leg-failover.js";

/** What a model said before it ran out of tokens, kept so the next agent in line can pick the work up. */
export type TokenHandoff = {
  /** The model that ran out, as the phone names it. */
  from: string;
  /** Its last words or the error it reported, trimmed. */
  partial: string;
};

const OUT_OF_TOKENS =
  /context (window|limit)|maximum context|prompt is too long|token limit|out of tokens|too many tokens|max_tokens|usage limit|quota (exceeded|exhausted)/i;

/**
 * True when a model stopped because it ran out of tokens or usage: a full context window, a token cap, or a
 * spent usage limit. Turn limits and refusals for lack of credits are not included here.
 */
export function outOfTokens(err: unknown): boolean {
  if (err instanceof AmbiguousSubmitError) return false;
  const text = err instanceof Error ? err.message : String(err ?? "");
  return OUT_OF_TOKENS.test(text);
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
