/**
 * Caching for slow reads. Within the time to live, a caller gets the last result, and callers that arrive while
 * a run is in progress share that run, so a burst of asks costs one read. A failure is not kept. `peek` returns
 * the last result even when it is stale, and never starts a run, so a reply can go out at once while a fresh
 * result is computed.
 */

export type Clock = () => number;

export interface TtlFlight<T> {
  /** The last result while it is fresh; otherwise a new run, shared with callers that arrive meanwhile. */
  (): Promise<T>;
  /** The last successful result, however old; undefined before the first one. Never starts a run. */
  peek(): T | undefined;
}

export function ttlSingleFlight<T>(
  produce: () => Promise<T>,
  ttlMs: number,
  now: Clock = Date.now,
): TtlFlight<T> {
  let last: { at: number; value: T } | undefined;
  let running: Promise<T> | undefined;
  const get = (): Promise<T> => {
    if (last && now() - last.at < ttlMs) return Promise.resolve(last.value);
    if (running) return running;
    running = Promise.resolve()
      .then(() => produce())
      .then((value) => {
        last = { at: now(), value };
        return value;
      })
      .finally(() => {
        running = undefined;
      });
    return running;
  };
  return Object.assign(get, { peek: (): T | undefined => last?.value });
}

/** One `ttlSingleFlight` per key, such as the repository a listing is for. */
export function keyedTtlSingleFlight<K, T>(
  produce: (key: K) => Promise<T>,
  ttlMs: number,
  now: Clock = Date.now,
): (key: K) => Promise<T> {
  const flights = new Map<K, TtlFlight<T>>();
  return (key: K) => {
    let flight = flights.get(key);
    if (!flight) {
      flight = ttlSingleFlight(() => produce(key), ttlMs, now);
      flights.set(key, flight);
    }
    return flight();
  };
}
