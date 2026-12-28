import { ClaudeRunError } from "./claude-failure.js";
import { AmbiguousSubmitError } from "./leg-failover.js";
import { isBillingRefusal, isQuotaOrRateText, isTokenLimitText } from "./leg-limit-patterns.js";
import { quotaNoticeIn } from "./quota-hold.js";

export type QuotaFailureKind = "credits" | "tokens";

/** A provider refused the turn because its quota is spent, rather than answering the prompt. */
export class QuotaLimitError extends Error {
  readonly name = "QuotaLimitError";

  constructor(
    readonly kind: QuotaFailureKind,
    readonly partial: string,
    readonly toolUses: number,
    readonly retryAt?: number,
  ) {
    super(partial || (kind === "tokens" ? "Model token limit reached" : "Model quota reached"));
  }
}

/**
 * Normalize the different quota, billing/subscription, and rate-limit spellings used by every CLI,
 * Claude, ACP (`-32003`), and OpenAI-compatible provider. Token/context exhaustion is included because
 * it needs the same continuation handoff.
 */
export function classifyQuotaText(
  text: string,
  stopReason = "",
  now = Date.now(),
): { kind: QuotaFailureKind; retryAt?: number } | null {
  const notice = quotaNoticeIn(text, now);
  if (notice) return { kind: "credits", retryAt: notice.retryAt };
  const blob = `${stopReason}\n${text}`.trim();
  if (!blob) return null;
  if (isBillingRefusal(blob) || isQuotaOrRateText(blob)) return { kind: "credits" };
  if (isTokenLimitText(blob)) return { kind: "tokens" };
  return null;
}

export function quotaFailureFromError(err: unknown): {
  kind: QuotaFailureKind;
  partial: string;
  toolUses: number;
  retryAt?: number;
} | null {
  if (err instanceof AmbiguousSubmitError) return null;
  if (err instanceof QuotaLimitError) {
    return {
      kind: err.kind,
      partial: err.partial || err.message,
      toolUses: err.toolUses,
      ...(err.retryAt === undefined ? {} : { retryAt: err.retryAt }),
    };
  }
  if (err instanceof ClaudeRunError) {
    const kind = classifyQuotaText(err.partial.slice(0, 600), err.stopReason);
    return kind
      ? { ...kind, partial: err.partial || err.stopReason, toolUses: err.toolUses }
      : null;
  }
  if (!(err instanceof Error)) return null;
  const kind = classifyQuotaText(err.message);
  return kind ? { ...kind, partial: err.message, toolUses: 0 } : null;
}
