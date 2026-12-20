/**
 * How often the host takes the Claude reading on its own. A live reading starts the Claude CLI, so it is taken every two
 * minutes at most, not every minute. The dial turns stale at five minutes (USAGE_STALE_MS in adapter-claude), so two
 * minutes keeps it well inside that.
 */
export const CLAUDE_USAGE_EVERY_MS = 2 * 60_000;

/**
 * A usage reading kept current in the background. A status reply takes the last reading at once and never waits for a
 * probe, so one slow probe cannot hold a reply up, and the dials stay current whether or not a window is polling.
 */
export type UsageRefresher<T> = {
  /** The last reading and when it was taken, or null before the first one lands. Never waits. */
  last: () => { at: number; value: T } | null;
  /** Probe now. A probe already running is shared, so only one runs at a time. A failed probe keeps the last reading. */
  refresh: () => Promise<void>;
  /** Probe now, then again every `everyMs`, until stop(). The timer does not keep the host process alive. */
  start: () => void;
  stop: () => void;
};

export function createUsageRefresher<T>(opts: {
  probe: () => Promise<T>;
  everyMs: number;
}): UsageRefresher<T> {
  let latest: { at: number; value: T } | null = null;
  let inflight: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;

  const refresh = (): Promise<void> => {
    if (!inflight) {
      inflight = Promise.resolve()
        .then(() => opts.probe())
        .then((value) => {
          latest = { at: Date.now(), value };
        })
        .catch(() => {
          /* keep the last reading */
        })
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  };

  return {
    last: () => latest,
    refresh,
    start: () => {
      if (timer) return;
      void refresh();
      timer = setInterval(() => void refresh(), opts.everyMs);
      timer.unref();
    },
    stop: () => {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
