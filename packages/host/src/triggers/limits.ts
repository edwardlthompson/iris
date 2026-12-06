/**
 * Limits for routines (Phase 1). A run is a trigger that passed its gap and went on to the judgment check or the main
 * turn. The hourly windows live in memory, so a restart starts them empty. The last run time of each routine is saved
 * with the routine, so the five-minute gap survives a restart.
 */
export const SCHEDULED_MIN_GAP_MS = 5 * 60_000;
export const MAX_RUNS_PER_ROUTINE_PER_HOUR = 200;
export const MAX_RUNS_PER_HOUR = 300;
/** Run records kept per routine. */
export const RUN_RECORDS_KEPT = 20;
/** Routines one bot may have. */
export const MAX_ROUTINES_PER_BOT = 50;

const HOUR_MS = 60 * 60_000;

export type LimitCheck = { ok: true } | { ok: false; reason: string };

export class RunLimiter {
  private all: number[] = [];
  private readonly byRoutine = new Map<string, number[]>();

  /** Whether a run of this routine may start at `now`. It does not record the run: call record() when it starts. */
  check(
    routineId: string,
    now: number,
    opts: { scheduled: boolean; lastRunAt?: number | undefined },
  ): LimitCheck {
    if (
      opts.scheduled &&
      opts.lastRunAt !== undefined &&
      now - opts.lastRunAt < SCHEDULED_MIN_GAP_MS
    ) {
      return { ok: false, reason: "Scheduled runs need five minutes between them." };
    }
    this.prune(now);
    if ((this.byRoutine.get(routineId)?.length ?? 0) >= MAX_RUNS_PER_ROUTINE_PER_HOUR) {
      return {
        ok: false,
        reason: `This routine has used its ${MAX_RUNS_PER_ROUTINE_PER_HOUR} runs for the hour.`,
      };
    }
    if (this.all.length >= MAX_RUNS_PER_HOUR) {
      return {
        ok: false,
        reason: `All routines have used their ${MAX_RUNS_PER_HOUR} runs for the hour.`,
      };
    }
    return { ok: true };
  }

  record(routineId: string, now: number): void {
    this.all.push(now);
    const mine = this.byRoutine.get(routineId) ?? [];
    mine.push(now);
    this.byRoutine.set(routineId, mine);
  }

  /** Drops runs that are an hour old or older. */
  private prune(now: number): void {
    const fresh = (t: number) => now - t < HOUR_MS;
    this.all = this.all.filter(fresh);
    for (const [id, times] of this.byRoutine) {
      const kept = times.filter(fresh);
      if (kept.length) this.byRoutine.set(id, kept);
      else this.byRoutine.delete(id);
    }
  }
}
