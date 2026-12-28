/**
 * Shared pattern table for provider/CLI quota, rate-limit, out-of-tokens, and subscription/non-payment refusals
 * across every Iris leg (Claude Code, Cursor, Antigravity, Grok, Codex, Muse, Kiro, fx, Copilot, Pi, OpenCode,
 * Gemini CLI, Goose, Qwen Code, and Venice/OpenRouter/LiteLLM pool providers). Zero imports so every classifier
 * shares one source of truth without cycles.
 */

/** Short replies with an explicit error/warning prefix may contain generic codes such as 429 or max_tokens. */
export const ERROR_REPLY_PREFIX_RE = /^\s*(?:⚠|error\b|api error\b|\[error|provider error\b)/i;

/** Subscription non-payment, billing wall, or depleted-credit refusal wording across all legs. */
export const SUBSCRIPTION_BILLING_RE =
  /\b(?:status 402|http 402|error code:\s*402|payment required|payment method|add (?:a )?(?:payment|billing)|update your payment|payment (?:is )?(?:past due|failed|overdue)|billing (?:is )?(?:required|needed)|billing[_\s-]*(?:hard[_\s-]*limit(?:[_\s-]*reached)?|not[_\s-]*active|error)|check your plan and billing|exceeded your current quota|plan has ended|no active (?:[a-z]+ )?subscription|subscription (?:has )?(?:ended|expired|canceled|cancelled|inactive|suspended|past due)|account (?:has been )?(?:deactivated|suspended)|requires usage credits|credit balance is too low|insufficient[_\s-]*(?:quota|funds|credits?|balance|usd|diem)|insufficient (?:[a-z]+ ){0,4}(?:balance|credits?|funds)|balance is exhausted|no balance|overdue-payment|arrearage|spending cap|spend(?:ing)? limit|usage cap|free_user_usage_limit|pro_user_usage_limit|monthly (?:usage )?(?:limit|quota|cap)|premium requests? (?:limit|exceeded|exhausted)|upgrade (?:your )?(?:plan|subscription) to (?:continue|increase))\b|can['’]t use your (?:claude )?subscription|claude\.ai\/settings\/billing/i;

/** Quota exhaustion, ACP `-32003` quota-exceeded, rate limiting, and transient overload across all legs. */
export const QUOTA_OR_RATE_RE =
  /\b(?:429|529|rate[ _-]?limit(?:ed|[_ ]exceeded)?|too many requests|resource[ _]exhausted|quota[ _]?(?:reached|exceeded|exhausted|limit)|usage[ _]?limit(?:[ _]?(?:reached|exceeded))?|hit (?:your|the) (?:[a-z0-9-]+ ){0,3}(?:limit|cap)|reached (?:your|the) (?:[a-z0-9-]+ ){0,3}(?:limit|cap)|(?:5-hour|5h|weekly|daily|monthly|hourly) limit|limit reached|cap reached|throttlingexception|servicequotaexceededexception|overloaded_error|out of (?:usage )?credits?)\b|-32003\b/i;

/** Context-window or max-token exhaustion across all legs. */
export const OUT_OF_TOKENS_RE =
  /\b(?:context[ _](?:window|limit|length)|context_length_exceeded|prompt is (?:longer than|too long)|maximum context|maximum prompt length|token (?:limit|count exceeds)|out of tokens|too many (?:input )?tokens|exceeds the maximum number of tokens|max_(?:output_)?tokens|request too large)\b/i;

/**
 * Unmistakable standalone refusal sentences returned by CLIs that exit normally without a leading `⚠` or `Error:`.
 * Intentionally narrower than `QUOTA_OR_RATE_RE` so ordinary replies like "Added retry for 429 responses." pass.
 */
export const STANDALONE_REFUSAL_RE =
  /can['’]t use your (?:claude )?subscription|(?:your )?(?:plan|subscription) has (?:ended|expired|been (?:canceled|cancelled|suspended))|\bpayment (?:is )?(?:past due|required|failed)\b|\badd a (?:payment|billing) method\b|\bupdate your payment\b|\bno active (?:[a-z]+ )?subscription\b|\brequires usage credits\b|\bcredit balance is too low\b|\byou(?:['’]ve| have)? (?:hit|reached|exceeded) your (?:[a-z0-9-]+ ){0,3}(?:limit|quota|cap)\b|\bplease check your plan and billing\b|\bbilling (?:hard limit|is (?:required|needed))\b|\bbilling_hard_limit_reached\b|\binsufficient (?:usd|diem|credits?|funds|quota|balance)\b|\bbalance is exhausted\b|\boverdue-payment\b|\barrearage\b|claude\.ai\/settings\/billing|\bquota (?:reached|exceeded|exhausted)\b|\busage limit (?:reached|exceeded)\b|\b(?:free|pro)_user_usage_limit\b|\bmonthly quota exceeded\b|\bupgrade (?:your )?(?:plan|subscription) to (?:continue|increase)\b|\b(?:servicequotaexceededexception|throttlingexception|rate_limit_exceeded|overloaded_error|resource_exhausted)\b|-32003\b/i;

/** Generic LiteLLM budget cap wording must not mark a single downstream provider as exhausted. */
const LITELLM_BUDGET_CAP_RE = /\blitellm\b[\s\S]{0,40}\bbudget\b/i;

/** Longest standalone refusal (no `⚠` / `Error:` prefix) treated as a non-answer. */
const STANDALONE_MAX_CHARS = 350;

/** Longest prefixed error reply treated as a non-answer. */
const PREFIXED_MAX_CHARS = 600;

export function isBillingRefusal(text: string): boolean {
  return SUBSCRIPTION_BILLING_RE.test(text);
}

export function isQuotaOrRateText(text: string): boolean {
  return QUOTA_OR_RATE_RE.test(text);
}

export function isTokenLimitText(text: string): boolean {
  return OUT_OF_TOKENS_RE.test(text);
}

export function isLiteLlmBudgetCap(text: string): boolean {
  return LITELLM_BUDGET_CAP_RE.test(text);
}

/** True when a short finished reply is an error/refusal rather than a normal answer. */
export function isShortRefusalReply(text: string): boolean {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return false;
  if (trimmed.length < PREFIXED_MAX_CHARS && ERROR_REPLY_PREFIX_RE.test(trimmed)) return true;
  return (
    trimmed.length <= STANDALONE_MAX_CHARS &&
    !trimmed.includes("```") &&
    STANDALONE_REFUSAL_RE.test(trimmed)
  );
}
