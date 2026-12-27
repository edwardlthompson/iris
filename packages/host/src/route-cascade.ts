/**
 * First-class `cascade` route verb reusing Iris's source ladder (S93-08 / brief S92-08).
 * Pattern adapted from shravaniwaghmare73/llm-cost-gateway (MIT, commit 1e06bdddf13f7198b659029907e442926a3c8d9e; see NOTICE).
 */
import { orderSources, sourceOf, type SourceId, type SourceLikeModel } from "./route-source.js";

export type CascadeAttempt = {
  id: string;
  source: SourceId;
  ok: boolean;
  error?: string;
  durationMs: number;
};

export type CascadeOutcome<T> =
  | {
      verb: "cascade";
      ok: true;
      value: T;
      winnerId: string;
      winnerSource: SourceId;
      attempts: CascadeAttempt[];
    }
  | {
      verb: "cascade";
      ok: false;
      error: string;
      attempts: CascadeAttempt[];
    };

export type CascadeInvokeResult<T> = { ok: true; value: T } | { ok: false; error: string };

/**
 * Tries candidates in ladder/source order, stops at the first success, and records every attempt.
 * Thrown errors are captured as failed attempts so the cascade proceeds to the next candidate.
 */
export async function runCascade<C extends SourceLikeModel, T>(
  candidates: readonly C[],
  invoke: (candidate: C) => Promise<CascadeInvokeResult<T>>,
  opts?: { sourceOrder?: readonly string[]; now?: () => number; preserveOrder?: boolean },
): Promise<CascadeOutcome<T>> {
  const now = opts?.now ?? Date.now;
  const ordered = opts?.preserveOrder
    ? [...candidates]
    : orderSources(opts?.sourceOrder, candidates);
  const attempts: CascadeAttempt[] = [];
  if (ordered.length === 0) {
    return { verb: "cascade", ok: false, error: "No candidates available for cascade.", attempts };
  }
  for (const candidate of ordered) {
    const source = sourceOf(candidate);
    const start = now();
    try {
      const res = await invoke(candidate);
      const durationMs = Math.max(0, now() - start);
      if (res.ok) {
        attempts.push({ id: candidate.id, source, ok: true, durationMs });
        return {
          verb: "cascade",
          ok: true,
          value: res.value,
          winnerId: candidate.id,
          winnerSource: source,
          attempts,
        };
      }
      attempts.push({ id: candidate.id, source, ok: false, error: res.error, durationMs });
    } catch (err) {
      const durationMs = Math.max(0, now() - start);
      attempts.push({
        id: candidate.id,
        source,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
        durationMs,
      });
    }
  }
  const lastErr = attempts.at(-1)?.error ?? "all candidates failed";
  return {
    verb: "cascade",
    ok: false,
    error: `Cascade exhausted ${attempts.length} candidate(s): ${lastErr}`,
    attempts,
  };
}
