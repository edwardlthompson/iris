import {
  cronMatchesDate,
  listBots,
  listSchedules,
  recordScheduleRun,
  type IrisSchedule,
} from "./bots-schedules.js";
import { selectBestBotModel } from "./bot-router.js";
import { appendBotThread } from "./bot-threads.js";
import { runPoolTurn } from "./pool-runtime.js";

export type ScheduleRunnerCallbacks = {
  onResult?: (sched: IrisSchedule, text: string, ok: boolean) => void;
};

/** Run one Iris schedule immediately (chat-only bot or repo agent) and persist its outcome. */
export async function executeSchedule(
  sched: IrisSchedule,
  callbacks?: ScheduleRunnerCallbacks,
): Promise<{ ok: boolean; text: string }> {
  const bot = sched.botId ? listBots().find((b) => b.id === sched.botId) : undefined;
  const mode = bot?.mode ?? sched.mode;
  const fullPrompt = bot?.systemPrompt
    ? `Persona (${bot.name}): ${bot.systemPrompt}\n\nTask: ${sched.prompt}`
    : sched.prompt;
  const picked = await selectBestBotModel({
    prompt: fullPrompt,
    pinnedModel: sched.model || bot?.model,
  });
  const threadId = sched.botId || `sched_${sched.id}`;
  try {
    const out = await runPoolTurn(fullPrompt, picked.modelId, {
      turbo: mode === "repo",
      chatOnly: mode === "chat",
      chatKey: `sched:${sched.id}`,
    });
    recordScheduleRun(sched.id, "ok", out.text);
    appendBotThread(threadId, {
      role: "schedule",
      text: out.text,
      model: out.model,
      why: picked.reason,
      costUsd: out.usage.costUsd,
      ok: true,
    });
    if (sched.notifyOn === "always") callbacks?.onResult?.(sched, out.text, true);
    return { ok: true, text: out.text };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordScheduleRun(sched.id, "error", msg);
    appendBotThread(threadId, { role: "schedule", text: msg, ok: false });
    callbacks?.onResult?.(sched, msg, false);
    return { ok: false, text: msg };
  }
}

/** Start the 60-second background scheduler inside the Iris host daemon. Returns a stop function. */
export function startScheduleLoop(callbacks?: ScheduleRunnerCallbacks): () => void {
  const firedMinute = new Map<string, number>();
  const tick = () => {
    const now = new Date();
    const minuteStamp = Math.floor(now.getTime() / 60_000);
    for (const sched of listSchedules()) {
      if (!sched.enabled) continue;
      if (firedMinute.get(sched.id) === minuteStamp) continue;
      if (!cronMatchesDate(sched.cron, now)) continue;
      firedMinute.set(sched.id, minuteStamp);
      void executeSchedule(sched, callbacks);
    }
  };
  const timer = setInterval(tick, 30_000);
  timer.unref();
  return () => clearInterval(timer);
}
