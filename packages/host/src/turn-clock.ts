/**
 * A turn's limit counts only the time the turn is working. Time spent waiting on the owner's approval, or on another
 * bot's answer, has its own limits (the approval window, and the other bot's own turn cap), so it must not use up this
 * turn's limit. Otherwise a step the owner allows late ends the turn before its reply is written.
 */
export type TurnClock = {
  /** Milliseconds the turn has been working, not counting the time in holds. */
  activeMs: () => number;
  /** Runs `work` with the clock stopped. Holds may overlap: the clock runs again when the last one ends. */
  hold: <T>(work: () => Promise<T>) => Promise<T>;
};

export function newTurnClock(now: () => number = Date.now): TurnClock {
  const startedAt = now();
  let heldMs = 0;
  let holds = 0;
  let heldSince = 0;
  return {
    activeMs: () => now() - startedAt - heldMs - (holds > 0 ? now() - heldSince : 0),
    async hold(work) {
      if (holds === 0) heldSince = now();
      holds += 1;
      try {
        return await work();
      } finally {
        holds -= 1;
        if (holds === 0) heldMs += now() - heldSince;
      }
    },
  };
}

/**
 * Calls onExpire once the turn has been working for limitMs. The check runs every `everyMs`, so a hold never
 * schedules a timer for its whole length. Returns a function that stops the watch.
 */
export function watchTurnLimit(
  clock: TurnClock,
  limitMs: number,
  onExpire: () => void,
  everyMs = 250,
): () => void {
  const timer = setInterval(() => {
    if (clock.activeMs() < limitMs) return;
    clearInterval(timer);
    onExpire();
  }, everyMs);
  return () => clearInterval(timer);
}
