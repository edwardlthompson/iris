import { listBots, type IrisSchedule } from "../bots-schedules.js";
import { GithubConnector } from "../github-connector.js";
import { executeSchedule } from "../schedule-runner.js";
import { routineHasPushGate } from "../push-gate.js";
import { pollGitRepos, productionGitDeps } from "./git-events-poll.js";
import { veniceJudge } from "./judge.js";
import type { MainResult } from "./judgment.js";
import { RoutineRunner, type RunnerDeps } from "./routine-runner.js";
import { type Routine, type RunRecord } from "./routines.js";
import { productionTrackerPoll } from "./tracker-events.js";
import {
  deployWatchFile,
  emitDeployProposal,
  probeDeploy,
  tickDeployWatches,
} from "./deploy-watch.js";
import {
  defaultScanRun,
  emitScanProposal,
  scanScheduleFile,
  tickSecurityScans,
} from "./security-scan-schedule.js";
import { fetchPageText } from "./watch-page.js";

/** A pass runs this often. Each trigger keeps its own interval, so a pass that finds nothing due costs nothing. */
const PASS_MS = 30_000;

/**
 * The main turn of a routine. It is the bot's own turn, with the bot's tools and approval level, through the path a
 * schedule takes. The trigger's context goes after the prompt, so the bot knows why it ran.
 */
export async function runRoutineTurn(routine: Routine, context: string): Promise<MainResult> {
  if (!listBots().some((b) => b.id === routine.botId)) {
    return { ok: false, text: "The bot for this routine no longer exists." };
  }
  const sched: IrisSchedule = {
    id: `routine_${routine.id}`,
    name: routine.name,
    cron: "",
    prompt: `${routine.prompt}\n\n(${context})`,
    botId: routine.botId,
    mode: "chat",
    notifyOn: "always",
    enabled: true,
  };
  // A CI follow-through loop's fix turn gates every push, at every level (FU-01, decision CI-1).
  const res = await executeSchedule(sched, undefined, {
    pushGate: routineHasPushGate(routine.trigger),
  });
  return { ok: res.ok, text: res.text };
}

let runner: RoutineRunner | undefined;
let onRunListener: ((routine: Routine, record: RunRecord) => void) | undefined;

/** The host's one routine runner, made on first use. Its judge is a cheap Venice model, and GitHub is read at Ask. */
export function routineRunner(): RoutineRunner {
  if (!runner) runner = makeRunner();
  return runner;
}

function makeRunner(): RoutineRunner {
  const github = new GithubConnector({ level: "ask" });
  const deps: RunnerDeps = {
    judge: veniceJudge(),
    runMain: runRoutineTurn,
    fetchText: fetchPageText,
    pollGithub: () => github.pollOnce(),
    pollGit: (watches) => pollGitRepos(watches, productionGitDeps()),
    pollTrackers: productionTrackerPoll(),
    pollDeploys: () =>
      tickDeployWatches(deployWatchFile(), Date.now(), {
        probe: (url) => probeDeploy(url),
        onProposal: emitDeployProposal,
      }),
    pollSecurityScans: () =>
      tickSecurityScans(scanScheduleFile(), Date.now(), {
        run: defaultScanRun,
        onProposal: emitScanProposal,
      }),
    onRun: (routine, record) => onRunListener?.(routine, record),
  };
  return new RoutineRunner(deps);
}

/**
 * Starts the routine passes. `onRun` is told about each run that started. Returns a function that stops the passes.
 * A pass that fails is tried again at the next interval.
 */
export function startRoutineLoop(onRun: (routine: Routine, record: RunRecord) => void): () => void {
  onRunListener = onRun;
  const timer = setInterval(() => {
    routineRunner()
      .tick()
      .catch(() => undefined);
  }, PASS_MS);
  timer.unref();
  return () => clearInterval(timer);
}
