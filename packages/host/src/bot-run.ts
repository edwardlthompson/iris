import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import { queryBotKb } from "./bot-kb.js";
import { gatherDeepResearchSources } from "./deep-research.js";
import { newTurnClock } from "./turn-clock.js";
import {
  formatRecentBotThread,
  type BotAttachment,
  type BotAttempt,
  type BotTiming,
} from "./bot-threads.js";
import { botFilesDir, recordBotTurnMemory } from "./bot-memory.js";
import { formatCrossBotFeedContext } from "./feed/feed-context.js";
import { drainMidTurnMessages, formatMidTurnSteerBlock } from "./openbot-steer.js";
import { classifyModelError, resolveTurnOrigin } from "./openbot-policy.js";
import { evaluateRoutineChecklist, recordBotFinding, routineParts } from "./openbot-routines.js";
import {
  SPOKEN_BRIEFING_NOTE,
  buildBriefingSpeechScript,
  deliverBriefingSpeechScript,
  extractTaggedSpeechBlock,
  isBriefingSpeechBotName,
} from "./triggers/routines.js";
import { saveBotReplyFiles } from "./bot-file-saves.js";
import { createLogger } from "./logger.js";
import { resolveBotChatPolicy } from "./bot-chat-prefs.js";
import { botApproval, saveBot } from "./bots-schedules.js";
import { autoPermitBotForTurn } from "./bot-self-permit.js";
import { runConnectorTool } from "./connectors/tools.js";
import { learnFromUserMessage } from "./user-profile.js";
import { smartTriagePrompt } from "./smart-triage.js";
import { classifyStage1 } from "@iris/router";
import { botRouteTier } from "./bot-route.js";
import { listChanges } from "./workspace-file.js";
import { repoSignalsFrom } from "./repo-signals.js";
import {
  asksForDepth,
  noteFirstToken,
  noteModelFailure,
  selectBestBotModel,
} from "./bot-router.js";
import type { BotToolContext } from "./bot-peer-tools.js";
import {
  PoolHttpError,
  probePoolStatus,
  recordPoolSessionEntries,
  runPoolTurn,
} from "./pool-runtime.js";
import { askVeniceDirect } from "./venice-direct.js";
import { askCliLegs, askLlamacppDirect, askOllamaDirect } from "./bot-fallback-legs.js";
import { discoverLocalModels } from "./ollama-native.js";
import { isLocalModelId } from "./local-model-ref.js";
import { explicitLockPath } from "./workspace-lock.js";
import { listLocalReadableRepos, resolveCatalogRepo } from "./cross-repo.js";
import { runWithEditOtherRepos, runWithRepoAccess } from "./repo-access.js";
import {
  modelCandidates,
  modelInEnabledTier,
  replyReason,
  VENICE_LAST_RESORT,
} from "./bot-run-candidates.js";
import {
  isProviderExhausted,
  isProviderHeld,
  noteProviderExhausted,
  providerOf,
} from "./bot-provider-holds.js";
import { filterLocalModels, isBotOverCap, recordBotSpend } from "./bot-multimodel.js";
import { botLadderInputs, botLegOfRung, tryBotCliFallback } from "./bot-cli-fallback.js";
import { ladderInventory } from "./model-ladder.js";
import { routePrompt, type PromptRoute } from "./route-prompt.js";
import { sentAsStep } from "./sent-as.js";
import { botSteps, botStepLabel, claudeAliasOf, type BotStep } from "./bot-steps.js";
import type { BotActivityItem } from "./bot-run-types.js";
import { recordCostEntry } from "./cost-ledger.js";
import { inferBotArchetype } from "./bot-router.js";
import { recordPromptFailure } from "./prompt-failure-log.js";
import { appendVerifiedCitations } from "./bot-citations.js";
import { resolveBotProfileTools } from "./bot-profiles.js";
import {
  appendThinking,
  botMayEditOtherRepos,
  botNeedsLockedRepo,
  botPrompt,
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
const CHAT_TOOL_STEPS = 16;

const OPENUI_BOT_NOTE =
  "[Interactive OpenUI Replies (on by default; opt out in bot settings)]\n" +
  "Always include a concise Markdown answer. When showing structured comparisons, charts, metrics, checklists, or interactive forms, ALSO append a fenced ```openui block starting with `root = Card(...)` using ONLY these positional signatures:\n" +
  "- Card(title?: string, children?: any[])\n" +
  '- Text(content: string, tone?: "body" | "muted" | "heading" | "warn")\n' +
  "- Table(columns: string[], rows: string[][])\n" +
  "- BarChart(title?: string, labels: string[], values: number[])\n" +
  "- TaskList(items: {label: string, done: boolean}[])\n" +
  '- Button(label: string, verb: "approve"|"deny"|"run_routine"|"save_ledger"|"raise_cap"|"open_thread"|"open_bot_settings", targetId?: string)\n' +
  '- Form(title: string, submitLabel: string, verb: string, fields: {name: string, label: string, type?: "text"|"number"|"date"|"checkbox"}[])\n' +
  "- CodeBlock(code: string, language?: string)\n" +
  "Always close every parenthesis `)` and bracket `]` in OpenUI blocks (e.g., `TaskList([{...}])`). " +
  'If a request is blocked by a bot setting or permission (e.g., deleting files, editing repos at Ask approval, web search off, local-only, or spend cap), briefly tell the user the exact path in plain English (e.g., `⚙ Bot Settings → 🛡️ Approval → Auto/Turbo` or `🧰 Mode → Repo Agent`) and include `Button("Open Bot Settings", "open_bot_settings", "__BOT_ID__")`.\n' +
  'Example:\n```openui\nroot = Card("Summary", [chart, notes])\nchart = BarChart("Monthly", ["Jan", "Feb"], [12, 19])\nnotes = Text("Up 58% MoM", "body")\n```';

const PM_BOT_NOTE =
  "[Project Manager Mode (orchestrator)]\n" +
  "You have the 6 delegation ledger tools (`ledger_list`, `ledger_audit`, `ledger_save`, `delegate_run`, `delegate_now`, `review_worker`). " +
  'Handle simple one-off tasks directly. Only create persistent ledger rows (`status: "proposed"` with disabled routines, max 5 workers) when the owner wants an ongoing/recurring employee; never try to mark a row active yourself.';
export const NO_REPO_REASON =
  "This repo bot has no repo yet. Choose its repo in Iris first. Iris does not pick one from the host's folder.";

/**
 * Runs one bot turn and saves any file the reply asks for into the bot's Local Files. The save happens here, so every
 * route that answers (the pool, Venice, the subscription legs and Ollama) gets it the same way.
 */
export async function runBotTurn(opts: BotTurnOpts): Promise<BotTurnResult> {
  const effectiveBot = opts.askedBy
    ? opts.bot
    : autoPermitBotForTurn(opts.bot, opts.text, (updated) => {
        try {
          saveBot(updated);
        } catch (err) {
          // The owner's auto-permit change is not on disk, so the failure is logged rather than dropped.
          console.error(
            `[iris] could not save the bot's auto-permit change: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      });
  const effectiveOpts: BotTurnOpts = { ...opts, bot: effectiveBot };
  // A free bot reaches only the repos ticked in its settings (all of them when none were saved). A codebot is not filtered
  // here: it is already locked to its one repo.
  const repoList = botRunsFree(effectiveBot, Boolean(opts.scheduled))
    ? effectiveBot.repoAccess
    : undefined;
  // A Repo Agent edits another local repo only when its "Edit other repos" setting is on. Every other turn keeps the lock.
  const editOther = botMayEditOtherRepos(effectiveBot);
  const activity: BotActivityItem[] = [];
  const raw = await runWithRepoAccess(repoList, () =>
    runWithEditOtherRepos(editOther, () => runBotTurnOnce(effectiveOpts, activity)),
  );
  if (!raw.ok) {
    if (!process.env.VITEST) {
      recordBotFinding({
        botId: effectiveBot.id,
        botName: effectiveBot.name || effectiveBot.id,
        origin: resolveTurnOrigin({ askedBy: opts.askedBy, scheduled: opts.scheduled }),
        severity: "error",
        summary: raw.error,
      });
      recordPromptFailure({
        source: opts.scheduled ? "schedule" : "bot",
        category: "bot_failed",
        leg: effectiveBot.localOnly ? "ollama" : "bot",
        model: effectiveBot.model || "",
        stopReason: "bot_failed",
        cwd: botFilesDir(effectiveBot.id),
        prompt: opts.text,
        error: raw.error,
        elapsedMs: raw.timing?.totalMs,
        notes: activity
          .filter((a) => a.kind === "note")
          .slice(-25)
          .map((a) => String((a as { text?: string }).text || "").slice(0, 220)),
      });
    }
    return raw;
  }
  // The feed ends with the same turn-complete line the coding chat shows.
  const reply = raw.reply;
  const result = {
    ok: true as const,
    reply: {
      ...reply,
      activity: [
        ...activity,
        {
          kind: "end" as const,
          stopReason: "submitted",
          at: Date.now(),
          elapsedMs: reply.timing.totalMs,
          usage: {
            inputTokens: reply.usage.inputTokens,
            outputTokens: reply.usage.outputTokens,
            totalTokens: reply.usage.inputTokens + reply.usage.outputTokens,
          },
        },
      ],
    },
  };
  const saved = saveBotReplyFiles({
    userText: opts.text,
    text: result.reply.text,
    dir: botFilesDir(opts.bot.id),
  });
  const finalResult =
    saved.text === result.reply.text
      ? result
      : { ...result, reply: { ...result.reply, text: saved.text } };
  if (opts.scheduled && !finalResult.reply.heldFor && isBriefingSpeechBotName(effectiveBot.name)) {
    const { cleanText, taggedSpeech } = extractTaggedSpeechBlock(finalResult.reply.text);
    const speechScript = buildBriefingSpeechScript(
      taggedSpeech ? `<<<SPEECH>>>${taggedSpeech}<<<END_SPEECH>>>` : cleanText,
    );
    deliverBriefingSpeechScript({
      botId: effectiveBot.id,
      title: `Iris · ${effectiveBot.name}`,
      speechScript,
      model: finalResult.reply.model,
    });
    if (cleanText && cleanText !== finalResult.reply.text) {
      return { ...finalResult, reply: { ...finalResult.reply, text: cleanText } };
    }
  }
  return finalResult;
}

/** Runs one bot turn: picks a model, tries candidates with failover, and falls back to Venice direct. */
async function runBotTurnOnce(
  opts: BotTurnOpts,
  activity: BotActivityItem[],
): Promise<BotTurnResult> {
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
  // Every bot gets the repo list in its prompt: a CLI leg has no list_repos tool to find them.
  const readRepos = await listLocalReadableRepos().catch(() => []);
  // A free bot runs at its own saved level, never Chat's: Chat's Turbo must not unlock a bot saved as Ask.
  // A bot that answers another bot only ever asks, so it never writes. A codebot keeps Chat's level as before.
  const { approval, named, disabledTiers } = resolveBotChatPolicy(bot);
  const botLevel = free
    ? peer
      ? "ask"
      : botApproval(bot)
    : !peer && bot.approval === "turbo"
      ? "turbo"
      : approval;
  // The folder a CLI leg runs in. A free bot runs where every repo it reaches can be reached, or the home folder.
  const cliCwd = free
    ? (repoRootFor(readRepos.map((r) => r.path)) ?? homedir())
    : (pinned?.root ?? explicitLockPath() ?? process.cwd());
  // A cloud run makes no call outside its path, so its triage is skipped (BUILD_PLAN #27).
  const triage =
    !bot.model && !opts.cloudPath
      ? await smartTriagePrompt({ text: opts.text }).catch(() => null)
      : null;
  // Stage 1 runs on every bot turn, pinned or not, as it does for chat. The same local classifier sets where the turn
  // starts, the LLM triage refines that, and a tier the owner named is the ceiling. A codebot also reads its repo.
  const repoChanges = free ? [] : await listChanges(cliCwd).catch(() => []);
  // The coding route picks the model: Stage 1 and the AA rung on the funded legs, the same as the coding chat.
  // A pinned bot keeps its model, and a local-only bot stays on local models.
  const ladder = bot.model || bot.localOnly || opts.cloudPath ? null : await botLadderInputs();
  const coding: PromptRoute | null = ladder
    ? routePrompt({
        text: triage?.usedLlm ? triage.rewrittenPrompt : opts.text,
        preset: named ?? "auto",
        quota: ladder.quota,
        ...(ladder.aaLadders ? { aaLadders: ladder.aaLadders } : {}),
        ...(ladder.sourceOrder?.length ? { sourceOrder: ladder.sourceOrder } : {}),
        repo: repoSignalsFrom(repoChanges),
        triage: triage?.usedLlm ? triage : undefined,
        asksForDepth: asksForDepth(opts.text),
        disabledTiers,
      })
    : null;
  const isPmBot =
    bot.isOrchestrator === true || inferBotArchetype(bot.systemPrompt || "") === "orchestrator";
  // Only locked coding repo bots receive coding prompt-shaping (`## Done when` / `## Checks`). Chat bots,
  // PM/orchestrator bots, and free multi-repo bots (`repoScope: "all"`) keep the user's own words.
  const shapeAsCoding = Boolean(coding) && bot.mode !== "chat" && !isPmBot && !free;
  const sentPrompt = shapeAsCoding && coding ? coding.sentText : opts.text;
  let promptText = botPrompt(bot, sentPrompt, opts.askedBy, readRepos, botLevel === "turbo");
  if (!opts.askedBy && !process.env.VITEST) {
    if (!opts.scheduled && !opts.temporary) {
      try {
        learnFromUserMessage(opts.text);
      } catch (err) {
        console.error(
          `[iris] could not save what the bot learned from this message: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
    // Avoid injecting duplicate profile/memory into `promptText` — pool-runtime already adds them
    // cleanly from `botMemoryId` and `formatUserProfilePrompt()`. Only append Knowledge Base hits here.
    const kbHits = queryBotKb(bot.id, opts.text, 4);
    const kbBlock = kbHits.length
      ? `[Knowledge Base (${bot.id})]\n${kbHits.map((h) => `- ${h.title} (${h.source}): ${h.text}`).join("\n")}`
      : "";
    if (kbBlock) {
      promptText = `${kbBlock}\n\n[Current Request]\n${promptText}`;
    }
  }
  if (isPmBot) {
    promptText = `${PM_BOT_NOTE}\n\n${promptText}`;
  }
  if (bot.openui !== false) {
    promptText = `${OPENUI_BOT_NOTE.replaceAll("__BOT_ID__", bot.id)}\n\n${promptText}`;
  }
  if (scheduled && isBriefingSpeechBotName(bot.name)) {
    promptText = `${promptText}\n\n${SPOKEN_BRIEFING_NOTE}`;
  }
  const steered = drainMidTurnMessages(bot.id);
  if (steered.length) {
    promptText = `${promptText}\n\n${formatMidTurnSteerBlock(steered)}`;
  }
  const checklistParts = scheduled ? routineParts(opts.text) : [];
  if (checklistParts.length >= 2) {
    promptText = `${promptText}\n\n[Routine Checklist (${checklistParts.length} parts): end every part explicitly as Done, Blocked (reason), or Skipped (reason).]`;
  }
  if (opts.files?.length) {
    const fileBlock = opts.files
      .slice(0, 6)
      .map((f) => `--- Attached file: ${f.name} ---\n${String(f.content || "").slice(0, 6000)}`)
      .join("\n\n");
    promptText = `${fileBlock}\n\n${promptText}`;
  }
  if (opts.deepResearch && !process.env.VITEST) {
    const dr = await gatherDeepResearchSources(opts.text, 5).catch(() => ({
      sources: [],
      contextBlock: "",
    }));
    if (dr.contextBlock) promptText = `${dr.contextBlock}\n\n${promptText}`;
  }
  if (opts.sourcesOnly) {
    promptText = `[STRICT SOURCES-ONLY MODE: Answer strictly using attached files, Knowledge Base excerpts, and verified sources above. If a claim is not supported by them, state that clearly.]\n\n${promptText}`;
  }
  const wantsThunderbirdSnapshot =
    /\b(mail_search|calendar_events)\b/i.test(`${bot.systemPrompt || ""}\n${opts.text}`) ||
    (bot.mode === "chat" && /\bthunderbird\b/i.test(`${bot.systemPrompt || ""}\n${opts.text}`)) ||
    /\bthunderbird\b/i.test(opts.text);
  if (wantsThunderbirdSnapshot && !process.env.VITEST) {
    const [tbCal, tbMail] = await Promise.all([
      runConnectorTool("calendar_events", { source: "thunderbird", days: 7 }).catch(() => ""),
      runConnectorTool("mail_search", { query: "", limit: 10 }).catch(() => ""),
    ]);
    promptText += `\n\n[Live Thunderbird Snapshot]\nCalendar (next 7 days):\n${tbCal || "(none)"}\n\nRecent Thunderbird Mail (newest first):\n${tbMail || "(none)"}`;
  }
  if (coding) {
    // The Stage 1 explanation, one line each, as the coding chat shows it.
    for (const line of coding.stageLines?.length ? coding.stageLines : [coding.note]) {
      activity.push({ kind: "note", text: line, at: turnStart });
    }
    if (shapeAsCoding && coding) {
      const sent = sentAsStep(coding, turnStart);
      if (sent) activity.push(sent);
    }
  }
  const route = botRouteTier({
    named,
    triageTier: triage?.usedLlm ? triage.tier : undefined,
    stage1: classifyStage1({
      prompt: opts.text,
      ...(repoChanges.length ? { repo: repoSignalsFrom(repoChanges) } : {}),
    }),
    disabled: disabledTiers,
  });
  // PM orchestrators coordinate multi-repo work and ledger tools, so avoid tiny `savings` models unless explicitly pinned.
  const tier =
    isPmBot && !named && route.tier === "savings" && !disabledTiers.includes("balanced")
      ? "balanced"
      : route.tier;
  botLog.info(`${bot.name}: ${route.reason}`);
  const picked = await selectBestBotModel({
    prompt: opts.text,
    pinnedModel: bot.model,
    tier,
    disabledTiers,
    botId: bot.id,
  });
  const [poolStatus, localModels] = await Promise.all([
    probePoolStatus().catch(() => ({ models: [] as string[] })),
    process.env.VITEST
      ? Promise.resolve([] as string[])
      : discoverLocalModels().catch(() => [] as string[]),
  ]);
  const rawAvail = [...new Set([...poolStatus.models, ...localModels])];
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
    asksForDepth(opts.text) || tier === "expensive",
    disabledTiers,
  );
  const isLocalCand = (c: string) => filterLocalModels([c]).length > 0;
  const cloudCands = rawCandidates.filter((c) => !isLocalCand(c));
  const localCands = rawCandidates.filter((c) => isLocalCand(c));
  // The last resort is tried only when its tier is on (see modelInEnabledTier).
  const lastResort = modelInEnabledTier(VENICE_LAST_RESORT, disabledTiers)
    ? VENICE_LAST_RESORT
    : undefined;
  const hasManualOrder = Boolean(ladder?.sourceOrder?.length);
  const holds = ladder?.quota.creditsOut ?? {};
  const extraCliModels =
    hasManualOrder && ladder
      ? ladderInventory(ladder.quota).filter((m) => {
          const leg = botLegOfRung(m.leg);
          return (
            leg !== null &&
            m.remainingPct > 0 &&
            holds[m.id] === undefined &&
            !disabledTiers.includes(m.level) &&
            !isProviderHeld(`cli:${leg}`)
          );
        })
      : undefined;
  // A scheduled run on cloud uses its one cloud path and no other model (BUILD_PLAN #27).
  const rawSteps = botSteps({
    cloudPath: opts.cloudPath?.id,
    rungs: coding?.rungs,
    rungIndex: coding?.rungIndex,
    pick: coding?.pick,
    localCands,
    otherCands: [...cloudCands],
    extraCliModels,
    venice: lastResort,
    sourceOrder: ladder?.sourceOrder,
  });
  // PM/orchestrator ledger tools and connector tools only live in the pool runtime, so in Auto mode
  // try pool models ahead of CLI legs for any bot that needs them. When the owner turned off Auto
  // and set a manual source order, honor that order (CLI legs receive the ledger/connector CLI bridges).
  const needsPoolTools =
    isPmBot ||
    /\b(calendar_events|mail_search|thunderbird|gmail_search|linear_|notion_|mcp_http_|bot_configure_self)\b/i.test(
      `${bot.systemPrompt || ""}\n${opts.text}`,
    );
  const steps =
    needsPoolTools && !hasManualOrder
      ? [
          ...rawSteps.filter(
            (st) => st.kind !== "cli" && !(st.kind === "pool" && isLocalCand(st.cand)),
          ),
          ...rawSteps.filter((st) => st.kind === "cli"),
          ...rawSteps.filter((st) => st.kind === "pool" && isLocalCand(st.cand)),
        ]
      : rawSteps;
  const recentThreadBlock =
    !opts.askedBy && !opts.temporary && !opts.scheduled
      ? formatRecentBotThread(bot.id, 20, 48_000, opts.text)
      : "";
  const buildCliPrompt = (connectorCliPath: string): string => {
    const ledgerCliPath = fileURLToPath(new URL("./ledger-cli.js", import.meta.url));
    const parts = [];
    if (recentThreadBlock) parts.push(recentThreadBlock);
    const feedBlock = formatCrossBotFeedContext({
      excludeActor: bot.name,
    });
    if (feedBlock) parts.push(feedBlock);
    parts.push(promptText);
    if (free) {
      let existingFilesNote = "";
      try {
        const dir = botFilesDir(bot.id);
        if (existsSync(dir)) {
          const names = readdirSync(dir).slice(0, 20);
          if (names.length) existingFilesNote = ` (existing: ${names.join(", ")})`;
        }
      } catch (err) {
        botLog.warn("could not list bot-files dir", {
          botId: bot.id,
          err: err instanceof Error ? err.message : String(err),
        });
      }
      parts.push(
        `[Iris Bot Context: You are running inside an Iris Chatbot or Scheduled Bot, NOT the Coding tab. There is no Plan/Agent mode switcher here, and native Write/Edit/Bash tools are intentionally denied at Ask approval — do NOT call Write, Edit, or Bash for Local Files and do NOT say Write/Edit/Bash is blocked. To create or update files in this bot's Local Files${existingFilesNote}, output the full updated file inside a fenced code block starting with \`\`\`file:<filename> and Iris writes or updates it in place automatically (no "(2)" duplicates). If the user asks for something that truly requires a setting change (deleting files, editing repos, running shell commands, web search, or raising the spend cap), name the exact path (\`⚙ Bot Settings → 🛡️ Approval → Auto/Turbo\`, \`🧰 Mode → Repo Agent\`, \`🌐 Web search\`, or \`💰 Monthly cap\`) and add \`Button("Open Bot Settings", "open_bot_settings", "${bot.id}")\` in your OpenUI card.]`,
      );
    }
    if (isPmBot) {
      parts.push(
        `[Iris PM Ledger CLI Bridge: To run ledger_list, ledger_audit, ledger_save, delegate_run, or review_worker from this CLI session, execute: node "${ledgerCliPath}" <toolName> '<jsonArgs>'. (delegate_now requires an active pool turn and is unavailable on CLI fallback.)]`,
      );
    }
    parts.push(
      `[Iris Connector CLI Bridge: To run calendar_events, mail_search, linear_issues, notion_search, or other Iris connector tools from this CLI session, execute: node "${connectorCliPath}" <toolName> '<jsonArgs>']`,
    );
    return parts.join("\n\n");
  };
  let answeredByCli = false;
  const stepLabel = (st: BotStep): string => botStepLabel(st);
  // Show the model before the first call goes out, so the phone can name it while routing and the first call start.
  report({
    phase: "waiting",
    since: turnStart,
    text: "",
    model: steps[0] ? stepLabel(steps[0]) : "",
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
  for (const [index, step] of steps.entries()) {
    const capLeft = capMs === undefined ? undefined : capMs - clock.activeMs();
    if (capLeft !== undefined && capLeft <= 0) break;
    if (step.kind === "cli") {
      // A local-only bot never reaches a CLI leg, and the route only lists ready legs.
      if (bot.localOnly) continue;
      const alias = step.leg === "claude" ? claudeAliasOf(step.model) : undefined;
      activity.push({ kind: "start", model: stepLabel(step), at: Date.now() });
      const connectorCliPath = fileURLToPath(new URL("./connector-cli.js", import.meta.url));
      const cliPrompt = buildCliPrompt(connectorCliPath);
      const cliOut = await tryBotCliFallback({
        botId: bot.id,
        prompt: cliPrompt,
        cwd: cliCwd,
        level: botLevel,
        tier,
        chatBot: free,
        askPhone: (summary) => askPhone(summary, summary),
        pushGate: opts.pushGate,
        onAttempt: (a) => attempts.push(a),
        onlyLeg: step.leg,
        ...(alias ? { claudeAlias: alias } : {}),
        ...(opts.signal ? { signal: opts.signal } : {}),
        ...(capLeft !== undefined ? { timeoutMs: capLeft } : {}),
        onStream: (ev) => {
          const text = typeof ev.text === "string" ? ev.text : "";
          if (ev.kind === "thought" && text) {
            if (ev.part === "thinking") {
              report({ ...live, phase: "thinking", thinking: appendThinking(live.thinking, text) });
            } else {
              report({ ...live, phase: "writing", text: live.text + text });
            }
          }
        },
      });
      if (cliOut) {
        answeredByCli = true;
        out = {
          text: cliOut.text,
          model: cliOut.model,
          stopReason: "end_turn",
          steps: [],
          usage: cliOut.usage,
        } as unknown as Awaited<ReturnType<typeof runPoolTurn>>;
        break;
      }
      continue;
    }
    const cand = step.cand;
    // A provider that ran out during this turn is skipped for the rest of it, not tried again.
    if (isProviderHeld(providerOf(cand))) continue;
    const attemptStart = Date.now();
    const model = cand.replace(/^pool:/, "");
    activity.push({ kind: "start", model, at: attemptStart });
    let attemptFirst: number | undefined;
    if (opts.signal?.aborted) return { ok: false, error: "Stopped." };
    try {
      // Preserve explicit research/analyst/repo_watcher profiles instead of forcing "full" (X-023).
      const prof = resolveBotProfileTools(
        bot.profile ?? (free && !peer ? "full" : undefined),
        bot.webSearch,
      );
      const candIsLocal = isLocalModelId(cand);
      const turnPromise = runPoolTurn(promptText, cand, {
        // Turbo acts without asking, at the bot's own level. A bot answering another bot never runs in it.
        turbo: botLevel === "turbo" && !peer,
        approval: botLevel,
        onApproval: askPhone,
        chatOnly: peer || (bot.mode === "chat" && prof.chatOnly),
        cwd: bot.mode === "chat" ? botFilesDir(bot.id) : undefined,
        // Free multi-repo bots (repoScope: "all") must NOT inherit an unrelated active locked repo (e.g. Continuum Calendar).
        skipRepoContext: free,
        repoRoot: pinned?.root,
        webTools: bot.webSearch !== false,
        omitTools: prof.omitTools,
        // A scheduled run keeps no chat: it neither reads nor writes the bot's saved chat. Its memory is the last-run
        // summary in its prompt (bot-delta.ts). Owner chats keep their history.
        chatKey: opts.askedBy || opts.temporary || opts.scheduled ? undefined : `bot:${bot.id}`,
        // The prompt has the persona, the profile, the memory and the recent thread around the user's text. The
        // zero-tool check read their words ("write", "update", "create") as the request, so a plain answer from a
        // bot with tools was rejected as work claimed without tools. The chat also kept all of it on every turn.
        historyPrompt: sentPrompt,
        botMemoryId: bot.id,
        noThreadReplay: opts.scheduled === true,
        holdForApproval: opts.holdForApproval,
        pushGate: opts.pushGate,
        botTools,
        pmMode: isPmBot,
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
        noTokenMs:
          index < steps.length - 1
            ? candIsLocal
              ? Math.max(NO_TOKEN_MS, 90_000)
              : NO_TOKEN_MS
            : undefined,
      });
      out = opts.signal
        ? await Promise.race([
            turnPromise,
            new Promise<never>((_, rej) => {
              if (opts.signal!.aborted) rej(new Error("Stopped."));
              else
                opts.signal!.addEventListener("abort", () => rej(new Error("Stopped.")), {
                  once: true,
                });
            }),
          ])
        : await turnPromise;
      attempts.push({ model, ok: true, ms: Date.now() - attemptStart });
      if (attemptFirst !== undefined) noteFirstToken(model, attemptFirst);
      break;
    } catch (err) {
      if (opts.signal?.aborted) return { ok: false, error: "Stopped." };
      lastErr = err instanceof Error ? err.message : String(err);
      const refusal = err instanceof PoolHttpError ? err : null;
      attempts.push({
        model,
        ok: false,
        httpStatus: refusal?.status,
        detail: refusal ? refusal.detail : lastErr.slice(0, 600),
        ms: Date.now() - attemptStart,
      });
      const errClass = classifyModelError(lastErr, refusal?.status, attempts.length - 1);
      if (isProviderExhausted(lastErr)) {
        noteProviderExhausted(providerOf(cand));
        botLog.warn("bot provider is out of balance, holding it", { provider: providerOf(cand) });
      } else if (errClass.kind === "needs_person") {
        botLog.warn("bot model hit non-retryable limit", { model, reason: errClass.reason });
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
  if (!out && !bot.localOnly && !bot.model && !opts.cloudPath) {
    const connectorCliPath = fileURLToPath(new URL("./connector-cli.js", import.meta.url));
    const cliPrompt = buildCliPrompt(connectorCliPath);
    const cliOut = await tryBotCliFallback({
      botId: bot.id,
      prompt: cliPrompt,
      cwd: cliCwd,
      level: botLevel,
      tier,
      chatBot: free,
      askPhone: (summary) => askPhone(summary, summary),
      pushGate: opts.pushGate,
      onAttempt: (a) => attempts.push(a),
      ...(opts.signal ? { signal: opts.signal } : {}),
      ...(capMs === undefined ? {} : { timeoutMs: Math.max(1, capMs - clock.activeMs()) }),
      onStream: (ev) => {
        const text = typeof ev.text === "string" ? ev.text : "";
        if (ev.kind === "thought" && text) {
          report({
            ...live,
            phase: ev.part === "thinking" ? "thinking" : "writing",
            text: ev.part === "thinking" ? live.text : live.text + text,
            thinking: ev.part === "thinking" ? appendThinking(live.thinking, text) : live.thinking,
          });
        }
      },
    });
    if (cliOut) {
      answeredByCli = true;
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
    if (!opts.askedBy && !opts.temporary && !process.env.VITEST) {
      try {
        if (opts.scheduled) {
          recordPoolSessionEntries(`bot:${bot.id}`, [
            { role: "assistant", content: `[Scheduled briefing]\n${citedText.slice(0, 32_000)}` },
          ]);
        } else if (answeredByCli) {
          recordPoolSessionEntries(`bot:${bot.id}`, [
            { role: "user", content: opts.text },
            { role: "assistant", content: citedText.slice(0, 32_000) },
          ]);
        }
      } catch (err) {
        console.error(
          `[iris] could not sync this turn into pool session memory: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      try {
        recordBotTurnMemory(bot.id, {
          prompt: opts.text,
          reply: citedText,
          model: out.model,
        });
      } catch (err) {
        console.error(
          `[iris] could not save this turn to the bot's memory: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      const checklistEval =
        checklistParts.length >= 2
          ? evaluateRoutineChecklist(checklistParts, citedText)
          : { complete: true, nudge: "" };
      recordBotFinding({
        botId: bot.id,
        botName: bot.name || bot.id,
        origin: resolveTurnOrigin({ askedBy: opts.askedBy, scheduled: opts.scheduled }),
        severity: checklistEval.complete ? "info" : "attention",
        summary: checklistEval.complete ? citedText.slice(0, 200) : checklistEval.nudge,
      });
    }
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
        why: opts.cloudPath
          ? opts.cloudPath.reason
          : replyReason({
              picked: picked.modelId,
              pickedReason: picked.reason,
              answered: out.model,
            }),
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
  // A cloud run stops with its path's reason: no Venice, subscription leg or local model answers for it (BUILD_PLAN #27).
  if (opts.cloudPath) {
    return {
      ok: false,
      error: `Cloud run stopped: ${lastErr || "the cloud model gave no reply"}.`,
      timing: timingNow(undefined, 0),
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
  const llamacppLeft = timeLeft();
  const llamacppReply = await askLlamacppDirect({
    prompt: promptText,
    ...(llamacppLeft === undefined ? {} : { timeoutMs: Math.max(1, llamacppLeft) }),
  });
  if (llamacppReply.ok) {
    return fallbackReply(
      llamacppReply.text,
      llamacppReply.model,
      `Pool failed (${lastErr || "none"}), llama.cpp answered.`,
    );
  }
  failures.push(`llama.cpp: ${llamacppReply.error}`);
  return {
    ok: false,
    error: `${lastErr || "all candidate models failed"}. ${failures.join(". ")}`,
    timing: timingNow(undefined, 0),
  };
}
