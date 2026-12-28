/**
 * Session-aware complexity adjustment & weighted channel backoff (INSP-10).
 * Inspired by `vllm-project/semantic-router` & `Portkey-AI/gateway`.
 */

export function adjustComplexityForSession(
  baseComplexity: number,
  session: { turnCount: number; recentFailures: number; hasDiff?: boolean },
): number {
  let score = Math.max(0, Math.min(1, baseComplexity));
  if (session.recentFailures >= 2) score += 0.2;
  else if (session.recentFailures === 1) score += 0.1;
  if (session.hasDiff) score += 0.1;
  if (session.turnCount >= 8) score += 0.05;
  return Number(Math.max(0, Math.min(1, score)).toFixed(3));
}

export function channelWeightWithBackoff(input: {
  baseWeight: number;
  consecutiveFailures: number;
  maxBackoffMs?: number;
}): { weight: number; disabled: boolean; retryAfterMs: number } {
  const fails = Math.max(0, Math.floor(input.consecutiveFailures));
  const maxMs = input.maxBackoffMs ?? 300_000;
  if (fails === 0) return { weight: input.baseWeight, disabled: false, retryAfterMs: 0 };
  const weight = Number((input.baseWeight / Math.pow(2, Math.min(fails, 6))).toFixed(4));
  const retryAfterMs = Math.min(maxMs, 5_000 * Math.pow(2, Math.min(fails - 1, 6)));
  return { weight, disabled: fails >= 5, retryAfterMs };
}
