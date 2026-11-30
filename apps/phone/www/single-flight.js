/**
 * Collapse concurrent calls into one run: while a call is in flight, further calls return the
 * same promise instead of starting another. Used so only one reconnect walks the rungs at a time.
 */
export function singleFlight(fn) {
  let inflight = null;
  return (...args) => {
    if (!inflight) {
      inflight = Promise.resolve()
        .then(() => fn(...args))
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  };
}
