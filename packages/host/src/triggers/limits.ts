import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "../atomic-store.js";

/**
 * Limits for routines (Phase 1 + C-018 persistence).
 * Hourly windows optionally persist to ~/.iris/routine-limits.json so restarts never reset rate limits.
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

interface PersistedLimiterState {
  all: number[];
  byRoutine: Record<string, number[]>;
}

function defaultStateFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "routine-limits.json");
}

export class RunLimiter {
  private all: number[] = [];
  private readonly byRoutine = new Map<string, number[]>();
  private readonly persistPath?: string | undefined;

  constructor(opts?: { persistPath?: string | undefined }) {
    this.persistPath = opts?.persistPath;
    if (this.persistPath) this.load();
  }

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
    if (this.persistPath) this.save();
  }

  load(filePath = this.persistPath ?? defaultStateFile()): void {
    const raw = safeReadJson<PersistedLimiterState>(filePath, { all: [], byRoutine: {} });
    this.all = Array.isArray(raw.all) ? raw.all.filter((n) => typeof n === "number") : [];
    this.byRoutine.clear();
    if (raw.byRoutine && typeof raw.byRoutine === "object") {
      for (const [k, v] of Object.entries(raw.byRoutine)) {
        if (Array.isArray(v))
          this.byRoutine.set(
            k,
            v.filter((n) => typeof n === "number"),
          );
      }
    }
  }

  save(filePath = this.persistPath ?? defaultStateFile()): void {
    const byRoutine: Record<string, number[]> = {};
    for (const [k, v] of this.byRoutine) byRoutine[k] = v;
    atomicWriteJson(filePath, { all: this.all, byRoutine });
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
