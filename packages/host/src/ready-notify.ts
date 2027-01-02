/**
 * Clean-room "Ready for instructions" push state (S93-06, decision 5A):
 * Distinct from turn-end notice. Fires at most once per turn when a run settles
 * and the session is idle/waiting — never while a turn is still running.
 * Contains no prompt or reply text (lock-screen privacy rule AL-1).
 */

export interface ReadyPushEvent {
  type: "ready_for_instructions";
  sessionKey: string;
  turnId: string;
  title: string;
  body: string;
  ts: number;
}

export class ReadyStateTracker {
  private readonly running = new Set<string>();
  private readonly emitted = new Set<string>();

  /** Mark a turn as actively running; suppresses ready pushes until it settles. */
  markRunning(sessionKey: string, turnId: string): void {
    const key = String(sessionKey || "default");
    this.running.add(key);
    this.emitted.delete(`${key}::${turnId}`);
  }

  /**
   * Mark a turn as finished and return a single ready push event if none was already
   * emitted for `(sessionKey, turnId)`. Returns `null` if suppressed.
   */
  markIdle(sessionKey: string, turnId: string, now = Date.now()): ReadyPushEvent | null {
    const key = String(sessionKey || "default");
    const tid = String(turnId || "");
    if (!tid) return null;
    this.running.delete(key);
    const dedup = `${key}::${tid}`;
    if (this.emitted.has(dedup)) return null;
    this.emitted.add(dedup);
    if (this.emitted.size > 500) {
      const oldest = this.emitted.values().next().value;
      if (oldest !== undefined) this.emitted.delete(oldest);
    }
    return {
      type: "ready_for_instructions",
      sessionKey: key,
      turnId: tid,
      title: "Iris · ready",
      body: "Ready for your next instruction.",
      ts: now,
    };
  }

  /** True when the given session still has an active running turn. */
  isRunning(sessionKey: string): boolean {
    return this.running.has(String(sessionKey || "default"));
  }

  /** Attempt to emit while checking running state — returns `null` while active. */
  pollReady(sessionKey: string, turnId: string, now = Date.now()): ReadyPushEvent | null {
    if (this.isRunning(sessionKey)) return null;
    return this.markIdle(sessionKey, turnId, now);
  }
}
