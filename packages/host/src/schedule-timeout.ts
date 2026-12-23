import { botReadsEveryRepo } from "./bot-run-types.js";
import type { IrisBot } from "./bots-schedules.js";

/** The time budget of a scheduled bot run when the schedule sets none: four minutes, as before. */
export const DEFAULT_SCHEDULE_TIMEOUT_SEC = 240;

/** A sweep over every local repo cannot finish in four minutes, so it gets one hour by default. */
export const SWEEP_SCHEDULE_TIMEOUT_SEC = 3600;

/**
 * A schedule's time budget in seconds: the owner's timeoutSec when set, else one hour for a bot that
 * reads every repo, else four minutes. Pure.
 */
export function scheduleTimeoutSec(
  sched: { timeoutSec?: number | undefined },
  bot: Pick<IrisBot, "mode" | "repoName" | "repoScope"> | undefined,
): number {
  const set = sched.timeoutSec;
  if (typeof set === "number" && Number.isFinite(set) && set > 0) return set;
  return bot && botReadsEveryRepo(bot) ? SWEEP_SCHEDULE_TIMEOUT_SEC : DEFAULT_SCHEDULE_TIMEOUT_SEC;
}
