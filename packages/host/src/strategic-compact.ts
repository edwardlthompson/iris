/**
 * Clean-room strategic compaction advisor (inspired by affaan-m/ECC strategic-compact).
 * Tracks per-session tool calls and suggests phase-boundary compaction at logical intervals
 * instead of relying solely on mid-task overflow compaction.
 */

export type CompactSuggestion = {
  shouldSuggest: boolean;
  toolCount: number;
  message: string | null;
};

export type StrategicCompactOptions = {
  threshold?: number | undefined;
  interval?: number | undefined;
};

const DEFAULT_THRESHOLD = 50;
const DEFAULT_INTERVAL = 25;

function positiveInt(raw: number | string | undefined, fallback: number): number {
  const n = typeof raw === "number" ? raw : Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** Resolves strategic compaction threshold from options or `COMPACT_THRESHOLD` env var. */
export function resolveCompactThreshold(override?: number): number {
  return positiveInt(override ?? process.env.COMPACT_THRESHOLD, DEFAULT_THRESHOLD);
}

/** Stateless check for whether `toolCount` sits on a strategic compaction checkpoint. */
export function checkStrategicCompact(
  toolCount: number,
  opts?: StrategicCompactOptions,
): CompactSuggestion {
  const threshold = resolveCompactThreshold(opts?.threshold);
  const interval = positiveInt(opts?.interval, DEFAULT_INTERVAL);
  if (toolCount === threshold) {
    return {
      shouldSuggest: true,
      toolCount,
      message: `${toolCount} tool calls reached — consider compacting context if moving from exploration to implementation.`,
    };
  }
  if (toolCount > threshold && (toolCount - threshold) % interval === 0) {
    return {
      shouldSuggest: true,
      toolCount,
      message: `${toolCount} tool calls reached — good checkpoint to compact stale context before the next phase.`,
    };
  }
  return { shouldSuggest: false, toolCount, message: null };
}

/** Tracks per-session tool call counts in memory with phase/compaction resets. */
export class StrategicCompactAdvisor {
  private readonly counts = new Map<string, number>();

  constructor(private readonly defaults?: StrategicCompactOptions) {}

  recordToolCall(sessionId: string, opts?: StrategicCompactOptions): CompactSuggestion {
    const next = (this.counts.get(sessionId) ?? 0) + 1;
    this.counts.set(sessionId, next);
    return checkStrategicCompact(next, { ...this.defaults, ...opts });
  }

  countFor(sessionId: string): number {
    return this.counts.get(sessionId) ?? 0;
  }

  reset(sessionId: string): void {
    this.counts.delete(sessionId);
  }
}
