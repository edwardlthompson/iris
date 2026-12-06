import { RunLimiter } from "./limits.js";
import {
  listRoutines,
  newTickState,
  runRoutineNow,
  saveTickResults,
  tickRoutines,
  type Routine,
  type RunRecord,
  type TickDeps,
  type TickState,
} from "./routines.js";

export type RunnerDeps = {
  judge: TickDeps["judge"];
  runMain: TickDeps["runMain"];
  fetchText: TickDeps["fetchText"];
  /** One GitHub poll. It is used only while a GitHub routine is enabled. */
  pollGithub?: TickDeps["pollGithub"];
  /** Called once for each run that started (ran or error), after its record is saved. Best effort. */
  onRun?: ((routine: Routine, record: RunRecord) => void) | undefined;
};

/**
 * Runs the host's routines: a pass over the enabled routines, and Run now. Passes and Run now calls run one at a time,
 * so two runs never overlap and each one reads the store as it is when it starts.
 */
export class RoutineRunner {
  private readonly deps: RunnerDeps;
  private readonly now: () => number;
  private readonly limiter = new RunLimiter();
  private readonly tickState: TickState = newTickState();
  private queue: Promise<void> = Promise.resolve();

  constructor(deps: RunnerDeps, now: () => number = Date.now) {
    this.deps = deps;
    this.now = now;
  }

  /** One pass over the enabled routines. */
  tick(): Promise<void> {
    return this.serial(async () => {
      const before = listRoutines();
      const after = await tickRoutines(before, this.now(), this.tickDeps(before), this.tickState);
      this.report(before, after);
      saveTickResults(after);
    });
  }

  /** Runs one routine now. Resolves to the routine as it is saved, or to undefined when it does not exist. */
  runNow(id: string): Promise<Routine | undefined> {
    return this.serial(async () => {
      const found = listRoutines().find((r) => r.id === id);
      if (!found) return undefined;
      const after = await runRoutineNow(found, this.now(), this.tickDeps([found]));
      this.report([found], [after]);
      saveTickResults([after]);
      return after;
    });
  }

  private tickDeps(routines: Routine[]): TickDeps {
    const githubOn = routines.some((r) => r.enabled && r.trigger.kind === "github");
    return {
      judge: this.deps.judge,
      runMain: this.deps.runMain,
      fetchText: this.deps.fetchText,
      pollGithub: githubOn ? this.deps.pollGithub : undefined,
      limiter: this.limiter,
    };
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const run = this.queue.then(work, work);
    this.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  /** Reports the runs that started in a pass. A run is new when its record was not there before the pass. */
  private report(before: Routine[], after: Routine[]): void {
    const onRun = this.deps.onRun;
    if (!onRun) return;
    for (const routine of after) {
      const seen = new Set<RunRecord>(before.find((r) => r.id === routine.id)?.runs ?? []);
      for (const record of routine.runs) {
        if (seen.has(record)) continue;
        if (record.outcome !== "ran" && record.outcome !== "error") continue;
        try {
          onRun(routine, record);
        } catch {
          /* a notification that fails must not stop the other runs */
        }
      }
    }
  }
}
