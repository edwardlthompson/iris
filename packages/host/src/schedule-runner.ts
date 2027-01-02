import { newBotCallBudget } from "./bot-peers.js";
import { NO_REPO_REASON, recordPeerAnswer, runBotTurn } from "./bot-run.js";
import { buildDeltaPrompt, shouldNotifySchedule } from "./bot-delta.js";
import { runScheduledRepoWorktree } from "./bot-worktree.js";
import { selectBestBotModel } from "./bot-router.js";
import {
  appendBotThread,
  readBotThread,
  type BotAttachment,
  type BotTiming,
} from "./bot-threads.js";
import {
  botApproval,
  botReplyTier,
  cronMatchesDate,
  listBots,
  listSchedules,
  recordScheduleRun,
  type IrisSchedule,
} from "./bots-schedules.js";
import { chooseScheduledCloudRun, releaseScheduledCloudPath } from "./cloud-schedule.js";
import { createScheduleKeepAwake, type KeepAwake } from "./keep-awake.js";
import { runWithRetryPolicy } from "./p2-schedule-ops.js";
import { runPoolTurn } from "./pool-runtime.js";
import { recordRunHistory } from "./schedule-nl.js";
import { scheduledStopMessage } from "./schedule-stop.js";
import { scheduleTimeoutSec } from "./schedule-timeout.js";
import { recordDeadLetter } from "./triggers/webhook-server.js";
import { explicitLockPath } from "./workspace-lock.js";

export type ScheduleRunnerCallbacks = {
  onResult?: (sched: IrisSchedule, text: string, ok: boolean) => void;
};

/** How far back a missed time is still caught up. */
const CATCH_UP_WINDOW_MS = 12 * 60 * 60_000;

/**
 * The newest time a schedule was due and the PC missed it: a minute in the last 12 hours, after the schedule was last
 * switched on, before this minute, with no run since. Null when nothing was missed. This minute is left to the tick.
 */
export function missedRunDue(sched: IrisSchedule, now: Date): Date | null {
  if (!sched.enabled || sched.enabledAt === undefined) return null;
  const thisMinute = Math.floor(now.getTime() / 60_000) * 60_000;
  const earliest = Math.max(now.getTime() - CATCH_UP_WINDOW_MS, sched.enabledAt);
  for (let t = thisMinute - 60_000; t >= earliest; t -= 60_000) {
    if (cronMatchesDate(sched.cron, new Date(t), sched.timezone)) {
      return sched.lastRunAt !== undefined && sched.lastRunAt >= t ? null : new Date(t);
    }
  }
  return null;
}

/** The thread note for a run that catches up a missed time: it names the time due and says why it ran late. */
function catchUpNote(caughtUpFrom: Date | undefined, why: string): string {
  if (!caughtUpFrom) return why;
  const pad = (n: number) => String(n).padStart(2, "0");
  const d = caughtUpFrom;
  const due = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return `Caught up: this run was due at ${due}, while the PC was asleep or the host was off. ${why}`;
}

type RunOutcome = {
  text: string;
  model: string;
  why: string;
  costUsd: number;
  heldFor?: string | undefined;
  /** Documents the run made. They stay in the thread with the run. */
  documents?: BotAttachment[] | undefined;
  /** The turn's feed lines. Kept with the thread entry. */
  activity?: import("./bot-run-types.js").BotActivityItem[] | undefined;
  /** How the bot reached the reply. Kept with the thread entry. */
  timing?: BotTiming | undefined;
};

/** Saves one finished run to the schedule and to the thread it belongs to. A held run says so and names the step. */
function recordOutcome(
  sched: IrisSchedule,
  threadId: string,
  out: RunOutcome,
  callbacks?: ScheduleRunnerCallbacks,
): { ok: boolean; text: string } {
  if (out.heldFor) {
    const text = `Held for approval: ${out.heldFor}. The run stopped at that step, and nothing after it ran.`;
    recordScheduleRun(sched.id, "ok", text, { heldStep: out.heldFor });
    recordRunHistory(threadId, text);
    appendBotThread(threadId, {
      role: "schedule",
      text,
      why: out.why,
      ok: true,
      attachments: out.documents?.length ? out.documents : undefined,
      timing: out.timing,
      activity: out.activity,
    });
    if (!sched.muted && shouldNotifySchedule(undefined, text, true, sched.notifyOn)) {
      callbacks?.onResult?.(sched, text, true);
    }
    return { ok: true, text };
  }
  const prevBot = [...readBotThread(threadId, 20)]
    .reverse()
    .find((e) => e.role === "schedule" || e.role === "bot")?.text;
  const overBudget =
    typeof sched.maxCostUsd === "number" && sched.maxCostUsd > 0 && out.costUsd > sched.maxCostUsd;
  const oneShotDone = Boolean(sched.oneShotAt);
  recordScheduleRun(sched.id, "ok", out.text, {
    heldStep: null,
    ...(overBudget || oneShotDone ? { disable: true } : {}),
  });
  recordRunHistory(threadId, out.text);
  appendBotThread(threadId, {
    role: "schedule",
    text: overBudget
      ? `${out.text}\n\n⚠️ Schedule paused: run cost ($${out.costUsd.toFixed(4)}) exceeded per-run cap ($${sched.maxCostUsd!.toFixed(2)}).`
      : out.text,
    model: out.model,
    why: out.why,
    costUsd: out.costUsd,
    ok: true,
    attachments: out.documents?.length ? out.documents : undefined,
    timing: out.timing,
  });
  if (!sched.muted && shouldNotifySchedule(prevBot, out.text, true, sched.notifyOn)) {
    callbacks?.onResult?.(sched, out.text, true);
  }
  return { ok: true, text: out.text };
}

/**
 * Run one Iris schedule immediately and persist its outcome. A schedule linked to a bot runs as that bot's turn, with
 * the bot's tools and approval level. Nobody is at the phone for a scheduled run, so a step that needs approval holds
 * the run there rather than asking.
 */
export async function executeSchedule(
  sched: IrisSchedule,
  callbacks?: ScheduleRunnerCallbacks,
  opts?: {
    caughtUpFrom?: Date | undefined;
    dryRun?: boolean | undefined;
    approveHeld?: boolean | undefined;
    /** A CI fix turn: a push asks at every level, and a scheduled run holds it (FU-01, CI-1). */
    pushGate?: boolean | undefined;
  },
): Promise<{ ok: boolean; text: string }> {
  const caughtUpFrom = opts?.caughtUpFrom;
  const bot = sched.botId ? listBots().find((b) => b.id === sched.botId) : undefined;
  const threadId = sched.botId || `sched_${sched.id}`;
  let failedTiming: BotTiming | undefined;
  const deltaPrompt = buildDeltaPrompt(threadId, sched.prompt);
  if (opts?.dryRun) {
    const picked = await selectBestBotModel({
      prompt: deltaPrompt,
      pinnedModel: sched.model || bot?.model,
      tier: botReplyTier(bot),
    });
    return {
      ok: true,
      text: `[Dry Run] "${sched.name}" would run on ${picked.modelId} (${picked.reason}). Prompt chars: ${deltaPrompt.length}. Timezone: ${sched.timezone || "local"}.`,
    };
  }
  try {
    // "Run on cloud" (BUILD_PLAN #27): the run takes the Cloud-mode path the choice makes, with its cap and lock. Off, no
    // cloud input is read. Off also releases the thread's lock from an earlier on run, so turning it on picks afresh.
    if (sched.runOnCloud !== true) releaseScheduledCloudPath(threadId);
    const cloud =
      sched.runOnCloud === true
        ? await chooseScheduledCloudRun({
            threadId,
            text: deltaPrompt,
            manualId: sched.model || bot?.model,
            localOnly: bot?.localOnly === true,
          })
        : undefined;
    if (cloud && !cloud.ok) throw new Error(cloud.note);
    const cloudPath =
      cloud && cloud.ok
        ? { id: cloud.model.id, reason: `Cloud mode · ${cloud.reason} · scheduled run` }
        : undefined;
    if (bot) {
      const result = await runWithRetryPolicy(
        sched.model || bot.model || "auto",
        async (_model, signal) =>
          runBotTurn({
            bot: { ...bot, model: sched.model || bot.model },
            text: deltaPrompt,
            chain: [bot.id],
            budget: newBotCallBudget(),
            listBots,
            onPeer: (p) => recordPeerAnswer(bot.id, p),
            holdForApproval: !opts?.approveHeld,
            pushGate: opts?.pushGate,
            scheduled: true,
            cloudPath,
            signal,
          }),
        {
          maxRetries: sched.maxRetries ?? 1,
          timeoutMs: scheduleTimeoutSec(sched, bot) * 1_000,
        },
      );
      if (!result.ok) {
        failedTiming = result.timing;
        throw new Error(result.error);
      }
      // A turn that stopped at its step limit, a guard or a compaction limit still returns text. Record it as a failure.
      const stopped = scheduledStopMessage(result.reply);
      if (stopped) {
        failedTiming = result.reply.timing;
        throw new Error(stopped);
      }
      return recordOutcome(
        sched,
        threadId,
        {
          text: result.reply.text,
          model: result.reply.model,
          why: catchUpNote(caughtUpFrom, result.reply.why),
          costUsd: result.reply.usage.costUsd,
          heldFor: result.reply.heldFor,
          documents: result.reply.documents,
          timing: result.reply.timing,
        },
        callbacks,
      );
    }
    // A schedule with no bot is a plain prompt. A repo one still needs the owner's chosen repo.
    const repoPath = explicitLockPath();
    if (sched.mode === "repo" && !repoPath) throw new Error(NO_REPO_REASON);
    const approval = botApproval(undefined);
    const picked = cloudPath
      ? { modelId: cloudPath.id, reason: cloudPath.reason }
      : await selectBestBotModel({
          prompt: deltaPrompt,
          pinnedModel: sched.model,
          tier: botReplyTier(undefined),
        });
    if (sched.mode === "repo" && repoPath) {
      const wt = await runScheduledRepoWorktree({
        prompt: deltaPrompt,
        modelId: picked.modelId,
        repoPath,
        approval,
        chatKey: `sched:${sched.id}`,
        pushGate: opts?.pushGate,
      });
      return recordOutcome(
        sched,
        threadId,
        {
          text: wt.text,
          model: wt.model,
          why: catchUpNote(caughtUpFrom, picked.reason),
          costUsd: wt.costUsd,
        },
        callbacks,
      );
    }
    const out = await runPoolTurn(deltaPrompt, picked.modelId, {
      turbo: approval === "turbo" && sched.mode === "repo",
      approval,
      onApproval: async () => false,
      holdForApproval: true,
      pushGate: opts?.pushGate,
      chatOnly: sched.mode === "chat",
      chatKey: `sched:${sched.id}`,
    });
    return recordOutcome(
      sched,
      threadId,
      {
        text: out.text,
        model: out.model,
        why: catchUpNote(caughtUpFrom, picked.reason),
        costUsd: out.usage.costUsd,
        heldFor: out.heldFor,
      },
      callbacks,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const { paused, streak } = recordScheduleRun(sched.id, "error", msg);
    recordRunHistory(threadId, `ERROR: ${msg}`);
    recordDeadLetter({
      kind: "schedule",
      targetId: sched.id,
      name: sched.name,
      reason: msg.slice(0, 400),
      payload: sched.prompt,
    });
    const note = paused
      ? `${msg}\n\n⏸ Schedule auto-paused after ${streak} consecutive failures.`
      : msg;
    appendBotThread(threadId, { role: "schedule", text: note, ok: false, timing: failedTiming });
    if (!sched.muted) callbacks?.onResult?.(sched, note, false);
    return { ok: false, text: note };
  }
}

/** Resume a schedule that previously held for approval (C-026). */
export async function resumeHeldSchedule(
  id: string,
  callbacks?: ScheduleRunnerCallbacks,
): Promise<{ ok: boolean; text: string }> {
  const sched = listSchedules().find((s) => s.id === id);
  if (!sched) return { ok: false, text: "Schedule not found." };
  return executeSchedule(sched, callbacks, { approveHeld: true });
}

/** Start the 60-second background scheduler inside the Iris host daemon. Returns a stop function. */
export function startScheduleLoop(
  callbacks?: ScheduleRunnerCallbacks,
  opts?: { startKeepAwake?: () => KeepAwake },
): () => void {
  const firedMinute = new Map<string, number>();
  // A time missed while the PC slept or the host was off runs once now, and its thread says it was caught up.
  for (const sched of listSchedules()) {
    const due = missedRunDue(sched, new Date());
    if (due) void executeSchedule(sched, callbacks, { caughtUpFrom: due });
  }
  // The PC stays awake while any schedule is on. The helper stops when the last one is off.
  const power = createScheduleKeepAwake({
    anyEnabled: () => listSchedules().some((s) => s.enabled),
    start: opts?.startKeepAwake,
  });
  power.sync();
  const tick = () => {
    power.sync();
    const now = new Date();
    const minuteStamp = Math.floor(now.getTime() / 60_000);
    for (const sched of listSchedules()) {
      if (!sched.enabled) continue;
      if (sched.snoozedUntil && sched.snoozedUntil > now.getTime()) continue;
      if (firedMinute.get(sched.id) === minuteStamp) continue;
      if (sched.oneShotAt) {
        const dueAt = Date.parse(sched.oneShotAt);
        if (!Number.isFinite(dueAt) || now.getTime() < dueAt) continue;
        firedMinute.set(sched.id, minuteStamp);
        void executeSchedule(sched, callbacks);
        continue;
      }
      if (!cronMatchesDate(sched.cron, now, sched.timezone)) continue;
      firedMinute.set(sched.id, minuteStamp);
      void executeSchedule(sched, callbacks);
    }
  };
  const timer = setInterval(tick, 30_000);
  timer.unref();
  return () => {
    clearInterval(timer);
    power.stop();
  };
}
