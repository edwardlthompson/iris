import { homedir } from "node:os";
import { newTurnClock } from "./turn-clock.js";
import type { BotAttachment, BotAttempt, BotTiming } from "./bot-threads.js";
import { botFilesDir } from "./bot-memory.js";
import { saveBotReplyFiles } from "./bot-file-saves.js";
import { createLogger } from "./logger.js";
import { resolveBotChatPolicy } from "./bot-chat-prefs.js";
import { botApproval } from "./bots-schedules.js";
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
import { askCliLegs, askOllamaDirect } from "./bot-fallback-legs.js";
import { explicitLockPath } from "./workspace-lock.js";
import { listLocalReadableRepos, resolveCatalogRepo } from "./cross-repo.js";
import { runWithRepoAccess } from "./repo-access.js";
import { modelCandidates } from "./bot-run-candidates.js";
import {
  isProviderExhausted,
  isProviderHeld,
  noteProviderExhausted,
  providerOf,
} from "./bot-provider-holds.js";
import { filterLocalModels, isBotOverCap, recordBotSpend } from "./bot-multimodel.js";
import { tryBotCliFallback } from "./bot-cli-fallback.js";
import { recordCostEntry } from "./cost-ledger.js";
import { appendVerifiedCitations } from "./bot-citations.js";
import { resolveBotProfileTools } from "./bot-profiles.js";
import {
  appendThinking,
  botNeedsLockedRepo,
  botPrompt,
  botReadsAllRepos,
  botRunsFree,
  repoRootFor,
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

/**
 * Runs one bot turn and saves any file the reply asks for into the bot's Local Files. The save happens here, so every
 * route that answers (the pool, Venice, the subscription legs and Ollama) gets it the same way.
 */
export async function runBotTurn(opts: BotTurnOpts): Promise<BotTurnResult> {
  // A free bot reaches only the repos ticked in its settings (all of them when none were saved). A codebot is not filtered
  // here: it is already locked to its one repo.
  const repoList = botRunsFree(opts.bot, Boolean(opts.scheduled)) ? opts.bot.repoAccess : undefined;
  const result = await runWithRepoAccess(repoList, () => runBotTurnOnce(opts));
  if (!result.ok) return result;
  const saved = saveBotReplyFiles({
    userText: opts.text,
    text: result.reply.text,
    dir: botFilesDir(opts.bot.id),
  });
  if (saved.text === result.reply.text) return result;
  return { ...result, reply: { ...result.reply, text: saved.text } };
}

/** Runs one bot turn: picks a model, tries candidates with failover, and falls back to Venice direct. */
async function runBotTurnOnce(opts: BotTurnOpts): Promise<BotTurnResult> {
  const { bot } = opts;
  const scheduled = Boolean(opts.scheduled);
  const peer = Boolean(opts.askedBy);
  // A free bot (a chat bot, or a scheduled run) reaches every repo. A codebot is locked to one.
  const free = botRunsFree(bot, scheduled);
  if (botNeedsLockedRepo(bot, scheduled) && !explicitLockPath()) {
    return { ok: false, error: NO_REPO_REASON };
  }
  // A codebot pinned to a repo on the phone works in that repo, not the one chosen in Iris.
  const pinned = !free && bot.repoName ? await resolveCatalogRepo(bot.repoName) : null;
  if (pinned?.error) return { ok: false, error: `${bot.name}: ${pinned.error}` };
  const readsAllRepos = botReadsAllRepos(bot, scheduled);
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
  // A free bot gets the repo list in its prompt: a CLI leg has no list_repos tool to find them.
  const readRepos = readsAllRepos ? await listLocalReadableRepos().catch(() => []) : [];
  // A free bot runs at its own saved level, never Chat's: Chat's Turbo must not unlock a bot saved as Ask.
  // A bot that answers another bot only ever asks, so it never writes. A codebot keeps Chat's level as before.
  const { approval, tier: baseTier, disabledTiers } = resolveBotChatPolicy(bot);
  const botLevel = free ? (peer ? "ask" : botApproval(bot)) : approval;
  const promptText = botPrompt(
    bot,
    opts.text,
    opts.askedBy,
    readRepos,
    botLevel === "turbo",
    scheduled,
  );
  // The folder a CLI leg runs in. A free bot runs where every repo it reaches can be reached, or the home folder.
  const cliCwd = free
    ? (repoRootFor(readRepos.map((r) => r.path)) ?? homedir())
    : (pinned?.root ?? explicitLockPath() ?? process.cwd());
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
  let live: LiveBotReply = {
    phase: "waiting",
    since: turnStart,
    text: "",
    model: "",
    thinking: "",
  };
  const report = (next: LiveBotReply) => {
    live = next;
    opts.onLive?.(next);
  };
  let out: Awaited<ReturnType<typeof runPoolTurn>> | null = null;
  let lastErr = "";
  const rawCandidates = modelCandidates(
    bot,
    picked,
    avail,
    tier,
    asksForDepth(opts.text) || tier === "max" || tier === "performance",
    disabledTiers,
  );
  const isLocalCand = (c: string) => filterLocalModels([c]).length > 0;
  const cloudCands = rawCandidates.filter((c) => !isLocalCand(c));
  const localCands = rawCandidates.filter((c) => isLocalCand(c));
  const candidates = [...cloudCands, ...localCands];
  // Show the model before the first call goes out, so the phone can name it while routing and the first call start.
  report({
    phase: "waiting",
    since: turnStart,
    text: "",
    model: (candidates[0] ?? "").replace(/^pool:/, ""),
    thinking: "",
  });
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
  let cliTried = false;
  for (const [index, cand] of candidates.entries()) {
    const capLeft = capMs === undefined ? undefined : capMs - clock.activeMs();
    if (capLeft !== undefined && capLeft <= 0) break;
    // Before dropping to slow local models, try ready funded CLI legs (Antigravity, Cursor, Grok).
    if (isLocalCand(cand) && !cliTried && !bot.localOnly && !bot.model) {
      cliTried = true;
      const cliOut = await tryBotCliFallback({
        botId: bot.id,
        prompt: promptText,
        cwd: cliCwd,
        level: botLevel,
        tier,
        askPhone: (summary) => askPhone(summary, summary),
        onAttempt: (a) => attempts.push(a),
      });
      if (cliOut) {
        out = {
          text: cliOut.text,
          model: cliOut.model,
          stopReason: "end_turn",
          steps: [],
          usage: cliOut.usage,
        } as unknown as Awaited<ReturnType<typeof runPoolTurn>>;
        break;
      }
    }
    // A provider that ran out during this turn is skipped for the rest of it, not tried again.
    if (isProviderHeld(providerOf(cand))) continue;
    const attemptStart = Date.now();
    const model = cand.replace(/^pool:/, "");
    let attemptFirst: number | undefined;
    try {
      // A free bot has the full toolset, so its profile does not narrow it. A bot answering another bot stays chat-only.
      const prof = resolveBotProfileTools(free && !peer ? "full" : bot.profile, bot.webSearch);
      out = await runPoolTurn(promptText, cand, {
        // Turbo acts without asking, at the bot's own level. A bot answering another bot never runs in it.
        turbo: botLevel === "turbo" && !peer,
        // A free bot at Turbo may write its inbox and BUILD_PLAN in every repo it reaches. Nobody is at the phone for that.
        allowExternalWrites: free && botLevel === "turbo" && !peer,
        approval: botLevel,
        onApproval: askPhone,
        chatOnly: peer || (bot.mode === "chat" && prof.chatOnly),
        cwd: bot.mode === "chat" ? botFilesDir(bot.id) : undefined,
        skipRepoContext: bot.mode === "chat",
        repoRoot: pinned?.root,
        webTools: bot.webSearch !== false,
        chatKey: opts.askedBy ? undefined : `bot:${bot.id}`,
        botMemoryId: bot.mode === "chat" ? bot.id : undefined,
        holdForApproval: opts.holdForApproval,
        botTools,
        images: opts.images,
        onModelCall: () => {
          modelCalls += 1;
          report({ phase: "waiting", since: Date.now(), text: "", model, thinking: "" });
        },
        onEvent: (event) => {
          if (event.kind !== "thought") return;
          const text = typeof event.text === "string" ? event.text : "";
          if (!text) return;
          if (event.part === "thinking") {
            const base: LiveBotReply =
              live.phase === "waiting" ? { ...live, phase: "thinking", since: Date.now() } : live;
            report({ ...base, thinking: appendThinking(base.thinking, text) });
            return;
          }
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
      if (isProviderExhausted(lastErr)) {
        noteProviderExhausted(providerOf(cand));
        botLog.warn("bot provider is out of balance, holding it", { provider: providerOf(cand) });
      }
      if (!bot.model) noteModelFailure(bot.id, model, refusal?.status);
      if (refusal)
        botLog.warn("bot model refused the call", {
          model,
          httpStatus: refusal.status,
          body: refusal.detail,
        });
    }
  }
  if (!out && !cliTried && !bot.localOnly && !bot.model) {
    const cliOut = await tryBotCliFallback({
      botId: bot.id,
      prompt: promptText,
      cwd: cliCwd,
      level: botLevel,
      tier,
      askPhone: (summary) => askPhone(summary, summary),
      onAttempt: (a) => attempts.push(a),
    });
    if (cliOut) {
      out = {
        text: cliOut.text,
        model: cliOut.model,
        stopReason: "end_turn",
        steps: [],
        usage: cliOut.usage,
      } as unknown as Awaited<ReturnType<typeof runPoolTurn>>;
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
        thinking: live.thinking || undefined,
        documents,
        timing: timingNow(out.model, out.steps.length),
      },
    };
  }
  // A local-only bot never leaves the computer, so Venice and the subscriptions are not asked for it.
  const veniceSpent = isProviderHeld("venice");
  const direct = bot.localOnly
    ? { ok: false as const, error: "this bot is local-only" }
    : veniceSpent
      ? { ok: false as const, error: "Venice is out of balance, so it was not asked again" }
      : await askVeniceDirect({
          prompt: promptText,
          ...(capMs === undefined ? {} : { timeoutMs: capMs - clock.activeMs() }),
        });
  if (!direct.ok && !veniceSpent && isProviderExhausted(direct.error)) {
    noteProviderExhausted("venice");
  }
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
  // Codex (not a ladder row) and then the local Ollama model. Neither needs the pool or Venice, so a bot
  // (and a schedule, which must run) still gets a reply when both are out of balance.
  const failures = [`Venice could not answer either: ${direct.error}`];
  const fallbackReply = (text: string, model: string, why: string): BotTurnResult => ({
    ok: true,
    reply: {
      text,
      model,
      why,
      usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
      stopReason: "stop",
      fromVenice: false,
      documents,
      timing: timingNow(model, 0),
    },
  });
  const timeLeft = () => (capMs === undefined ? undefined : capMs - clock.activeMs());
  const legsLeft = timeLeft();
  if (!bot.localOnly && (legsLeft === undefined || legsLeft > 0)) {
    // The ladder legs were already tried above. Codex is not a ladder row, so it is the one subscription leg left.
    const legs = await askCliLegs({
      prompt: promptText,
      cwd: botFilesDir(bot.id),
      legs: ["codex"],
      ...(legsLeft === undefined ? {} : { timeoutMs: legsLeft }),
    });
    if (legs.ok) {
      return fallbackReply(
        legs.text,
        legs.model,
        `Pool failed (${lastErr || "none"}), ${legs.model} answered.`,
      );
    }
    failures.push(`Subscription legs: ${legs.error}`);
  }
  const localLeft = timeLeft();
  const local = await askOllamaDirect({
    prompt: promptText,
    ...(localLeft === undefined ? {} : { timeoutMs: Math.max(1, localLeft) }),
  });
  if (local.ok) {
    return fallbackReply(
      local.text,
      local.model,
      `Pool failed (${lastErr || "none"}), the local model answered.`,
    );
  }
  failures.push(`Ollama: ${local.error}`);
  return {
    ok: false,
    error: `${lastErr || "all candidate models failed"}. ${failures.join(". ")}`,
    timing: timingNow(undefined, 0),
  };
}
