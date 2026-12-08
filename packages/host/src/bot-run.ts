import { newTurnClock } from "./turn-clock.js";
import type { BotAttachment, BotAttempt, BotTiming } from "./bot-threads.js";
import { botFilesDir } from "./bot-memory.js";
import { createLogger } from "./logger.js";
import { resolveBotChatPolicy } from "./bot-chat-prefs.js";
import { smartTriagePrompt } from "./smart-triage.js";
import {
  asksForDepth,
  noteFirstToken,
  noteModelFailure,
  selectBestBotModel,
} from "./bot-router.js";
import type { BotToolContext } from "./bot-peer-tools.js";
import { PoolHttpError, probePoolStatus, runPoolTurn } from "./pool-runtime.js";
import { askVeniceDirect } from "./venice-direct.js";
import { explicitLockPath } from "./workspace-lock.js";
import { modelCandidates } from "./bot-run-candidates.js";
import { filterLocalModels, isBotOverCap, recordBotSpend } from "./bot-multimodel.js";
import { recordCostEntry } from "./cost-ledger.js";
import { appendVerifiedCitations } from "./bot-citations.js";
import { resolveBotProfileTools, type BotProfile } from "./bot-profiles.js";
import {
  botPrompt,
  type BotTurnOpts,
  type BotTurnResult,
  type LiveBotReply,
} from "./bot-run-types.js";

export * from "./bot-run-types.js";
export { modelCandidates } from "./bot-run-candidates.js";

const botLog = createLogger();
const CHAT_TURN_CAP_MS = 240_000;
const CHAT_CAP_REASON = `The reply took longer than ${CHAT_TURN_CAP_MS / 1000} seconds, so Iris stopped it.`;
const NO_TOKEN_MS = 20_000;
const CHAT_HISTORY_MESSAGES = 500;
const CHAT_TOOL_STEPS = 8;

export const NO_REPO_REASON =
  "This repo bot has no repo yet. Choose its repo in Iris first. Iris does not pick one from the host's folder.";

/** Runs one bot turn: picks a model, tries candidates with failover, and falls back to Venice direct. */
export async function runBotTurn(opts: BotTurnOpts): Promise<BotTurnResult> {
  const { bot } = opts;
  if (bot.mode === "repo" && !explicitLockPath()) return { ok: false, error: NO_REPO_REASON };
  if (isBotOverCap(bot)) {
    return { ok: false, error: `${bot.name} reached its $${bot.monthlyCapUsd} monthly spend cap.` };
  }
  const turnStart = Date.now();
  const clock = newTurnClock();
  const askPhone: (summary: string, detail?: string) => Promise<boolean> = opts.approve
    ? (summary, detail) =>
        opts.approve!({ bot: bot.name, askedBy: opts.askedBy, summary, detail: detail ?? summary })
    : async () => false;
  const documents: BotAttachment[] = [];
  const promptText = botPrompt(bot, opts.text, opts.askedBy);
  // Match Chat: ui-prefs approval + disabled tiers + small-model smart triage win when auto-routed.
  const { approval, tier: baseTier, disabledTiers } = resolveBotChatPolicy(bot);
  const triage = !bot.model ? await smartTriagePrompt({ text: opts.text }).catch(() => null) : null;
  const tier =
    triage?.usedLlm && triage.tier && !disabledTiers.includes(triage.tier) ? triage.tier : baseTier;
  const picked = await selectBestBotModel({
    prompt: opts.text,
    pinnedModel: bot.model,
    tier,
    disabledTiers,
    botId: bot.id,
  });
  const rawAvail = (await probePoolStatus()).models;
  const avail = bot.localOnly ? filterLocalModels(rawAvail) : rawAvail;
  if (bot.localOnly && !avail.length) {
    return {
      ok: false,
      error: `${bot.name} is set to local-only, but no Ollama/LM Studio models are active.`,
    };
  }
  let modelCalls = 0;
  let firstTokenMs: number | undefined;
  const attempts: BotAttempt[] = [];
  let live: LiveBotReply = { phase: "waiting", since: turnStart, text: "", model: "" };
  const report = (next: LiveBotReply) => {
    live = next;
    opts.onLive?.(next);
  };
  let out: Awaited<ReturnType<typeof runPoolTurn>> | null = null;
  let lastErr = "";
  const candidates = modelCandidates(
    bot,
    picked,
    avail,
    tier,
    asksForDepth(opts.text) || tier === "max" || tier === "performance",
    disabledTiers,
  );
  const askPeer: BotToolContext["ask"] = async (target, message, chain) => {
    const result = await runBotTurn({
      ...opts,
      bot: target,
      text: message,
      askedBy: bot.name,
      chain,
    });
    const answer = result.ok
      ? { text: result.reply.text, ok: true, attachments: result.reply.documents }
      : { text: result.error, ok: false, attachments: [] };
    opts.onPeer({ ...answer, from: target.name, question: message });
    return answer;
  };
  const botTools: BotToolContext = {
    ownerId: bot.id,
    listBots: opts.listBots,
    chain: opts.chain,
    budget: opts.budget,
    documents,
    ask: askPeer,
  };
  const capMs = bot.mode === "chat" ? CHAT_TURN_CAP_MS : undefined;
  for (const [index, cand] of candidates.entries()) {
    const capLeft = capMs === undefined ? undefined : capMs - clock.activeMs();
    if (capLeft !== undefined && capLeft <= 0) break;
    const attemptStart = Date.now();
    const model = cand.replace(/^pool:/, "");
    let attemptFirst: number | undefined;
    try {
      const prof = resolveBotProfileTools((bot as { profile?: BotProfile }).profile, bot.webSearch);
      out = await runPoolTurn(promptText, cand, {
        turbo: approval === "turbo" && !opts.askedBy && bot.mode === "repo",
        approval,
        onApproval: askPhone,
        chatOnly: Boolean(opts.askedBy) || (bot.mode === "chat" && prof.chatOnly),
        cwd: bot.mode === "chat" ? botFilesDir(bot.id) : undefined,
        webTools: bot.webSearch !== false,
        chatKey: opts.askedBy ? undefined : `bot:${bot.id}`,
        botMemoryId: bot.mode === "chat" ? bot.id : undefined,
        holdForApproval: opts.holdForApproval,
        botTools,
        images: opts.images,
        onModelCall: () => {
          modelCalls += 1;
          report({ phase: "waiting", since: Date.now(), text: "", model });
        },
        onEvent: (event) => {
          if (event.kind !== "thought") return;
          if (event.part === "thinking") {
            if (live.phase === "waiting") report({ ...live, phase: "thinking", since: Date.now() });
            return;
          }
          const text = typeof event.text === "string" ? event.text : "";
          if (!text) return;
          const base: LiveBotReply =
            live.phase === "writing" ? live : { ...live, phase: "writing", since: Date.now() };
          report({ ...base, text: base.text + text });
        },
        onFirstToken: () => {
          if (attemptFirst === undefined) attemptFirst = Date.now() - attemptStart;
          if (firstTokenMs === undefined) firstTokenMs = Date.now() - turnStart;
        },
        historyLimit: bot.mode === "chat" ? CHAT_HISTORY_MESSAGES : undefined,
        maxToolSteps: bot.mode === "chat" ? CHAT_TOOL_STEPS : undefined,
        turnLimit: capMs === undefined ? undefined : { clock, limitMs: capMs },
        noTokenMs: index < candidates.length - 1 ? NO_TOKEN_MS : undefined,
      });
      attempts.push({ model, ok: true, ms: Date.now() - attemptStart });
      if (attemptFirst !== undefined) noteFirstToken(model, attemptFirst);
      break;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
      const refusal = err instanceof PoolHttpError ? err : null;
      attempts.push({
        model,
        ok: false,
        httpStatus: refusal?.status,
        detail: refusal ? refusal.detail : lastErr.slice(0, 600),
        ms: Date.now() - attemptStart,
      });
      if (!bot.model) noteModelFailure(bot.id, model, refusal?.status);
      if (refusal)
        botLog.warn("bot model refused the call", {
          model,
          httpStatus: refusal.status,
          body: refusal.detail,
        });
    }
  }
  const timingNow = (answered: string | undefined, toolSteps: number): BotTiming => ({
    ...(firstTokenMs !== undefined ? { firstTokenMs } : {}),
    totalMs: Date.now() - turnStart,
    modelCalls,
    toolSteps,
    picked: picked.modelId.replace(/^pool:/, ""),
    ...(answered ? { answered } : {}),
    attempts,
  });
  if (
    capMs !== undefined &&
    clock.activeMs() >= capMs &&
    (!out || out.stopReason === "cancelled")
  ) {
    return { ok: false, error: CHAT_CAP_REASON, timing: timingNow(undefined, 0) };
  }
  if (out) {
    const citedText = appendVerifiedCitations(out.text, out.steps);
    recordBotSpend(bot.id, out.usage.costUsd);
    recordCostEntry({
      ts: Date.now(),
      kind: "bot",
      targetId: bot.id,
      targetLabel: bot.name || bot.id,
      model: out.model,
      inputTokens: out.usage.inputTokens,
      outputTokens: out.usage.outputTokens,
      costUsd: out.usage.costUsd,
      turns: 1,
    });
    return {
      ok: true,
      reply: {
        text: citedText,
        model: out.model,
        why: picked.reason,
        usage: out.usage,
        stopReason: out.stopReason,
        heldFor: out.heldFor,
        fromVenice: false,
        documents,
        timing: timingNow(out.model, out.steps.length),
      },
    };
  }
  const direct = await askVeniceDirect({
    prompt: promptText,
    ...(capMs === undefined ? {} : { timeoutMs: capMs - clock.activeMs() }),
  });
  if (direct.ok) {
    return {
      ok: true,
      reply: {
        text: direct.text,
        model: direct.model,
        why: `Pool failed (${lastErr || "none"}), Venice answered directly.`,
        usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
        stopReason: "stop",
        fromVenice: true,
        documents,
        timing: timingNow(direct.model, 0),
      },
    };
  }
  return {
    ok: false,
    error: `${lastErr || "all candidate models failed"}. Venice could not answer either: ${direct.error}`,
    timing: timingNow(undefined, 0),
  };
}
