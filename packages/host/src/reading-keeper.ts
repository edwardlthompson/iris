/**
 * Keeps the last real answer of each probe for a while. safeProbe answers a probe that timed out with the value the
 * caller gives it, and a real "no" or an empty list can look the same. So a probe that can time out answers null for
 * "unknown", and the caller passes null as the sentinel: a real answer is never null. When the answer is unknown, the
 * last real answer is used if it is inside the window, and whenTimedOut otherwise.
 *
 * A call can also finish after safeProbe has already timed it out. Its real answer is then passed to record, so the
 * next call that times out still has a real answer to give, instead of the fallback.
 */
export interface ReadingKeeper {
  keep<T, S>(key: string, raw: T | S, sentinel: S, whenTimedOut: T, now: number): T;
  record<T>(key: string, value: T, now: number): void;
}

export function createReadingKeeper(keepMs: number): ReadingKeeper {
  const kept = new Map<string, { at: number; value: unknown }>();
  return {
    keep<T, S>(key: string, raw: T | S, sentinel: S, whenTimedOut: T, now: number): T {
      if (raw !== sentinel) {
        kept.set(key, { at: now, value: raw });
        return raw as T;
      }
      const last = kept.get(key);
      return last && now - last.at < keepMs ? (last.value as T) : whenTimedOut;
    },
    record<T>(key: string, value: T, now: number): void {
      kept.set(key, { at: now, value });
    },
  };
}
