/**
 * Per-source circuit breaker and monthly budget guard (S93-09 / brief S92-09).
 * Pattern adapted from WyattAu/model-router (Apache-2.0, commit 40df73ab7a585ebc00f9053a27fe8579f2e1b60d; see NOTICE).
 */

export const BREAKER_FAILURE_THRESHOLD = 3;
export const BREAKER_WINDOW_MS = 3_600_000;
export const BREAKER_COOLDOWN_MS = 3_600_000;

export type SourceBreakerOpts = {
  failureThreshold?: number;
  windowMs?: number;
  cooldownMs?: number;
  now?: () => number;
};

export type SourceBreakerStatus = {
  open: boolean;
  failuresInWindow: number;
  openedUntil: number | null;
};

/**
 * Rolling-window circuit breaker keyed by source id.
 * Three failures within one hour open the breaker for one hour; it closes automatically after cooldown.
 */
export function createSourceBreaker(opts: SourceBreakerOpts = {}) {
  const threshold = opts.failureThreshold ?? BREAKER_FAILURE_THRESHOLD;
  const windowMs = opts.windowMs ?? BREAKER_WINDOW_MS;
  const cooldownMs = opts.cooldownMs ?? BREAKER_COOLDOWN_MS;
  const now = opts.now ?? Date.now;
  const failures = new Map<string, number[]>();
  const openUntil = new Map<string, number>();

  function prune(source: string, t: number): number[] {
    const cutoff = t - windowMs;
    const active = (failures.get(source) ?? []).filter((ts) => ts > cutoff);
    if (active.length) failures.set(source, active);
    else failures.delete(source);
    const until = openUntil.get(source);
    if (until !== undefined && t >= until) openUntil.delete(source);
    return active;
  }

  return {
    status(source: string): SourceBreakerStatus {
      const t = now();
      const active = prune(source, t);
      const until = openUntil.get(source) ?? null;
      return { open: until !== null, failuresInWindow: active.length, openedUntil: until };
    },

    canCall(source: string): boolean {
      return !this.status(source).open;
    },

    recordFailure(source: string): SourceBreakerStatus {
      const t = now();
      const active = prune(source, t);
      active.push(t);
      failures.set(source, active);
      if (active.length >= threshold) {
        openUntil.set(source, t + cooldownMs);
      }
      const until = openUntil.get(source) ?? null;
      return { open: until !== null, failuresInWindow: active.length, openedUntil: until };
    },

    recordSuccess(source: string): SourceBreakerStatus {
      failures.delete(source);
      openUntil.delete(source);
      return { open: false, failuresInWindow: 0, openedUntil: null };
    },
  };
}

export type SourceBudgetOutcome =
  { ok: true; remainingUsd: number | null } | { ok: false; reason: string };

/** Checks a per-source monthly spend cap. A `null` cap never refuses. */
export function checkSourceBudget(input: {
  source: string;
  spentUsd: number;
  monthlyCapUsd: number | null;
}): SourceBudgetOutcome {
  if (input.monthlyCapUsd === null) return { ok: true, remainingUsd: null };
  if (input.spentUsd >= input.monthlyCapUsd) {
    return {
      ok: false,
      reason: `Source ${input.source} reached its monthly cap ($${input.spentUsd.toFixed(2)} / $${input.monthlyCapUsd.toFixed(2)}).`,
    };
  }
  return {
    ok: true,
    remainingUsd: Math.round((input.monthlyCapUsd - input.spentUsd) * 10_000) / 10_000,
  };
}
