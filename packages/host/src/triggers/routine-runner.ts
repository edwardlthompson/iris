import type { GitWatch } from "./git-events-poll.js";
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
  type TrackerSource,
} from "./routines.js";

export type RunnerDeps = {
  judge: TickDeps["judge"];
  runMain: TickDeps["runMain"];
  fetchText: TickDeps["fetchText"];
  /** One GitHub poll. It is used only while a GitHub routine is enabled. */
  pollGithub?: TickDeps["pollGithub"];
  /** One git poll of the repos that enabled git routines watch. It is used only while such a routine is enabled. */
  pollGit?: ((watches: GitWatch[]) => Promise<void>) | undefined;
  /** One poll of each tracker source (Jira, Linear, Slack) that an enabled tracker routine uses (GAP-05). */
  pollTrackers?: ((sources: TrackerSource[]) => Promise<void>) | undefined;
  /** One pass over the post-deploy watches (GAP-07). It probes only watches that are due, and never reverts. */
  pollDeploys?: (() => Promise<void>) | undefined;
  /** One pass over the scheduled dependency scans (FU-04). It runs only the scans that are due, and posts nothing. */
  pollSecurityScans?: (() => Promise<void>) | undefined;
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

  /** One pass over the enabled routines. Git events are read first, so the pass can act on them. */
  tick(): Promise<void> {
    return this.serial(async () => {
      const before = listRoutines();
      await this.pollGitIfWatched(before);
      await this.pollTrackersIfWatched(before);
      try {
        await this.deps.pollDeploys?.();
      } catch {
        /* a failed probe pass is retried on the next pass */
      }
      try {
        await this.deps.pollSecurityScans?.();
      } catch {
        /* a failed scan pass is retried on the next pass */
      }
      const after = await tickRoutines(before, this.now(), this.tickDeps(before), this.tickState);
      this.report(before, after);
      saveTickResults(after);
    });
  }

  /** Polls only the tracker sources that enabled tracker routines use. A failed poll must not stop the pass. */
  private async pollTrackersIfWatched(routines: Routine[]): Promise<void> {
    const poll = this.deps.pollTrackers;
    if (!poll) return;
    const sources = new Set<TrackerSource>();
    for (const routine of routines) {
      const trigger = routine.trigger;
      if (routine.enabled && trigger.kind === "tracker") sources.add(trigger.source);
    }
    if (sources.size === 0) return;
    try {
      await poll([...sources]);
    } catch {
      /* a failed tracker poll is retried on the next pass */
    }
  }

  /** Polls the repos that enabled git routines name. A failed poll must not stop the pass. */
  private async pollGitIfWatched(routines: Routine[]): Promise<void> {
    const poll = this.deps.pollGit;
    if (!poll) return;
    const watches: GitWatch[] = [];
    for (const routine of routines) {
      const trigger = routine.trigger;
      if (routine.enabled && trigger.kind === "git" && trigger.repo) {
        watches.push({ repo: trigger.repo, branch: trigger.branch });
      }
    }
    if (!watches.length) return;
    try {
      await poll(watches);
    } catch {
      /* the next pass tries again */
    }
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
