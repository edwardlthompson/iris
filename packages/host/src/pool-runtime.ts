import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path, { resolve } from "node:path";
import { redactDiagnostic } from "./error-redact.js";
import { recordPromptFailure, type PromptFailureCategory } from "./prompt-failure-log.js";
import {
  applyLockedDiff,
  deleteLockedFile,
  editLockedFile,
  editLockedFileEdits,
  execLedgerTool,
  execPoolTool,
  grepLockedFiles,
  listLockedFiles,
  needsEditToolsForChat,
  runLockedCommand,
  userContent,
  writeLockedFile,
  type PoolImage,
} from "./pool-tools.js";
import {
  buildRepoContext,
  loadPoolSessions,
  MAX_SESSION_MESSAGES,
  persistPoolSessions,
  pickEscalationModel,
} from "./pool-context.js";
import { PoolStreamTimeoutError, postPoolStream } from "./pool-stream.js";
import { formatCrossBotFeedContext } from "./feed/feed-context.js";
import { outOfTokens } from "./token-handoff.js";
import {
  capReadResultForLocal,
  compactMessages,
  CondensationLoopBreaker,
  elideOldToolResults,
  messageChars,
  safeTrimForOverflow,
  upsertPinnedWorkingState,
} from "./pool-compact.js";
import {
  resolveDynamicLocalBudget,
  shouldThinkForLocalTurn,
  type DynamicLocalBudget,
} from "./local-hardware-budget.js";
import { isBuildPlanRequest } from "./pool-build-plan.js";
import { ensureLlamacppReady } from "./llamacpp-ensure.js";
import {
  llamacppBaseUrl,
  lmStudioBaseUrl,
  ollamaBaseUrl,
  parseModelRef,
} from "./local-model-ref.js";
import { buildCompactLocalSystemPrompt } from "./pool-local-prompt.js";
import {
  FILE_MUTATING_TOOLS,
  repeatedCommandError,
  repeatedFailure,
  resetCommandRepeatsAfterEdit,
  StuckDetector,
} from "./pool-guard-repeat.js";
import { compressToolOutput } from "./pool-output.js";
import { findReferencesInRepo } from "./pool-symbols.js";
import { runLspTool, type LspInput } from "./pool-lsp.js";
import { runGenerateImageTool } from "./documents/generate-image-tool.js";
import { runNotebookToolAsync, type NotebookInput } from "./pool-notebook.js";
import { inspectDocumentTool } from "./pool-doc-inspect.js";
import {
  atomicCrossFileEdit,
  editFileLineRange,
  runGitHelper,
  type AtomicFileOp,
} from "./pool-atomic.js";
import { astRewriteTool } from "./pool-ast-rewrite.js";
import { StuckLoopTracker } from "./pool-agent-intel.js";
import {
  createPipelineCounters,
  runPostBodyPipeline,
  runPreBodyPipeline,
} from "./supervisor/pipeline.js";
import {
  createTurnCheckpoint,
  shouldSnapBackOnFailure,
  snapBackToGreen,
} from "./supervisor/checkpoint.js";
import { validateFinishTurn } from "./supervisor/finish.js";
import { decideUserQuestion } from "./supervisor/decider.js";
import {
  buildDistinctMicroStepPlan,
  enforceReadBeforeEdit,
  isSmallOrLocalModel,
} from "./supervisor/local-profile.js";
import { formatGuardrailsPromptBlock } from "./supervisor/mistake-memory.js";
import { buildPreFlightXrayPack } from "./supervisor/preflight.js";
import { buildPinnedWorkingState, evaluateMidTurnStallGate } from "./supervisor/working-memory.js";
import {
  extractRequirementsChecklist,
  formatChecklistSystemPrompt,
  type RequirementItem,
} from "./supervisor/requirements.js";
import { buildProjectToolchainCard } from "./pool-toolchain.js";
import {
  countsAsVerification,
  missingPathMessage,
  nearestMatchHint,
  parseTextToolCalls,
  repairToolCallArguments,
  stripStrayToolMarkup,
} from "./pool-tool-repair.js";
import { formatUserProfilePrompt, learnFromUserMessage } from "./user-profile.js";
import { checkFileGuard, recordFileRead } from "./pool-rules.js";
import {
  commandGuardReason,
  deleteFileGuardReason,
  gitBulkAddScratchReason,
  gitHelperRefusal,
  requestsGitWrite,
  writeFileGuardReason,
} from "./pool-guard-commands.js";
import { unnamedControlFileReason } from "./pool-guard-control.js";
import { checkClaims, type GuardEntry } from "./pool-guard-evidence.js";
import { GUARDIAN_RULES } from "./pool-guard-intent.js";
import { ledgerEntries } from "./pool-guard-ledger.js";
import { protectedNames, untrackedPaths } from "./pool-guard-tracked.js";
import { captureStepSnapshot } from "./turn-snapshot.js";
import { detectTypographyRoute, enhanceImagePrompt } from "./image-studio-pro.js";
import { outlineLockedFile } from "./pool-outline.js";
import { semanticCodeSearchHybrid } from "./pool-semantic.js";
import { captureTurnSnapshot } from "./turn-snapshot.js";
import { summarizeWithSidecar } from "./pool-sidecar.js";
import { inspectEndOfTurnDiff } from "./pool-sanity.js";
import { distillPlaybookLesson } from "./pool-playbook.js";
import { compactBotHistory } from "./bot-compact.js";
import { READ_ONLY_OMIT } from "./bot-profiles.js";
import { resolveSubagentRole } from "./pool-subagent-roles.js";
import { backgroundSubagentStatus, startBackgroundSubagent } from "./pool-subagent-background.js";
import { recordHarnessScore } from "./self-bench.js";
import { startTraceSpan } from "./otel-trace.js";
import { runBrowserAction, type BrowserActionInput } from "./pool-browser.js";
import { loadSkillContent, saveSkillPackage } from "./skill-loader.js";
import { requestNodeAction, type NodeActionKind } from "./node-actions.js";
import { readingNudge } from "./pool-nudge.js";
import { canRetryPreToken, preTokenRetryNote } from "./pool-pretoken.js";
import {
  killShellSession,
  listShellSessions,
  readShellSession,
  sendShellInput,
  shellSessionIdFromArgs,
  startShellSession,
  watchShellSession,
} from "./pool-shells.js";
import {
  evaluateCommandPolicy,
  evaluateToolPolicy,
  isOwnerRulesPath,
  RULED_TOOLS,
  runLifecycleHook,
  toolRuleTarget,
  browserUrlDenial,
} from "./pool-policy.js";
import { classifyQuotaText, QuotaLimitError } from "./quota-failure.js";
import { runAutoVerify } from "./pool-verify.js";
import { clearInflightRun, saveInflightRun } from "./inflight-runs.js";
import { forgetReadsOf, readCacheKey } from "./pool-read-cache.js";
import { webFetchUrl, webSearchDocs } from "./pool-web.js";
import { withTempWorktree } from "./pool-worktree.js";
import { callMcpTool, listMcpTools } from "./pool-mcp.js";
import { recordRoutingSavings } from "./budget-guard.js";
import { appendBotMemory, botMemoryPrompt } from "./bot-memory.js";
import { readBotThread } from "./bot-threads.js";
import { appendRepoMemory } from "./repo-memory.js";
import { findSymbolInRepo, prefetchRelevantContext } from "./symbol-index.js";
import { lockedRepo } from "./workspace-lock.js";
import { externalWriteBlock } from "./cross-repo.js";
import { editOtherReposAllowed } from "./repo-access.js";
import { BOT_TOOLS, BOT_TOOL_NOTE, LEDGER_TOOLS } from "./bot-tool-defs.js";
const LEDGER_TOOL_NAMES = new Set(LEDGER_TOOLS.map((t) => t.function.name));
const PM_MODE_NOTE =
  "[Project Manager Mode]\n" +
  "You have the 6 delegation ledger tools (`ledger_list`, `ledger_audit`, `ledger_save`, `delegate_run`, `delegate_now`, `review_worker`). " +
  'Keep simple one-off tasks direct; use `spawn_subagents` for ephemeral parallel slices. Only propose persistent ledger rows (`status: "proposed"` with disabled routines, max 5 workers) when the user wants ongoing/recurring ownership; never activate rows yourself.';
import { botToolKind, needsPhoneApproval, type ApprovalLevel } from "./approval-ladder.js";
import { pushGateAsks } from "./push-gate.js";
import { BOT_TOOL_NAMES, runBotToolCall, type BotToolContext } from "./bot-peer-tools.js";
import { watchTurnLimit, type TurnClock } from "./turn-clock.js";
import { fetchVeniceLiveInventory, veniceMeterFromBalance } from "./venice-featured.js";
import { readVeniceKey } from "./venice-key.js";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  addPoolSpend,
  emptyPoolSpend,
  normalizePoolSpend,
  poolDaySpendUsd,
  poolPathSpend,
  type PoolSpendRecord,
} from "./pool-spend-day.js";

export type PoolConfigFile = {
  enabled?: boolean;
  proxyUrl?: string;
  monthlyCapUsd?: number;
  defaultModel?: string;
  pools?: string[];
  /** Provider retention per pool id; OpenRouter's setting is `openrouter`. Absent means the default. */
  privacy?: Record<string, unknown>;
};

export type PoolStatus = {
  configured: boolean;
  connected: boolean;
  models: string[];
  defaultModel: string | null;
  remainingPct: number;
  summary: string;
  disabledReason: string | null;
};

function irisDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

function redact(text: string): string {
  return text.replace(/sk-[A-Za-z0-9_-]{6,}/g, "***").replace(/Bearer\s+\S+/gi, "Bearer ***");
}

export function readPoolConfig(): PoolConfigFile | null {
  const file = join(irisDir(), "pool.json");
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as PoolConfigFile;
  } catch {
    return null;
  }
}

export function readPoolMasterKey(): string {
  // Prefer ~/.iris/litellm.env (the key Iris's local LiteLLM proxy runs with) over a stale OS env var.
  const envFile = join(irisDir(), "litellm.env");
  if (existsSync(envFile)) {
    try {
      for (const line of readFileSync(envFile, "utf8").split(/\r?\n/)) {
        const m = /^LITELLM_MASTER_KEY\s*=\s*"?([^"\r\n#]+)"?/.exec(line.trim());
        if (m?.[1]) return m[1].trim();
      }
    } catch {
      /* ignore */
    }
  }
  return process.env.LITELLM_MASTER_KEY?.trim() || "";
}

/** The stored pool spend for `now`. A new month or day starts from zero (pool-spend-day.ts, BUILD_PLAN #30). */
function readSpend(now: Date = new Date()): PoolSpendRecord {
  const file = join(irisDir(), "pool-spend.json");
  if (!existsSync(file)) return emptyPoolSpend(now);
  try {
    return normalizePoolSpend(JSON.parse(readFileSync(file, "utf8")), now);
  } catch {
    return emptyPoolSpend(now);
  }
}

/** Current month's Venice/LiteLLM spend in USD. */
export function getCurrentPoolSpendUsd(): number {
  return readSpend().spentUsd;
}

/** Today's Venice/LiteLLM spend in USD, on the host's local day. The daily cloud cap is read against it. */
export function getCurrentPoolDaySpendUsd(): number {
  return poolDaySpendUsd(readSpend(), new Date());
}

/** Today's spend per cloud model, for the phone's per-path meters. */
export function getCurrentPoolDayPaths(): { id: string; usd: number; tokens: number }[] {
  return poolPathSpend(readSpend(), new Date());
}

export function recordSpend(spend: { usd: number; tokens: number; model: string }): void {
  if (!Number.isFinite(spend.usd) || spend.usd <= 0) return;
  const now = new Date();
  const next = addPoolSpend(readSpend(now), spend, now);
  mkdirSync(irisDir(), { recursive: true });
  writeFileSync(join(irisDir(), "pool-spend.json"), JSON.stringify(next, null, 2));
}

let poolStatusCache: { key: string; at: number; status: PoolStatus; ttlMs: number } | null = null;
const POOL_STATUS_TTL_MS = 5 * 60 * 1000;
/** A failed probe is kept this long, so each turn does not wait again on a proxy that is down. */
const POOL_FAILED_TTL_MS = 30 * 1000;
/** Goal mode (A-028): the most checks one turn runs, each after a fix, before the turn ends with the check still failing. */
const GOAL_VERIFY_ROUNDS = 25;

export async function probePoolStatus(opts?: { fresh?: boolean }): Promise<PoolStatus> {
  const cfg = readPoolConfig();
  if (!cfg || cfg.enabled === false) {
    return {
      configured: false,
      connected: false,
      models: [],
      defaultModel: null,
      remainingPct: 0,
      summary: "Not configured",
      disabledReason: "not_configured",
    };
  }
  const base = (cfg.proxyUrl || "http://127.0.0.1:4000").replace(/\/$/, "");
  const key = readMasterKeyOrEmpty();
  const cacheKey = `${base}|${key}`;
  if (
    !opts?.fresh &&
    poolStatusCache &&
    poolStatusCache.key === cacheKey &&
    Date.now() - poolStatusCache.at < poolStatusCache.ttlMs
  ) {
    return poolStatusCache.status;
  }
  // A failed probe is kept for a short time, so each turn does not wait again on a proxy that is down.
  const remember = (status: PoolStatus): PoolStatus => {
    poolStatusCache = { key: cacheKey, at: Date.now(), status, ttlMs: POOL_FAILED_TTL_MS };
    return status;
  };
  try {
    // Rule R-16: the model list comes from the answer the bots' check shares, so one window makes one proxy request.
    const answer = await askProxyModels(base, key, { fresh: opts?.fresh });
    if (answer.kind === "http") {
      return remember({
        configured: true,
        connected: false,
        models: [],
        defaultModel: cfg.defaultModel ?? null,
        remainingPct: 0,
        summary: `LiteLLM HTTP ${answer.status}`,
        disabledReason: "proxy_error",
      });
    }
    // An answer that failed, or whose body is not a model list, is the same offline state as a refused connection.
    if (answer.kind !== "ok" || answer.body === null) {
      throw new Error("the proxy did not answer with a model list");
    }
    const models = (answer.body.data ?? []).map((m) => m.id || "").filter(Boolean);
    const veniceKey = !cfg.pools || cfg.pools.includes("venice") ? readVeniceKey(irisDir()) : "";
    const veniceLive = veniceKey
      ? await fetchVeniceLiveInventory(veniceKey).catch(() => null)
      : null;
    const def = cfg.defaultModel || models[0] || null;
    if (veniceKey) {
      const usd = veniceLive?.usdBalance ?? null;
      const diem = veniceLive?.diemBalance ?? null;
      const bundled = veniceLive?.bundledCredits ?? null;
      const hasKnownBalance = usd != null || diem != null || bundled != null;
      const hasCredit = !hasKnownBalance || (usd ?? 0) > 0 || (diem ?? 0) > 0 || (bundled ?? 0) > 0;
      const permitted = veniceLive?.accessPermitted !== false;
      const meter = veniceMeterFromBalance(usd);
      const rem =
        !permitted || !hasCredit
          ? 0
          : (diem ?? 0) > 0 || (bundled ?? 0) > 0
            ? Math.max(meter.d7Left ?? 100, 100)
            : (meter.d7Left ?? 100);
      const balLabel =
        usd != null
          ? `$${usd.toFixed(2)} USD${(diem ?? 0) > 0 ? ` · ${diem!.toFixed(2)} DIEM` : ""}`
          : (diem ?? 0) > 0
            ? `${diem!.toFixed(2)} DIEM`
            : "Venice live";
      const out: PoolStatus = {
        configured: true,
        connected: true,
        models,
        defaultModel: def,
        remainingPct: rem,
        summary: `${balLabel} · ${models.length} models`,
        disabledReason: permitted && hasCredit ? null : "insufficient_balance",
      };
      poolStatusCache = { key: cacheKey, at: Date.now(), status: out, ttlMs: POOL_STATUS_TTL_MS };
      return out;
    }
    const spend = readSpend();
    const cap =
      typeof cfg.monthlyCapUsd === "number" && cfg.monthlyCapUsd > 0 ? cfg.monthlyCapUsd : null;
    const rem = cap ? Math.max(0, Math.round(((cap - spend.spentUsd) / cap) * 100)) : 100;
    const out: PoolStatus = {
      configured: true,
      connected: true,
      models,
      defaultModel: def,
      remainingPct: rem,
      summary: cap
        ? `$${spend.spentUsd.toFixed(2)} / $${cap.toFixed(0)} · ${models.length} models`
        : `${models.length} models on :4000`,
      disabledReason: rem <= 0 ? "cap_reached" : null,
    };
    poolStatusCache = { key: cacheKey, at: Date.now(), status: out, ttlMs: POOL_STATUS_TTL_MS };
    return out;
  } catch {
    return remember({
      configured: true,
      connected: false,
      models: [],
      defaultModel: cfg.defaultModel ?? null,
      remainingPct: 0,
      summary: "LiteLLM proxy offline (:4000)",
      disabledReason: "proxy_offline",
    });
  }
}

/**
 * The local LiteLLM proxy's answer. `not_configured`: no enabled pool file. `rejected`: the proxy refused the master key.
 * `timeout`: no answer within the wait, which a busy host can cause, so it is not the same as `offline` (nothing listening).
 */
export type PoolProxyState = "up" | "not_configured" | "timeout" | "offline" | "rejected" | "error";

/**
 * Asks the local LiteLLM proxy for its model list and nothing else. It never calls Venice: Venice's key and balance are
 * read on their own, so a slow Venice answer cannot make a running proxy look offline. Shares the address and master key
 * with probePoolStatus, which still reads Venice too.
 */
export async function probePoolProxy(): Promise<PoolProxyState> {
  const cfg = readPoolConfig();
  if (!cfg || cfg.enabled === false) return "not_configured";
  const base = (cfg.proxyUrl || "http://127.0.0.1:4000").replace(/\/$/, "");
  const answer = await askProxyModels(base, readMasterKeyOrEmpty());
  if (answer.kind === "ok") return "up";
  if (answer.kind === "http") {
    return answer.status === 401 || answer.status === 403 ? "rejected" : "error";
  }
  return answer.reason;
}

/** The answer to one /v1/models request. `failed` is no usable answer: a wait that ran out, or nothing listening. */
type ModelsAnswer =
  | { kind: "ok"; body: { data?: Array<{ id?: string }> } | null }
  | { kind: "http"; status: number }
  | { kind: "failed"; reason: "timeout" | "offline" };

/**
 * Rule R-16 (docs/IRIS_RULES.md): the status snapshot and the bots' check ask the proxy the same question. The answer is
 * kept for a few seconds and shared, so a status poll followed by a bot check makes one request, not two.
 */
const MODELS_ANSWER_SHARE_MS = 10_000;
let modelsAnswer: { key: string; at: number; answer: ModelsAnswer } | null = null;

async function askProxyModels(
  base: string,
  key: string,
  opts?: { fresh?: boolean | undefined },
): Promise<ModelsAnswer> {
  const cacheKey = `${base}|${key}`;
  if (
    !opts?.fresh &&
    modelsAnswer &&
    modelsAnswer.key === cacheKey &&
    Date.now() - modelsAnswer.at < MODELS_ANSWER_SHARE_MS
  ) {
    return modelsAnswer.answer;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1500);
  let answer: ModelsAnswer;
  try {
    const res = await fetch(`${base}/v1/models`, {
      signal: ctrl.signal,
      ...(key ? { headers: { authorization: `Bearer ${key}` } } : {}),
    });
    if (res.ok) {
      const body = (await res.json().catch(() => null)) as {
        data?: Array<{ id?: string }>;
      } | null;
      answer = { kind: "ok", body };
    } else {
      await res.body?.cancel().catch(() => undefined);
      answer = { kind: "http", status: res.status };
    }
  } catch {
    // A wait that ran out is a timeout; an address that refuses or cannot be reached is offline.
    answer = { kind: "failed", reason: ctrl.signal.aborted ? "timeout" : "offline" };
  } finally {
    clearTimeout(timer);
  }
  modelsAnswer = { key: cacheKey, at: Date.now(), answer };
  return answer;
}

function readMasterKeyOrEmpty(): string {
  return readPoolMasterKey();
}

type ToolCall = { id: string; function?: { name?: string; arguments?: string } };
type ChatMessage = {
  role: string;
  content?: unknown;
  tool_calls?: ToolCall[];
  tool_call_id?: string;
};

const READ_ONLY_TOOLS = new Set([
  "read_file",
  "get_outline",
  "load_skill",
  "grep_search",
  "find_symbol",
  "find_references",
  "semantic_search",
  "list_files",
  "git_diff",
  "web_search",
  "web_fetch",
  "mcp_list",
  "update_plan",
]);
let poolSessions: Map<string, ChatMessage[]> | null = null;
type PoolRunState = { controller: AbortController; steerQueue: string[]; depth: number };
const activePools = new Set<PoolRunState>();

function getSessions(): Map<string, ChatMessage[]> {
  if (!poolSessions) poolSessions = loadPoolSessions() as Map<string, ChatMessage[]>;
  return poolSessions;
}

/** Stop all active Venice/LiteLLM pool turns (lead agent + any parallel subagents) immediately. */
export function interruptActivePool(): boolean {
  if (!activePools.size) return false;
  for (const run of activePools) run.controller.abort();
  return true;
}

/** Queue a mid-turn steer message for the active top-level Venice/LiteLLM pool turn. */
export function steerPoolTurn(text: string): boolean {
  for (const run of activePools) {
    if (run.depth === 0) {
      run.steerQueue.push(text);
      return true;
    }
  }
  return false;
}

/** Clear saved multi-turn history for a chat (or all chats). */
export function clearPoolSession(chatKey?: string): void {
  const s = getSessions();
  if (chatKey) s.delete(chatKey);
  else s.clear();
  persistPoolSessions(s);
}

/** Append settled non-pool turns (CLI replies, scheduled briefings) into the live pool session + disk. */
export function recordPoolSessionEntries(
  chatKey: string,
  entries: Array<{ role: "user" | "assistant"; content: string }>,
): void {
  if (!chatKey || !entries.length) return;
  const s = getSessions();
  const prev = s.get(chatKey) ?? [];
  s.set(chatKey, [...prev, ...entries].slice(-MAX_SESSION_MESSAGES));
  persistPoolSessions(s);
}

/** Manually compact a pool session's persisted history with optional focus instructions (/compact, A-056). */
export function compactPoolSession(chatKey: string, focus?: string): string {
  const s = getSessions();
  const hist = s.get(chatKey);
  if (!hist || hist.length <= 4) {
    return `Session "${chatKey}" is already short (${hist?.length ?? 0} messages).`;
  }
  const before = hist.length;
  const keepTail = 6;
  const older = hist.slice(0, Math.max(0, hist.length - keepTail));
  const tail = hist.slice(-keepTail);
  const digestLines = older
    .map(
      (m) =>
        `${m.role}: ${String(m.content || "")
          .replace(/\s+/g, " ")
          .slice(0, 180)}`,
    )
    .slice(-16);
  const focusLine = focus?.trim() ? `Focus: ${focus.trim()}\n` : "";
  const summaryMsg = {
    role: "user" as const,
    content:
      `[Compacted ${older.length} earlier messages]\n${focusLine}${digestLines.join("\n")}`.slice(
        0,
        3800,
      ),
  };
  s.set(chatKey, [summaryMsg, ...tail]);
  persistPoolSessions(s);
  return `Compacted "${chatKey}" from ${before} to ${tail.length + 1} messages${focus?.trim() ? ` (focus: ${focus.trim()})` : ""}.`;
}

function saveSessionTurn(
  chatKey: string | undefined,
  userPrompt: string,
  assistantReply: string,
): void {
  if (!chatKey) return;
  const s = getSessions();
  const hist = s.get(chatKey) ?? [];
  hist.push({ role: "user", content: userPrompt.slice(0, 4000) });
  hist.push({ role: "assistant", content: assistantReply.slice(0, 4000) });
  while (hist.length > MAX_SESSION_MESSAGES) hist.splice(0, 2);
  s.set(chatKey, hist);
  persistPoolSessions(s);
}

/** The verb a write tool's refusal names, for the tools that change a repo's files. */
const WRITE_VERBS: Record<string, string> = {
  edit_file: "editing",
  write_file: "writing",
  delete_file: "deleting",
};

/** One line for the phone, saying what a tool request would do. */
function describeToolCall(name: string, args: Record<string, string>): string {
  // A bot's question and a file's title are what the owner needs to see before allowing them.
  if (name === "ask_bot") {
    const question = String(args.message ?? "").trim();
    return `Ask ${args.bot || "a bot"}: ${question.slice(0, 140)}`;
  }
  if (name === "create_document") {
    const title = String(args.title ?? "untitled");
    const kind = String(args.kind ?? "file");
    return `Make a file: ${title} (${kind})`.slice(0, 160);
  }
  if (name === "generate_image") {
    const prompt = String(args.prompt ?? "").trim();
    return `Generate image: ${prompt}`.slice(0, 160);
  }
  if (name === "mail_draft")
    return `Save mail draft to ${args.to || "?"}: ${args.subject || ""}`.slice(0, 160);
  if (name === "calendar_add_event")
    return `Add calendar event: ${args.title || "untitled"} (${args.start || "?"})`.slice(0, 160);
  const detail = toolDetail(args);
  // An edit, write or delete names the repo it goes to, so the owner sees an edit to another repo before allowing it.
  const repo =
    args.repo && ["edit_file", "write_file", "delete_file"].includes(name)
      ? ` in ${args.repo}`
      : "";
  return detail ? `${name}${repo}: ${detail.slice(0, 160)}` : `${name}${repo}`;
}

/** The whole text of a tool request, for the phone's sheet: the full question, command, path or link. */
const DETAIL_CHARS = 2000;
function detailToolCall(name: string, args: Record<string, string>): string {
  if (name === "ask_bot")
    return String(args.message ?? "")
      .trim()
      .slice(0, DETAIL_CHARS);
  if (name === "create_document") {
    return `Title: ${String(args.title ?? "untitled")}\nKind: ${String(args.kind ?? "file")}`;
  }
  if (name === "generate_image") {
    return String(args.prompt ?? "")
      .trim()
      .slice(0, DETAIL_CHARS);
  }
  if (name === "mail_draft") {
    return `To: ${args.to ?? ""}\nSubject: ${args.subject ?? ""}\n\n${String(args.body ?? "")}`.slice(
      0,
      DETAIL_CHARS,
    );
  }
  if (name === "calendar_add_event") {
    return `Title: ${args.title ?? ""}\nStart: ${args.start ?? ""}\nEnd: ${args.end ?? ""}\nPlace: ${args.location ?? ""}`;
  }
  return toolDetail(args).slice(0, DETAIL_CHARS);
}

function toolDetail(args: Record<string, string>): string {
  return String(
    args.command ||
      args.path ||
      args.url ||
      args.query ||
      args.bot ||
      args.server ||
      args.target ||
      "",
  );
}

export type PoolTurnUsage = {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
};

/** The proxy refused a model call with an HTTP error. `detail` is its error text, redacted and cut short. */
export class PoolHttpError extends Error {
  readonly name = "PoolHttpError";

  constructor(
    readonly status: number,
    message: string,
    readonly detail: string,
  ) {
    super(message);
  }
}

/**
 * The choices of an ask_owner call (A-036): two to four short strings. The model may send a JSON array or a
 * string holding one. Anything else is refused, so a question always has a safe last choice.
 */
export function parseOwnerChoices(raw: unknown): string[] | null {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(list)) return null;
  const choices = list.map((c) => (typeof c === "string" ? c.trim() : ""));
  if (choices.length < 2 || choices.length > 4) return null;
  if (choices.some((c) => c.length === 0 || c.length > 60)) return null;
  return choices;
}

export async function runPoolTurn(
  prompt: string,
  modelId?: string,
  opts?: {
    images?: PoolImage[] | undefined;
    turbo?: boolean | undefined;
    chatOnly?: boolean | undefined;
    chatKey?: string | undefined;
    /** Set for a chat bot's turn: its save_memory notes go to its own file, and its prompt reads them. Repo bots leave it unset. */
    botMemoryId?: string | undefined;
    /** A scheduled run with no saved chat does not rebuild history from the bot's thread. Its memory notes still apply. */
    noThreadReplay?: boolean | undefined;
    newChat?: boolean | undefined;
    depth?: number | undefined;
    cwd?: string | undefined;
    /** A repo bot pinned to one repo: its turn works there, without the worktree isolation a chat bot gets. */
    repoRoot?: string | undefined;
    /** A chat bot's turn: its folder is not a repo, so the turn adds no repo context and takes no git snapshot. */
    skipRepoContext?: boolean | undefined;
    /** Asks the owner about one step. `summary` is one line; `detail` is the step's whole text, for the sheet. */
    onApproval?: ((summary: string, detail?: string) => Promise<boolean>) | undefined;
    /**
     * Asks the owner a question the model put with ask_owner (A-036). Resolves to the chosen label. The
     * caller decides the timeout and returns the safe last choice when no one answers.
     */
    onQuestion?: ((question: string, choices: string[]) => Promise<string>) | undefined;
    onEvent?: ((event: Record<string, unknown>) => void) | undefined;
    /** Set for a bot turn: adds list_bots, ask_bot and create_document. */
    botTools?: BotToolContext | undefined;
    /** A bot turn's approval level. The tools it asks about wait for onApproval. Turbo asks about none. */
    approval?: ApprovalLevel | undefined;
    /** Goal mode (A-028): after a turn that changed files, run the repo's check and send the model back on each failure. */
    goal?: boolean | undefined;
    /** Commits the files a passing check covered (A-055). Set only when the owner turned auto-commit on. */
    autoCommit?: ((paths: string[]) => Promise<unknown>) | undefined;
    /** Runs the repo's check. Tests inject one; unset means runAutoVerify. */
    verify?:
      | ((
          changedPaths: string[],
          root: string,
        ) => Promise<{ ran: boolean; ok: boolean; command: string | null; output: string }>)
      | undefined;
    /** False removes the web tools, web_search and web_fetch, from this turn. Unset counts as on. */
    webTools?: boolean | undefined;
    /** Explicit tool names omitted for this turn (e.g. from bot role profile). */
    omitTools?: readonly string[] | undefined;
    /** True removes every tool that changes files, runs a command or acts outside Iris. Reading tools stay. */
    readOnly?: boolean | undefined;
    /** A scheduled run has no one to ask: a step that needs approval holds the run there, and nothing after it runs. */
    holdForApproval?: boolean | undefined;
    /** A CI fix turn: a git push, or an MCP call, asks at every level, Turbo included (FU-01, decision CI-1). */
    pushGate?: boolean | undefined;
    /** Called for each request sent to the proxy, retries included. A bot turn counts its model calls with it. */
    onModelCall?: (() => void) | undefined;
    /** Called once, when the first token of this call streams in. */
    onFirstToken?: (() => void) | undefined;
    /** A chat bot sends only the most recent this many messages of its thread. Unset sends them all. */
    historyLimit?: number | undefined;
    /** The most tool steps this turn may make. Unset keeps the default. */
    maxToolSteps?: number | undefined;
    maxTurnCostUsd?: number | undefined;
    /** Shared message bus for parallel coding subagents (A-040). */
    peerBus?: Array<{ from: string; to: string; text: string; at: number }> | undefined;
    peerRole?: string | undefined;
    /** Optional in-flight run id for persistence (A-058). */
    inflightId?: string | undefined;
    /**
     * Stops the turn once it has been working for limitMs. Time held for the owner's approval or another bot's answer
     * does not count. The turn then reports itself as cancelled.
     */
    turnLimit?: { clock: TurnClock; limitMs: number } | undefined;
    /** Abandons a model call that sends no token in this many milliseconds. Set only when another candidate is left. */
    noTokenMs?: number | undefined;
    /**
     * What the user asked, without the lock line and the earlier chat the caller wraps around it. The chat remembers
     * this, and the checks that read the request look at it. Unset means the whole prompt.
     */
    /** Tool budget on chatOnly turns: `auto` trims mutating/shell schemas on plain Q&A to cut tokens. */
    chatToolBudget?: "auto" | "readonly" | "full" | undefined;
    /** Skip loading or updating the owner's personal user profile (used by evals/benchmarks). */
    skipUserProfile?: boolean | undefined;
    /** Opt-in Project Manager mode: attaches the 6 delegation ledger tools (`LEDGER_TOOLS`). */
    pmMode?: boolean | undefined;
    historyPrompt?: string | undefined;
  },
): Promise<{
  text: string;
  model: string;
  stopReason: string;
  steps: string[];
  usage: PoolTurnUsage;
  /** Set when the run stopped at a step that needs approval: that step, for the thread. */
  heldFor?: string;
  /** Pre-turn git tree snapshot id when files were modified, enabling 1-tap revert. */
  snapshotId?: string;
}> {
  const modelRef = parseModelRef(modelId);
  const isOllama = modelRef.provider === "ollama";
  const isLlamacpp = modelRef.provider === "llamacpp";
  const isLocal = modelRef.isLocal;
  let llamacppUrl = llamacppBaseUrl();
  if (isLlamacpp && !process.env.VITEST) {
    const ready = await ensureLlamacppReady();
    if (!ready.ok) {
      throw new Error(`llama.cpp unavailable: ${ready.reason}`);
    }
    llamacppUrl = ready.baseUrl;
  }
  const cfg = isLocal
    ? {
        enabled: true,
        proxyUrl:
          modelRef.provider === "lmstudio"
            ? lmStudioBaseUrl()
            : isLlamacpp
              ? llamacppUrl
              : ollamaBaseUrl(),
        monthlyCapUsd: 0,
      }
    : readPoolConfig();
  if (!cfg || cfg.enabled === false) throw new Error("LiteLLM pool is not configured");
  const base = (cfg.proxyUrl || "http://127.0.0.1:4000").replace(/\/$/, "");
  const key = isLocal ? modelRef.provider : readPoolMasterKey();
  const rawModel = modelRef.rawModel;
  const status = isLocal
    ? {
        enabled: true,
        proxyUrl: base,
        monthlyCapUsd: 0,
        defaultModel: modelRef.canonical,
        models: [modelRef.canonical],
      }
    : await probePoolStatus();
  const validModelId = rawModel && rawModel !== "default" && !/\s/.test(rawModel);
  let model = isLocal
    ? modelRef.canonical
    : validModelId
      ? rawModel
      : status.defaultModel || status.models[0] || "venice/default";
  const veniceKey = readVeniceKey(irisDir());
  const useLiveVenice = !isLocal && Boolean(veniceKey) && !model.startsWith("openrouter/");
  if (useLiveVenice) {
    const live = await fetchVeniceLiveInventory(veniceKey).catch(() => null);
    if (live) {
      const hasBal =
        (live.usdBalance ?? 0) > 0 || (live.diemBalance ?? 0) > 0 || (live.bundledCredits ?? 0) > 0;
      const hasKnown =
        live.usdBalance != null || live.diemBalance != null || live.bundledCredits != null;
      if (live.accessPermitted === false || (hasKnown && !hasBal)) {
        throw new Error(
          `Venice balance is exhausted ($${(live.usdBalance ?? 0).toFixed(2)} USD / ${(live.diemBalance ?? 0).toFixed(2)} DIEM). Top up at venice.ai/settings/api.`,
        );
      }
    }
  } else {
    const spend = readSpend();
    if (
      typeof cfg.monthlyCapUsd === "number" &&
      cfg.monthlyCapUsd > 0 &&
      spend.spentUsd >= cfg.monthlyCapUsd
    ) {
      throw new Error(`Monthly pool cap ($${cfg.monthlyCapUsd}) reached`);
    }
  }
  const sessions = getSessions();
  if (opts?.newChat && opts.chatKey) {
    sessions.delete(opts.chatKey);
    persistPoolSessions(sessions);
  }
  // What the user asked. The prompt the caller sends has the lock line and the earlier chat around it, and words in
  // those ("edit only", "sprint", "build") made a plain question look like an action to the checks below.
  // A blank one (a picture sent with no text) falls back to the whole prompt, so no empty message is saved.
  const historyPrompt = opts?.historyPrompt;
  const ask = historyPrompt && historyPrompt.trim() ? historyPrompt : prompt;
  // Dynamically probe host hardware (NVIDIA/AMD/Apple/CPU) + model metadata for local turns (#160).
  const dynamicLocal = isLocal
    ? await resolveDynamicLocalBudget(base, rawModel).catch(() => null)
    : null;
  const localBudget: DynamicLocalBudget | null = dynamicLocal?.budget ?? null;
  const MAX_HISTORY_CHARS = localBudget ? Math.min(140_000, localBudget.historyChars) : 140_000;

  function fitHistoryWithDigest(msgs: ChatMessage[]): { prior: ChatMessage[]; digest: string } {
    const kept: ChatMessage[] = [];
    let chars = 0;
    let splitIdx = msgs.length;
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      const msg = msgs[i]!;
      const c = typeof msg.content === "string" ? msg.content.length : 256;
      if (chars + c > MAX_HISTORY_CHARS && kept.length > 0) break;
      chars += c;
      kept.unshift(msg);
      splitIdx = i;
    }
    if (splitIdx === 0) return { prior: kept, digest: "" };
    const older = msgs.slice(0, splitIdx);
    const factLines: string[] = [];
    for (const m of older) {
      const text = typeof m.content === "string" ? m.content : "";
      for (const line of text.split(/\r?\n/)) {
        const t = line.trim();
        if (t && /\d/.test(t) && t.length <= 220) factLines.push(t);
        if (factLines.length >= 40) break;
      }
      if (factLines.length >= 40) break;
    }
    const digest = factLines.length
      ? `\n\n[Earlier conversation statistics & facts]\n${factLines.join("\n")}`
      : "";
    return { prior: kept, digest };
  }

  let history = opts?.chatKey ? (sessions.get(opts.chatKey) ?? []) : [];
  if (history.length === 0 && opts?.botMemoryId && !opts.noThreadReplay) {
    const rawEntries = readBotThread(opts.botMemoryId, 500).filter(
      (e) => (e.role === "user" || e.role === "bot") && e.text,
    );
    const { digest, recent } = compactBotHistory(rawEntries, 24, 14);
    history = [
      ...(digest ? [{ role: "user" as const, content: digest }] : []),
      ...recent.map((e) => ({
        role: e.role === "user" ? ("user" as const) : ("assistant" as const),
        content: e.text,
      })),
    ];
    if (history.length && opts.chatKey) sessions.set(opts.chatKey, history);
  }
  const sliced = opts?.historyLimit ? history.slice(-opts.historyLimit) : history;
  const { prior, digest: historyDigest } = fitHistoryWithDigest(sliced);
  const depth = opts?.depth ?? 0;
  const workRoot = opts?.cwd ?? opts?.repoRoot ?? lockedRepo().path;
  const skipRepo = Boolean(opts?.chatOnly || opts?.skipRepoContext);
  const turnSnapshot = !skipRepo && depth === 0 ? await captureTurnSnapshot(workRoot) : null;
  const isWorktree = Boolean(opts?.cwd);
  const repoCtx = skipRepo
    ? ""
    : [
        await buildRepoContext(workRoot).catch(() => ""),
        await prefetchRelevantContext(prompt, workRoot).catch(() => ""),
        !process.env.VITEST ? buildPreFlightXrayPack(prompt, workRoot) : "",
      ]
        .filter(Boolean)
        .join("\n\n");
  const baseSystem = opts?.chatOnly
    ? opts?.webTools === false
      ? "You are an Iris assistant bot running on the user's local PC with your own persistent workspace (treat it like your own Linux/Windows VM). Always call list_files first when continuing a topic, create local files with write_file, edit them with edit_file, and run Python/Node/shell commands via propose_command inside your workspace to analyze data, crunch numbers, and build charts/spreadsheets/reports. Reference your local files on follow-up prompts. Be concise, accurate, and helpful."
      : "You are an Iris assistant bot running on the user's local PC with web search and your own persistent workspace (treat it like your own VM). Always check the workspace file list first, keep web research concise (2-3 parallel web_search/web_fetch calls max), then IMMEDIATELY save/update the local file with write_file, edit_file, or propose_command (Python/Node) to build charts, spreadsheets, or reports. Never spend all steps searching without writing the requested file. When the user asks for links or sources, reply with concrete https URLs — never invent or omit them. Be concise, accurate, and helpful."
    : opts?.turbo
      ? "You are the top benchmarked coding agent Iris selected in Turbo (YOLO) mode. Tools: find_symbol, list_files, grep_search, read_file, edit_file, write_file, delete_file, propose_command, spawn_subagents (up to 4 parallel workers; set worktree=true for isolated edits), update_plan (live checklist), save_memory (persist repo rules), web_search, web_fetch, mcp_list, and mcp_call. Batch independent read_file/grep_search calls in parallel, start editing within 2-3 read batches, and fix root causes plus any related broken callers or tests you find. All edits and commands run immediately without asking—never stop with 'Files changed: None' or a list of recommendations. Keep the final reply concise and factual."
      : "You are the top benchmarked coding agent Iris selected. Tools: find_symbol, list_files, grep_search, read_file, edit_file, write_file, propose_patch, propose_command, update_plan, save_memory, web_search, web_fetch, mcp_list, and mcp_call. Batch independent reads in parallel, prefer edit_file for targeted edits, and fix related broken callers/tests you uncover. propose_command waits for approval. Keep the final reply concise and factual.";
  const botTools = opts?.botTools;
  // The owner's answer and another bot's answer are waited for with the turn's limit paused.
  const holdTurn = <T>(work: () => Promise<T>): Promise<T> =>
    opts?.turnLimit ? opts.turnLimit.clock.hold(work) : work();
  const askOwner = opts?.onApproval;
  const approve = askOwner
    ? (summary: string, detail?: string) => holdTurn(() => askOwner(summary, detail))
    : undefined;
  const askQuestion = opts?.onQuestion;
  // ask_owner (A-036): Turbo decides for itself; with no one to ask, the model is told so and goes on.
  const answerOwnerQuestion = async (
    args: Record<string, unknown>,
  ): Promise<{ result: string; failed: boolean }> => {
    const question = typeof args.question === "string" ? args.question.trim() : "";
    const choices = parseOwnerChoices(args.choices);
    if (!question || question.length > 300 || !choices) {
      return {
        result: "Rejected: ask_owner needs a question and two to four choices.",
        failed: true,
      };
    }
    if (opts?.turbo === true || opts?.approval === "turbo") {
      if (process.env.VITEST) {
        return {
          result:
            "Turbo does not ask questions. Decide the answer yourself, and say what you chose.",
          failed: false,
        };
      }
      const decided = await decideUserQuestion({
        repoRoot: workRoot,
        turnId: opts?.inflightId ?? null,
        question,
        choices,
        turbo: true,
        onAskOwner: askQuestion ? (q, c) => holdTurn(() => askQuestion(q, c)) : undefined,
      });
      if (decided.record) {
        opts?.onEvent?.({ kind: "turbo_decision", decision: decided.record });
      }
      return { result: decided.resultText, failed: false };
    }
    if (!askQuestion || opts?.holdForApproval) {
      return {
        result: "No one can answer right now. Decide the answer yourself, and say what you chose.",
        failed: false,
      };
    }
    const picked = await holdTurn(() => askQuestion(question, choices));
    const last = choices[choices.length - 1] ?? "";
    return { result: `Owner answered: ${choices.includes(picked) ? picked : last}`, failed: false };
  };
  const pmMode = opts?.pmMode === true;
  const combinedExtra = [...(botTools ? BOT_TOOLS : []), ...(pmMode ? LEDGER_TOOLS : [])];
  const extraTools = combinedExtra.length ? combinedExtra : undefined;
  const approvalNote =
    opts?.approval && opts.approval !== "turbo"
      ? '\n\nSome tools wait for the user\'s answer before they run. A refused tool returns "Denied": do not retry it, and go on without it.'
      : "";
  // With web search off, the tool list in the prompt names no web tool, and the request offers none.
  const webOff = opts?.webTools === false;
  const omitList = [
    ...(opts?.omitTools ?? []),
    ...(webOff ? ["web_search", "web_fetch"] : []),
    ...(opts?.readOnly ? READ_ONLY_OMIT : []),
  ];
  const omitTools = omitList.length ? omitList : undefined;
  const readOnlyNote = opts?.readOnly
    ? "\n\nThis turn is read-only. No tool here changes files or runs a command, so do not try one."
    : "";
  const toolPrompt = [baseSystem, botTools ? BOT_TOOL_NOTE : "", pmMode ? PM_MODE_NOTE : ""]
    .filter(Boolean)
    .join("\n\n");
  // A chat bot reads the notes it saved before, so it does not ask the user for them again.
  const memoryNote = opts?.botMemoryId ? botMemoryPrompt(opts.botMemoryId) : "";
  const crossBotFeed = !repoCtx?.includes("<activity_feed")
    ? formatCrossBotFeedContext({
        currentRepo: !skipRepo && workRoot ? path.basename(workRoot) : undefined,
        excludeActor: opts?.botMemoryId || undefined,
      })
    : "";
  const feedNote = crossBotFeed ? `\n\n${crossBotFeed}` : "";
  let filesNote = "";
  if (opts?.chatOnly && workRoot) {
    try {
      const entries = readdirSync(workRoot)
        .filter((n) => !n.startsWith(".") && n !== "node_modules")
        .map((n) => {
          const st = statSync(path.join(workRoot, n));
          return st.isFile() ? { name: n, size: st.size, mtime: st.mtimeMs } : null;
        })
        .filter((x): x is { name: string; size: number; mtime: number } => Boolean(x))
        .sort((a, b) => b.mtime - a.mtime)
        .slice(0, 15);
      if (entries.length) {
        filesNote =
          `\n\nWorkspace files currently on disk (newest first):\n` +
          entries.map((e) => `- ${e.name} (${e.size} B)`).join("\n") +
          `\nCRITICAL FILE LOCK-IN RULES:\n` +
          `- When asked to add a column, update, or modify data, lock onto the existing relevant file above (do NOT create a new duplicate file).\n` +
          `- Read/inspect it first (read_file or Python/Node via propose_command), modify that exact file in place, and verify the updated file on disk.\n` +
          `- NEVER claim a file was updated or output fake sandbox:/ links unless you actually ran the tool in THIS turn and verified the result.`;
      }
    } catch {
      /* ignore */
    }
  }
  if (!process.env.VITEST && !opts?.historyPrompt && !opts?.skipUserProfile) {
    try {
      learnFromUserMessage(ask);
    } catch {
      // ignore profile write errors
    }
  }
  const userProfileBlock =
    !process.env.VITEST && !opts?.skipUserProfile ? formatUserProfilePrompt() : "";
  const toolchainCard =
    !opts?.chatOnly && !process.env.VITEST ? buildProjectToolchainCard(workRoot) : "";
  let requirementsChecklist: RequirementItem[] =
    !opts?.chatOnly && !opts?.readOnly && depth === 0
      ? extractRequirementsChecklist(ask || prompt)
      : [];
  const checklistBlock =
    (opts?.turbo || opts?.goal) && !process.env.VITEST
      ? formatChecklistSystemPrompt(requirementsChecklist)
      : "";
  if (requirementsChecklist.length > 1) {
    opts?.onEvent?.({ kind: "checklist", items: requirementsChecklist });
  }
  const localProfileActive = isLocal || isSmallOrLocalModel(model);
  const microPlanBlock =
    localProfileActive && !opts?.chatOnly && !opts?.readOnly && !process.env.VITEST
      ? (
          await buildDistinctMicroStepPlan({
            prompt: ask || prompt,
            workerModel: model,
            availableModels: status.models,
          })
        ).planBlock
      : "";
  const localGuardrails =
    localProfileActive && !opts?.chatOnly && !process.env.VITEST && workRoot
      ? formatGuardrailsPromptBlock(workRoot)
      : "";
  const omitSet = new Set(omitList);
  const allFileToolsOmitted =
    omitSet.has("read_file") &&
    omitSet.has("write_file") &&
    omitSet.has("edit_file") &&
    omitSet.has("list_files") &&
    omitSet.has("propose_command");
  const effectiveChatReadOnly = Boolean(
    opts?.chatOnly &&
    (opts?.chatToolBudget === "readonly" ||
      ((opts?.chatToolBudget ?? "auto") === "auto" && !needsEditToolsForChat(ask))),
  );
  const system = localProfileActive
    ? buildCompactLocalSystemPrompt({
        chatOnly: Boolean(opts?.chatOnly),
        noTools: allFileToolsOmitted,
        repoRoot: skipRepo ? undefined : workRoot,
        microPlanBlock,
        checklistBlock,
        toolchainHint: toolchainCard,
        guardrails: localGuardrails,
      }) +
      memoryNote +
      feedNote +
      filesNote +
      historyDigest
    : opts?.chatOnly && (allFileToolsOmitted || effectiveChatReadOnly)
      ? (allFileToolsOmitted
          ? "You are Iris, a precise assistant. No file or shell tools are enabled for this turn — answer directly without calling tools. Follow exact output format, count, key, and negative constraints literally. Never guess missing information."
          : "You are Iris, a precise assistant in read-only Q&A mode. Answer directly using read/search tools only if needed; do not claim to modify files. Follow exact format and negative constraints literally. Never guess missing information.") +
        memoryNote +
        feedNote +
        (allFileToolsOmitted ? "" : filesNote) +
        historyDigest
      : (webOff ? toolPrompt.replace("web_search, web_fetch, ", "") : toolPrompt) +
        approvalNote +
        readOnlyNote +
        (opts?.readOnly ? "" : `\n\n${GUARDIAN_RULES}`) +
        memoryNote +
        feedNote +
        filesNote +
        (userProfileBlock ? `\n\n${userProfileBlock}` : "") +
        (toolchainCard ? `\n\n${toolchainCard}` : "") +
        (!opts?.chatOnly && !process.env.VITEST && workRoot
          ? `\n\n${formatGuardrailsPromptBlock(workRoot)}`.trimEnd()
          : "") +
        checklistBlock +
        (microPlanBlock ? `\n\n${microPlanBlock}` : "") +
        historyDigest;
  const maxLocalRepoChars = localBudget
    ? Math.max(1_500, Math.floor(localBudget.compactChars * 0.25))
    : 0;
  const effectiveRepoCtx =
    localProfileActive && repoCtx && maxLocalRepoChars > 0
      ? repoCtx.slice(0, maxLocalRepoChars)
      : repoCtx;
  const messages: ChatMessage[] = [
    { role: "system", content: effectiveRepoCtx ? `${system}\n\n${effectiveRepoCtx}` : system },
    ...prior,
    { role: "user", content: userContent(prompt, opts?.images) },
  ];
  const steps: string[] = [];
  let toolCallsAttempted = 0;
  const modifiedPaths = new Set<string>();
  // Edits to another local repo, as `repo:path`. Kept apart from modifiedPaths, which the locked repo's checks read.
  const otherRepoEdits = new Set<string>();
  let ranVerifyCmd = false;
  const pipeCounters = createPipelineCounters();
  let imageNote = "";
  let lastScreenshotPath: string | undefined;
  let lastModel = model;
  let tools = true;
  let heldFor: string | undefined;
  const seenReads = new Set<string>();
  const turnReadPaths = new Set<string>();
  // Guardian state for this run: the evidence ledger, the names that existed when it began, and the files it created.
  const guardLedger: GuardEntry[] = [];
  // Failing calls seen in this run, by name and input: the third identical failure is named to the model.
  const repeatCounts = new Map<string, number>();
  const commandErrorCounts = new Map<string, number>();
  // Tracks edit→failing-compile cycles per file so models pivot to build config/imports instead of rewriting blindly.
  const fileFailCycles = new Map<string, number>();
  const editedSinceLastCmd = new Set<string>();
  // Started now and awaited at the first command check, so the first model call does not wait for git.
  const protectedAtStart = protectedNames(workRoot);
  const createdThisRun = new Set<string>();
  const allowGitWrite = Boolean(opts?.turbo) && requestsGitWrite(ask);
  const guardCommand = async (cmd: string) => {
    const why =
      commandGuardReason(cmd, await protectedAtStart, { allowGitWrite }) ??
      (allowGitWrite && /\bgit\b[^|;&\n]*\badd\b/i.test(cmd)
        ? gitBulkAddScratchReason(cmd, await untrackedPaths(workRoot))
        : null);
    return why ? { decision: "deny" as const, reason: why } : evaluateCommandPolicy(cmd, workRoot);
  };
  /**
   * Keeps the conversation inside the model's window. A cloud model summarizes the middle once it is very long. A local
   * model first has its old tool output cut down, and then may read those files again. Returns true when the middle was
   * summarized, so the caller can add a summary from a second model.
   */
  const condensationBreaker = new CondensationLoopBreaker(2);
  const stuckDetector = new StuckDetector();
  const recentNotes: string[] = [];
  const poolTurnStartedAt = Date.now();
  const pushNote = (text: string) => {
    recentNotes.push(text.slice(0, 320));
    if (recentNotes.length > 25) recentNotes.shift();
  };
  const logPoolFailure = (
    category: PromptFailureCategory,
    stopReason: string,
    error: string,
    reply = "",
  ) => {
    if (process.env.VITEST || depth > 0) return;
    recordPromptFailure({
      source: "pool",
      category,
      leg: parseModelRef(lastModel).provider || "pool",
      model: lastModel,
      stopReason,
      cwd: workRoot,
      prompt: ask,
      error,
      reply,
      elapsedMs: Date.now() - poolTurnStartedAt,
      steps,
      notes: recentNotes,
      streamId: opts?.inflightId || undefined,
      usage,
      ...(localBudget
        ? {
            localBudget: {
              mode: localBudget.mode,
              numCtx: localBudget.numCtx,
              compactChars: localBudget.compactChars,
              reason: localBudget.reason,
            },
          }
        : {}),
      dedupKey: opts?.inflightId ? `turn:${opts.inflightId}` : undefined,
    });
  };
  let condensationTripped = false;
  const fitWindow = (): boolean => {
    const list = messages as Parameters<typeof compactMessages>[0];
    const pinnedState = buildPinnedWorkingState({
      checklist: requirementsChecklist,
      modifiedPaths,
      deadEnds: turnCheckpoint?.deadEnds,
    });
    if (!localBudget) {
      const cutCloud = elideOldToolResults(list, {
        triggerChars: 240_000,
        targetChars: 170_000,
        keepRecent: 3,
        activePaths: modifiedPaths,
      });
      const compactedCloud = compactMessages(list, 320_000, 14, pinnedState);
      if (cutCloud > 0) {
        seenReads.clear();
        if (!compactedCloud) upsertPinnedWorkingState(list, pinnedState);
        const noteText = `Shortened ${cutCloud} old tool result${cutCloud === 1 ? "" : "s"} to keep the chat inside the model's context window.`;
        pushNote(noteText);
        opts?.onEvent?.({ kind: "note", text: noteText });
      } else if (compactedCloud) {
        seenReads.clear();
      }
      return compactedCloud;
    }
    const before = messageChars(list);
    const cut = elideOldToolResults(list, {
      triggerChars: localBudget.compactChars,
      targetChars: localBudget.targetChars,
      keepRecent: 3,
      activePaths: modifiedPaths,
    });
    if (cut > 0) {
      // The cut results can no longer be seen above, so reading the same lines again must run, not say "Already read".
      seenReads.clear();
      const noteText = `Shortened ${cut} old tool result${cut === 1 ? "" : "s"} to keep the chat inside the model's context window.`;
      pushNote(noteText);
      opts?.onEvent?.({
        kind: "note",
        text: noteText,
      });
    }
    const compacted = compactMessages(
      list,
      localBudget.compactChars,
      localBudget.keepTail,
      pinnedState,
    );
    if (cut > 0 && !compacted) {
      // Keep checklist, modified files, and dead-ends pinned even when only tool elision ran.
      upsertPinnedWorkingState(list, pinnedState);
    }
    if (compacted && cut === 0) {
      seenReads.clear();
      const noteText =
        "Compacted earlier messages to keep the chat inside the model's context window.";
      pushNote(noteText);
      opts?.onEvent?.({
        kind: "note",
        text: noteText,
      });
    }
    if (cut > 0 || compacted) {
      const after = messageChars(list);
      if (condensationBreaker.record(before, after, localBudget.compactChars).trip) {
        condensationTripped = true;
      }
    }
    return compacted;
  };
  let latestPlanSteps: Array<{ title: string; status: string }> = [];
  let xmlToolRetries = 0;
  let emptyReplyNudges = 0;
  let preTokenRetriesInARow = 0;
  let lastReasoningFallback = "";
  let consecutiveFailures = 0;
  let consecutiveReadSteps = 0;
  let readLoopEscalated = false;
  let costGuardWarned = false;
  let disableStrictTools = false;
  const loopTracker = new StuckLoopTracker();
  const triedModels = new Set<string>([model]);
  const usage: PoolTurnUsage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const reqCount = requirementsChecklist.length;
  const relentlessPlan = !opts?.chatOnly && isBuildPlanRequest(ask);
  const maxSteps =
    opts?.maxToolSteps ??
    (isLocal
      ? opts?.goal || relentlessPlan
        ? Math.min(1000, Math.max(200, 120 + reqCount * 24))
        : opts?.chatOnly
          ? 16
          : Math.min(300, Math.max(120, 60 + reqCount * 16))
      : depth > 0
        ? 96
        : opts?.goal || opts?.turbo || relentlessPlan
          ? Number.MAX_SAFE_INTEGER
          : 500);
  const controller = new AbortController();
  const runState: PoolRunState = { controller, steerQueue: [], depth };
  activePools.add(runState);
  // Every request to the proxy goes through callModel, so the calls of a turn are counted, retries included. With
  // noTokenMs set, a call whose model sends no token in that time is abandoned, so the next candidate can answer.
  const callModel = async (args: Parameters<typeof postPoolStream>[0]) => {
    opts?.onModelCall?.();
    const noTokenMs = opts?.noTokenMs;
    if (noTokenMs === undefined) return postPoolStream(args);
    const silent = new AbortController();
    let heard = false;
    const timer = setTimeout(() => silent.abort(), noTokenMs);
    const signal = args.abortSignal
      ? AbortSignal.any([args.abortSignal, silent.signal])
      : silent.signal;
    try {
      return await postPoolStream({
        ...args,
        abortSignal: signal,
        onDelta: (text, kind) => {
          heard = true;
          clearTimeout(timer);
          args.onDelta?.(text, kind);
        },
      });
    } catch (err) {
      if (silent.signal.aborted && !heard) {
        throw new Error(
          `The model sent no token for ${Math.round(noTokenMs / 1000)} seconds, so Iris moved on.`,
        );
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };
  let sawToken = false;
  const onDelta = (text: string, kind: "thought" | "text") => {
    if (!sawToken) {
      sawToken = true;
      opts?.onFirstToken?.();
    }
    opts?.onEvent?.({ kind: "thought", part: kind === "thought" ? "thinking" : "text", text });
  };

  /**
   * The folder an edit, write or delete goes to: the folder this turn works in by default. Another local checkout only when
   * the bot may edit other repos. A GitHub copy made for reading is never edited. `repo` is set when that repo is not the
   * folder this turn works in.
   */
  const writeTargetFor = async (
    repoArg: string | undefined,
    verb: string,
    target: string,
  ): Promise<{ root: string; repo: string } | { refusal: string }> => {
    if (!repoArg) return { root: workRoot, repo: "" };
    const { resolveCatalogRepo } = await import("./cross-repo.js");
    const resolved = await resolveCatalogRepo(repoArg, workRoot);
    if (resolved.error) return { refusal: resolved.error };
    const refusal = externalWriteBlock(resolved, verb, target, editOtherReposAllowed());
    if (refusal) return { refusal };
    return resolved.external
      ? { root: resolved.root, repo: resolved.name }
      : { root: workRoot, repo: "" };
  };

  const runOneTool = async (
    call: ToolCall,
  ): Promise<{ id: string; result: string; failed: boolean }> => {
    const name = call.function?.name || "";
    let args: Record<string, string> = {};
    args = repairToolCallArguments(call.function?.arguments || "{}") as Record<string, string>;
    let result = "";
    let failed = false;
    // A bot with web search off never reaches the web. This is checked before anything asks the phone.
    if (opts?.webTools === false && (name === "web_search" || name === "web_fetch")) {
      steps.push(`${name}: off for this bot`);
      return {
        id: call.id,
        result: "Web search is off for this bot. Answer without it.",
        failed: false,
      };
    }
    const chatWorkspaceTool =
      opts?.chatOnly &&
      [
        "read_file",
        "list_files",
        "write_file",
        "edit_file",
        "delete_file",
        "propose_command",
      ].includes(name);
    // A read-only turn (a read-only bot, or an explore or plan worker) may not run a tool that changes files or acts
    // outside Iris, even when the model asks for one. The model is also not offered these tools.
    if (opts?.readOnly && READ_ONLY_OMIT.includes(name)) {
      steps.push(`${name}: refused, read-only turn`);
      return {
        id: call.id,
        result: `Rejected: this turn is read-only, so ${name} is not allowed. Read and search only.`,
        failed: true,
      };
    }
    if (omitSet.has(name)) {
      steps.push(`${name}: refused, omitted tool`);
      return {
        id: call.id,
        result: `Rejected: tool "${name}" is disabled for this turn. Answer directly without calling it.`,
        failed: true,
      };
    }
    if (name === "ask_owner" || name === "ask_user") {
      const asked = await answerOwnerQuestion(args);
      steps.push(`${name}: ${asked.failed ? "refused" : "answered"}`);
      return { id: call.id, ...asked };
    }
    if (name === "finish_turn") {
      const checked = validateFinishTurn(args as unknown as Record<string, unknown>, {
        checklist: requirementsChecklist,
        modifiedPaths,
        otherRepoEdits,
        guardLedger,
        requireAllMet: Boolean(opts?.turbo || opts?.goal),
      });
      requirementsChecklist = checked.updatedChecklist;
      opts?.onEvent?.({ kind: "checklist", items: requirementsChecklist });
      steps.push(`finish_turn: ${checked.ok ? "verified" : "rejected"}`);
      if (!checked.ok) {
        return {
          id: call.id,
          result: `finish_turn REJECTED by ledger check:\n- ${checked.violations.join("\n- ")}\nComplete the missing requirement(s) or run the verification command first.`,
          failed: true,
        };
      }
      return {
        id: call.id,
        result: `finish_turn ACCEPTED: ${checked.summary}. Now write a concise final answer for the user.`,
        failed: false,
      };
    }
    // An edit, write or delete to another repo is refused before anything asks the phone, when the bot may not edit it.
    const writeVerb = WRITE_VERBS[name];
    if (writeVerb && args.repo) {
      const pre = await writeTargetFor(args.repo, writeVerb, String(args.path || ""));
      if ("refusal" in pre) return { id: call.id, result: pre.refusal, failed: true };
    }
    // The rules in .iris/permissions.json and the PreToolUse hook in .iris/hooks.json also cover the edit tools and MCP calls.
    const ruled = (RULED_TOOLS as readonly string[]).includes(name);
    // The agent may not change the owner's rule files, by a write, an edit, an AST rewrite or a patch.
    const touchesOwnerRules =
      name === "propose_patch"
        ? [...String(args.diff || "").matchAll(/^(?:\+\+\+|---) [ab]\/(.+)$/gm)].some((m) =>
            isOwnerRulesPath(m[1] ?? ""),
          )
        : ["write_file", "edit_file", "delete_file", "ast_rewrite", "atomic_edit"].includes(name) &&
          isOwnerRulesPath(toolRuleTarget(name, args));
    if (touchesOwnerRules) {
      steps.push(`${name}: refused, owner rules`);
      return {
        id: call.id,
        result:
          "Rejected: the rules in .iris/permissions.json and .iris/hooks.json belong to the owner. Change them from the phone's Repo rules sheet.",
        failed: true,
      };
    }
    const rulePolicy = ruled
      ? evaluateToolPolicy(name, toolRuleTarget(name, args), workRoot)
      : null;
    if (rulePolicy?.decision === "deny") {
      steps.push(`${name}: refused by rule`);
      opts?.onEvent?.({
        kind: "note",
        text: `${name} was refused by a rule in .iris/permissions.json.`,
      });
      return { id: call.id, result: `Rejected: ${rulePolicy.reason}`, failed: true };
    }
    if (ruled) {
      const hook = await runLifecycleHook(
        "PreToolUse",
        { tool: name, target: toolRuleTarget(name, args) },
        workRoot,
      );
      if (hook.blocked) {
        steps.push(`${name}: blocked by hook`);
        return {
          id: call.id,
          result: `Blocked by PreToolUse hook: ${hook.message || "policy"}`,
          failed: true,
        };
      }
      if (hook.updatedArgs) Object.assign(args, hook.updatedArgs);
      if (hook.additionalContext) {
        messages.push({ role: "user", content: `[Hook context] ${hook.additionalContext}` });
      }
    }
    // A CI fix turn's push asks at every level, Turbo included, and a user rule cannot allow it (FU-01, CI-1).
    const pushAsk = pushGateAsks(opts?.pushGate === true, name, args);
    if (
      !chatWorkspaceTool &&
      (pushAsk ||
        (rulePolicy?.decision !== "allow" &&
          opts?.approval !== undefined &&
          needsPhoneApproval(opts.approval, botToolKind(name))))
    ) {
      if (opts?.holdForApproval) {
        // A scheduled run has no one to ask. It stops at this step, and the step does not run.
        heldFor = describeToolCall(name, args);
        steps.push(`${name}: held for approval`);
        return { id: call.id, result: "Held for approval. The run stops here.", failed: false };
      }
      if (!process.env.VITEST) {
        void runLifecycleHook(
          "PermissionRequest",
          { tool: name, summary: describeToolCall(name, args) },
          workRoot,
        );
      }
      const allowed = approve
        ? await approve(describeToolCall(name, args), detailToolCall(name, args))
        : false;
      if (!allowed) {
        steps.push(`${name}: refused, no approval`);
        opts?.onEvent?.({
          kind: "note",
          text: `${name} needs the user's approval, which was not given.`,
        });
        return { id: call.id, result: "Denied", failed: false };
      }
    }
    if (name === "list_repos") {
      opts?.onEvent?.({ kind: "tool", name: "list_repos", detail: "local repos" });
      result = await execPoolTool(name, args, workRoot);
      steps.push("list_repos");
    } else if (name === "read_file") {
      opts?.onEvent?.({ kind: "tool", name: "read_file", detail: String(args.path || "") });
      const rkey = readCacheKey(args.repo, args.path, args.start, args.count);
      if (seenReads.has(rkey)) {
        result =
          "Already read above (unchanged). Use edit_file / write_file directly instead of re-reading.";
      } else {
        seenReads.add(rkey);
        if (args.path)
          turnReadPaths.add(
            String(args.path).replace(/\\/g, "/").replace(/^\.\//, "").toLowerCase(),
          );
        result = await execPoolTool(name, args, workRoot);
        if (localBudget) {
          result = capReadResultForLocal(
            result,
            Math.min(18_000, Math.max(6_000, Math.floor(localBudget.compactChars * 0.3))),
          );
        }
        if (args.path && !args.repo) recordFileRead(resolve(workRoot, String(args.path)));
      }
      steps.push(`${name}: ${String(args.path || "").slice(0, 120)}`);
    } else if (name === "get_outline") {
      const target = String(args.path || "");
      opts?.onEvent?.({ kind: "tool", name: "get_outline", detail: target });
      result = await outlineLockedFile(target, workRoot);
      steps.push(`get_outline: ${target.slice(0, 120)}`);
    } else if (name === "edit_file") {
      // A call that lost its path is answered with what did arrive. Five rejections that only say "must stay inside the
      // repo" ended a whole turn once, because the model kept fixing a path it believed it had sent.
      const lost = missingPathMessage(name, args, call.function?.arguments);
      if (lost) {
        opts?.onEvent?.({ kind: "result", name: "edit_file", text: lost.slice(0, 300) });
        steps.push(`${name}: arrived without a path`);
        return { id: call.id, result: lost, failed: true };
      }
      const target = String(args.path || "");
      // A control file (the build plan, AGENTS.md, CLAUDE.md) changes only when the brief names it.
      const controlWhy = unnamedControlFileReason(target, prompt);
      if (controlWhy) {
        steps.push(`edit_file: refused, ${target.slice(0, 120)}`);
        return { id: call.id, result: controlWhy, failed: true };
      }
      const write = await writeTargetFor(args.repo, "editing", target);
      if ("refusal" in write) return { id: call.id, result: write.refusal, failed: true };
      const { root: writeRoot, repo: writeRepo } = write;
      const shownFile = writeRepo ? `${writeRepo}/${target}` : target;
      const staleErr =
        writeRoot === workRoot
          ? checkFileGuard(resolve(workRoot, target), { root: workRoot })
          : null;
      if (staleErr) {
        seenReads.clear();
        return { id: call.id, result: staleErr, failed: true };
      }
      if (localProfileActive && !process.env.VITEST && writeRoot === workRoot) {
        const unreadWhy = enforceReadBeforeEdit(target, turnReadPaths);
        if (unreadWhy) {
          steps.push(`edit_file: refused (unread), ${target.slice(0, 100)}`);
          return { id: call.id, result: unreadWhy, failed: true };
        }
      }
      let rawEdits: unknown = (args as Record<string, unknown>).edits;
      if (typeof rawEdits === "string") {
        try {
          rawEdits = JSON.parse(rawEdits);
        } catch {
          rawEdits = null;
        }
      }
      const clipLines = (s: unknown) =>
        String(s ?? "")
          .split(/\r?\n/)
          .filter((_, idx) => idx < 24);
      if (Array.isArray(rawEdits) && rawEdits.length > 0) {
        const pairs = rawEdits.map((e) => ({
          target: String((e as { target?: unknown })?.target ?? ""),
          replacement: String((e as { replacement?: unknown })?.replacement ?? ""),
        }));
        opts?.onEvent?.({
          kind: "edit",
          name: "edit_file",
          file: shownFile,
          mode: "rewrite",
          removed: pairs.flatMap((p) => clipLines(p.target)).slice(0, 24),
          added: pairs.flatMap((p) => clipLines(p.replacement)).slice(0, 24),
          detail: target,
        });
        result = await editLockedFileEdits(target, pairs, writeRoot);
      } else if (
        (args as Record<string, unknown>).startLine != null &&
        (args as Record<string, unknown>).endLine != null
      ) {
        opts?.onEvent?.({
          kind: "edit",
          name: "edit_file",
          file: shownFile,
          mode: "rewrite",
          removed: [],
          added: clipLines(args.replacement),
          detail: target,
        });
        result = editFileLineRange(
          target,
          Number((args as Record<string, unknown>).startLine),
          Number((args as Record<string, unknown>).endLine),
          String(args.replacement ?? ""),
          writeRoot,
        );
      } else {
        opts?.onEvent?.({
          kind: "edit",
          name: "edit_file",
          file: shownFile,
          mode: "rewrite",
          removed: clipLines(args.target),
          added: clipLines(args.replacement),
          detail: target,
        });
        result = await editLockedFile(
          target,
          String(args.target ?? ""),
          String(args.replacement ?? ""),
          writeRoot,
        );
      }
      failed = result.startsWith("Edit failed:") || result.startsWith("Rejected:");
      // The failure text tells the model to re-read the file, so that re-read must return its text, not "unchanged".
      if (failed && target) forgetReadsOf(seenReads, target, writeRepo);
      if (
        failed &&
        result.startsWith("Edit failed:") &&
        !result.includes("Closest") &&
        target &&
        args.target
      ) {
        result += nearestMatchHint(path.resolve(writeRoot, target), String(args.target));
      }
      if (!failed && target) {
        if (writeRepo) otherRepoEdits.add(`${writeRepo}:${target}`);
        else modifiedPaths.add(target);
        forgetReadsOf(seenReads, target, writeRepo);
        // The model's own edit is now the file's state, so refresh its mtime: its next edit is not called stale.
        if (!writeRepo) recordFileRead(resolve(writeRoot, target));
        // A step snapshot writes into the repo's git store, so it is taken only in the folder this turn works in.
        if (!writeRepo) void captureStepSnapshot(workRoot, steps.length, "edit_file");
      }
      opts?.onEvent?.({ kind: "result", name: "edit_file", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "propose_patch") {
      const diffText = String(args.diff || "");
      const diffLines = diffText.split(/\r?\n/);
      const fileMatch =
        diffLines
          .find((l) => l.startsWith("+++ b/"))
          ?.slice(6)
          .trim() || "patch";
      const removed = diffLines
        .filter((l) => l.startsWith("-") && !l.startsWith("---"))
        .map((l) => l.slice(1))
        .slice(0, 24);
      const added = diffLines
        .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
        .map((l) => l.slice(1))
        .slice(0, 24);
      // A patch that names a control file is refused unless the brief names that file.
      const patchControlWhy =
        diffLines
          .filter((l) => l.startsWith("+++ b/"))
          .map((l) => unnamedControlFileReason(l.slice(6).trim(), prompt))
          .find((why) => why !== null) ?? null;
      if (patchControlWhy) {
        steps.push(`propose_patch: refused, ${fileMatch.slice(0, 120)}`);
        return { id: call.id, result: patchControlWhy, failed: true };
      }
      const patchPaths = diffLines
        .filter((l) => l.startsWith("+++ b/"))
        .map((l) => l.slice(6).trim())
        .filter(Boolean);
      for (const pp of patchPaths) {
        const stalePatchErr = checkFileGuard(resolve(workRoot, pp), { root: workRoot });
        if (stalePatchErr) {
          seenReads.clear();
          return { id: call.id, result: stalePatchErr, failed: true };
        }
        if (localProfileActive && !process.env.VITEST) {
          const unreadPatch = enforceReadBeforeEdit(pp, turnReadPaths);
          if (unreadPatch) return { id: call.id, result: unreadPatch, failed: true };
        }
      }
      opts?.onEvent?.({
        kind: "edit",
        name: "propose_patch",
        file: fileMatch,
        mode: "rewrite",
        removed,
        added,
        detail: fileMatch,
      });
      result = await applyLockedDiff(diffText, workRoot);
      failed = result.startsWith("Patch failed:") || result.startsWith("Rejected:");
      if (!failed) {
        const applied = result.replace(/^Applied\s+/, "").split(/,\s*/);
        for (const p of applied) {
          if (!p) continue;
          modifiedPaths.add(p);
          forgetReadsOf(seenReads, p);
          recordFileRead(resolve(workRoot, p));
        }
        void captureStepSnapshot(workRoot, steps.length, "propose_patch");
      }
      opts?.onEvent?.({ kind: "result", name: "propose_patch", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "write_file") {
      const lost = missingPathMessage(name, args, call.function?.arguments);
      if (lost) {
        opts?.onEvent?.({ kind: "result", name: "write_file", text: lost.slice(0, 300) });
        steps.push(`${name}: arrived without a path`);
        return { id: call.id, result: lost, failed: true };
      }
      const target = String(args.path || "");
      const contentStr = String(args.content ?? "");
      const controlWhy = unnamedControlFileReason(target, prompt);
      if (controlWhy) {
        steps.push(`write_file: refused, ${target.slice(0, 120)}`);
        return { id: call.id, result: controlWhy, failed: true };
      }
      const writeMode = String(args.mode || "") === "append" ? "append" : "overwrite";
      const write = await writeTargetFor(args.repo, "writing", target);
      if ("refusal" in write) return { id: call.id, result: write.refusal, failed: true };
      const { root: writeRoot, repo: writeRepo } = write;
      // write_file may create a file or append to one; it never replaces a file that existed before this run.
      const writeAbs = resolve(writeRoot, target);
      const existedBefore = existsSync(writeAbs);
      const writeWhy = writeFileGuardReason(target, {
        existedBefore: existedBefore && !createdThisRun.has(writeAbs),
        mode: writeMode,
      });
      if (writeWhy) {
        steps.push(`write_file: refused, ${target.slice(0, 120)}`);
        return { id: call.id, result: writeWhy, failed: true };
      }
      opts?.onEvent?.({
        kind: "edit",
        name: "write_file",
        file: writeRepo ? `${writeRepo}/${target}` : target,
        mode: writeMode,
        removed: [],
        added: contentStr.split(/\r?\n/).slice(0, 24),
        detail: target,
      });
      result = await writeLockedFile(target, contentStr, writeRoot, writeMode);
      failed = result.startsWith("Write failed:") || result.startsWith("Rejected:");
      if (!failed && target) {
        if (writeRepo) otherRepoEdits.add(`${writeRepo}:${target}`);
        else modifiedPaths.add(target);
        forgetReadsOf(seenReads, target, writeRepo);
        if (!existedBefore) createdThisRun.add(writeAbs);
        if (!writeRepo) recordFileRead(writeAbs);
        if (!writeRepo) void captureStepSnapshot(writeRoot, steps.length, "edit_file");
      }
      opts?.onEvent?.({ kind: "result", name: "write_file", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "delete_file") {
      const target = String(args.path || "");
      const write = await writeTargetFor(args.repo, "deleting", target);
      if ("refusal" in write) return { id: call.id, result: write.refusal, failed: true };
      const { root: writeRoot, repo: writeRepo } = write;
      // A deletion is allowed for a file this run created, or for a file no git repo or source name protects.
      const delAbs = resolve(writeRoot, target);
      const deleteWhy = deleteFileGuardReason(target, {
        createdThisRun:
          createdThisRun.has(delAbs) ||
          !(await protectedNames(writeRoot)).has(path.basename(target).toLowerCase()),
      });
      if (deleteWhy) {
        steps.push(`delete_file: refused, ${target.slice(0, 120)}`);
        return { id: call.id, result: deleteWhy, failed: true };
      }
      opts?.onEvent?.({
        kind: "edit",
        name: "delete_file",
        file: writeRepo ? `${writeRepo}/${target}` : target,
        mode: "purge",
        removed: target ? [target] : [],
        added: [],
        detail: target,
      });
      result = await deleteLockedFile(target, writeRoot);
      failed = result.startsWith("Delete failed:") || result.startsWith("Rejected:");
      if (!failed && target) forgetReadsOf(seenReads, target, writeRepo);
      opts?.onEvent?.({ kind: "result", name: "delete_file", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "list_files") {
      const detail = String(args.path || ".");
      opts?.onEvent?.({ kind: "tool", name: "list_files", detail });
      const { resolveCatalogRepo } = await import("./cross-repo.js");
      const targetRepo = await resolveCatalogRepo(
        args.repo ? String(args.repo) : undefined,
        workRoot,
      );
      result = targetRepo.error
        ? targetRepo.error
        : await listLockedFiles(detail, args.pattern, targetRepo.root);
      steps.push(`${name}: ${detail}`);
    } else if (name === "grep_search") {
      const q = String(args.query || "");
      opts?.onEvent?.({ kind: "tool", name: "grep_search", detail: q });
      const { resolveCatalogRepo } = await import("./cross-repo.js");
      const targetRepo = await resolveCatalogRepo(
        args.repo ? String(args.repo) : undefined,
        workRoot,
      );
      result = targetRepo.error
        ? targetRepo.error
        : await grepLockedFiles(q, args.path, targetRepo.root);
      steps.push(`${name}: ${q.slice(0, 80)}`);
    } else if (name === "find_symbol") {
      const q = String(args.query || "");
      opts?.onEvent?.({ kind: "tool", name: "find_symbol", detail: q });
      result = await findSymbolInRepo(q, workRoot);
      steps.push(`${name}: ${q.slice(0, 80)}`);
    } else if (name === "find_references") {
      const sym = String(args.symbol || "");
      opts?.onEvent?.({ kind: "tool", name: "find_references", detail: sym });
      result = await findReferencesInRepo(sym, args.path, workRoot);
      steps.push(`${name}: ${sym.slice(0, 80)}`);
    } else if (name === "inspect_document") {
      const p = String(args.path || "");
      const cmp = args.comparePath ? String(args.comparePath) : undefined;
      opts?.onEvent?.({ kind: "tool", name: "inspect_document", detail: p });
      result = await inspectDocumentTool(p, cmp, workRoot);
      steps.push(`inspect_document: ${p}`);
    } else if (name === "atomic_edit") {
      let ops = (args as Record<string, unknown>).edits;
      if (typeof ops === "string") {
        try {
          ops = JSON.parse(ops);
        } catch {
          ops = [];
        }
      }
      const opList = Array.isArray(ops) ? (ops as AtomicFileOp[]) : [];
      const opPaths = [...new Set(opList.map((o) => o.path).filter(Boolean))];
      for (const opPath of opPaths) {
        const ctrlWhy = unnamedControlFileReason(opPath, prompt);
        if (ctrlWhy) return { id: call.id, result: ctrlWhy, failed: true };
        const guardErr = checkFileGuard(resolve(workRoot, opPath), { root: workRoot });
        if (guardErr) {
          seenReads.clear();
          return { id: call.id, result: guardErr, failed: true };
        }
        if (localProfileActive && !process.env.VITEST) {
          const unreadWhy = enforceReadBeforeEdit(opPath, turnReadPaths);
          if (unreadWhy) return { id: call.id, result: unreadWhy, failed: true };
        }
      }
      const filesSummary = opPaths.join(", ");
      opts?.onEvent?.({
        kind: "edit",
        name: "atomic_edit",
        file: filesSummary || "atomic_edit",
        mode: "rewrite",
        removed: opList
          .flatMap((o) => String(o.target ?? "").split(/\r?\n/))
          .filter(Boolean)
          .slice(0, 24),
        added: opList
          .flatMap((o) => String(o.replacement ?? "").split(/\r?\n/))
          .filter(Boolean)
          .slice(0, 24),
        detail: filesSummary || `${opList.length} ops`,
      });
      const res = await atomicCrossFileEdit(opList, workRoot);
      result = res.message;
      failed = !res.ok;
      if (res.ok) {
        for (const opPath of opPaths) {
          modifiedPaths.add(opPath);
          recordFileRead(resolve(workRoot, opPath));
        }
        void captureStepSnapshot(workRoot, steps.length, "atomic_edit");
      }
      steps.push(`atomic_edit: ${res.ok ? "ok" : "rollback"}`);
    } else if (name === "ast_rewrite") {
      const astPath = String(args.path || "");
      const astCtrlWhy = astPath ? unnamedControlFileReason(astPath, prompt) : null;
      if (astCtrlWhy) return { id: call.id, result: astCtrlWhy, failed: true };
      if (astPath) {
        const astGuardErr = checkFileGuard(resolve(workRoot, astPath), { root: workRoot });
        if (astGuardErr) {
          seenReads.clear();
          return { id: call.id, result: astGuardErr, failed: true };
        }
        if (localProfileActive && !process.env.VITEST) {
          const unreadAst = enforceReadBeforeEdit(astPath, turnReadPaths);
          if (unreadAst) return { id: call.id, result: unreadAst, failed: true };
        }
      }
      const applyAst = String(args.apply) === "true";
      opts?.onEvent?.({ kind: "tool", name: "ast_rewrite", detail: astPath });
      result = await astRewriteTool(
        {
          path: astPath,
          callee: String(args.callee || ""),
          replacement: String(args.replacement || ""),
          apply: applyAst,
        },
        workRoot,
      );
      failed = /^(?:Error|Rejected|Failed)/i.test(result);
      if (!failed && applyAst && astPath) {
        modifiedPaths.add(astPath);
        recordFileRead(resolve(workRoot, astPath));
        void captureStepSnapshot(workRoot, steps.length, "ast_rewrite");
      }
      steps.push(`ast_rewrite: ${astPath}`);
    } else if (name === "git_helper") {
      const action = String(args.action || "conflicts") as
        "commit" | "create_pr" | "create_mr" | "conflicts" | "review_comments";
      opts?.onEvent?.({ kind: "tool", name: "git_helper", detail: action });
      const refusal = gitHelperRefusal(action, allowGitWrite);
      result =
        refusal ??
        (await runGitHelper(
          action,
          args as unknown as {
            message?: string;
            title?: string;
            body?: string;
            files?: string[];
            targetBranch?: string;
          },
          workRoot,
        ).catch((e) => `git_helper failed: ${e instanceof Error ? e.message : String(e)}`));
      steps.push(`git_helper: ${action}`);
    } else if (name === "lsp_symbol") {
      const lspArgs = args as unknown as LspInput;
      opts?.onEvent?.({
        kind: "tool",
        name: "lsp_symbol",
        detail: `${lspArgs.action} ${lspArgs.path}:${lspArgs.line}`,
      });
      result = await runLspTool(lspArgs, workRoot);
      steps.push(`lsp_symbol: ${lspArgs.action} ${lspArgs.path}`);
    } else if (name === "generate_image") {
      const rawPrompt = String(args.prompt || "");
      const useCase = String((args as Record<string, unknown>).useCase || "general");
      const style =
        useCase === "logo" ? "logo-vector" : useCase === "app-design" ? "ui-mockup" : undefined;
      const enhancedPrompt = enhanceImagePrompt(rawPrompt, style);
      const route = detectTypographyRoute(enhancedPrompt);
      opts?.onEvent?.({
        kind: "tool",
        name: "generate_image",
        detail: `${route.recommendedModel || "auto"}: ${rawPrompt.slice(0, 80)}`,
      });
      result = await runGenerateImageTool(
        { ...args, prompt: enhancedPrompt },
        { ownerId: opts?.chatKey || "code-chat" },
      );
      steps.push(`generate_image: ${rawPrompt.slice(0, 60)}`);
    } else if (name === "notebook_edit") {
      const nbArgs = args as unknown as NotebookInput;
      opts?.onEvent?.({
        kind: "tool",
        name: "notebook_edit",
        detail: `${nbArgs.action} ${nbArgs.path}`,
      });
      result = await runNotebookToolAsync(nbArgs, workRoot);
      steps.push(`notebook_edit: ${nbArgs.action} ${nbArgs.path}`);
    } else if (name === "semantic_search") {
      const q = String(args.query || "");
      opts?.onEvent?.({ kind: "tool", name: "semantic_search", detail: q });
      result = await semanticCodeSearchHybrid(q, workRoot);
      steps.push(`${name}: ${q.slice(0, 80)}`);
    } else if (name === "load_skill") {
      const sname = String(args.name || "");
      opts?.onEvent?.({ kind: "tool", name: "load_skill", detail: sname });
      result = loadSkillContent(sname, workRoot);
      steps.push(`load_skill: ${sname}`);
    } else if (name === "save_skill") {
      const sname = String(args.name || "");
      const sdesc = String(args.description || "Custom skill");
      const sbody = String(args.instructions || "");
      opts?.onEvent?.({ kind: "tool", name: "save_skill", detail: sname });
      const saved = saveSkillPackage(sname, sdesc, sbody);
      result = `Saved skill "${saved.name}" at ${saved.path}`;
      steps.push(`save_skill: ${saved.name}`);
    } else if (name === "browser_action") {
      const bArgs = args as unknown as BrowserActionInput;
      opts?.onEvent?.({
        kind: "tool",
        name: "browser_action",
        detail: `${bArgs.action} ${bArgs.url || bArgs.selector || ""}`,
      });
      // A page the agent opens must be on the repo's network allowlist, the list commands follow (A-095).
      const pageDenial =
        (bArgs.action === "navigate" || bArgs.action === "verify_ui") && bArgs.url
          ? browserUrlDenial(String(bArgs.url), workRoot)
          : null;
      result = pageDenial ? `Denied: ${pageDenial}` : await runBrowserAction(bArgs);
      if (!pageDenial) {
        const jsonMatch = /"screenshotPath"\s*:\s*"([^"]+)"/.exec(result);
        const pathMatch = /:\s*([^\r\n"]+\.png)\s*$/i.exec(result);
        const shot = jsonMatch?.[1]?.replace(/\\\\/g, "\\") || pathMatch?.[1];
        if (shot) lastScreenshotPath = shot;
      }
      steps.push(`browser_action: ${bArgs.action}`);
    } else if (name === "device_action") {
      const dArgs = args as unknown as {
        action: NodeActionKind;
        url?: string;
        text?: string;
        selector?: string;
        target?: "android" | "desktop" | "any";
      };
      opts?.onEvent?.({ kind: "tool", name: "device_action", detail: dArgs.action });
      const res = await requestNodeAction(dArgs);
      result = res.ok ? res.data || "Done" : `Device action failed: ${res.error || "unavailable"}`;
      failed = !res.ok;
      steps.push(`device_action: ${dArgs.action}`);
    } else if (name === "mcp_list") {
      opts?.onEvent?.({ kind: "tool", name: "mcp_list", detail: "MCP servers" });
      result = await listMcpTools(workRoot);
      steps.push("mcp_list");
    } else if (name === "mcp_call") {
      const srv = String(args.server || "");
      const tool = String(args.tool || "");
      const toolArgs = (args as unknown as { arguments?: Record<string, unknown> }).arguments ?? {};
      opts?.onEvent?.({ kind: "tool", name: "mcp_call", detail: `${srv}.${tool}` });
      result = await callMcpTool(srv, tool, toolArgs, workRoot);
      opts?.onEvent?.({ kind: "result", name: "mcp_call", text: result.slice(0, 300) });
      steps.push(`mcp_call: ${srv}.${tool}`);
    } else if (name === "web_search") {
      const q = String(args.query || "");
      opts?.onEvent?.({ kind: "tool", name: "web_search", detail: q });
      result = await webSearchDocs(q);
      steps.push(`${name}: ${q.slice(0, 80)}`);
    } else if (name === "web_fetch") {
      const u = String(args.url || "");
      opts?.onEvent?.({ kind: "tool", name: "web_fetch", detail: u });
      result = await webFetchUrl(u);
      steps.push(`${name}: ${u.slice(0, 80)}`);
    } else if (name === "save_memory") {
      const note = String(args.note || "");
      // A chat bot's note is its own. Any other turn writes the repo's shared memory, as before.
      result = opts?.botMemoryId
        ? appendBotMemory(opts.botMemoryId, note)
        : appendRepoMemory(note, workRoot);
      opts?.onEvent?.({ kind: "note", text: result });
      steps.push(`save_memory: ${note.slice(0, 80)}`);
    } else if (botTools && BOT_TOOL_NAMES.has(name)) {
      const target = String(args.bot ?? args.kind ?? "");
      opts?.onEvent?.({ kind: "tool", name, detail: target });
      result = await holdTurn(() =>
        runBotToolCall(name, args as unknown as Record<string, unknown>, botTools),
      );
      steps.push(`${name}: ${target.slice(0, 80)}`);
    } else if (pmMode && LEDGER_TOOL_NAMES.has(name)) {
      const target = String(args.ledgerId ?? args.assigneeBotId ?? args.bot ?? "");
      opts?.onEvent?.({ kind: "tool", name, detail: target });
      result = await holdTurn(() =>
        execLedgerTool(name, args as unknown as Record<string, unknown>, {
          pmApproval: opts?.approval,
          callerBotId: opts?.botMemoryId,
          ...(botTools
            ? {
                bots: botTools.listBots(),
                chain: botTools.chain,
                budget: botTools.budget,
                askPeer: async (peerBot, message) => {
                  const res = await botTools.ask(peerBot, message, [...botTools.chain, peerBot.id]);
                  return res.text.slice(0, 4000);
                },
              }
            : {}),
        }),
      );
      steps.push(`${name}: ${target.slice(0, 80)}`);
    } else if (name === "update_plan") {
      const rawSteps = (args as unknown as { steps?: Array<{ title: string; status: string }> })
        .steps;
      const planSteps = Array.isArray(rawSteps) ? rawSteps.slice(0, 12) : [];
      latestPlanSteps = planSteps;
      opts?.onEvent?.({ kind: "plan", steps: planSteps });
      result = `Plan updated (${planSteps.length} steps).`;
      steps.push(`update_plan: ${planSteps.length} steps`);
    } else if (name === "propose_command") {
      const cmdStr = String(args.command || "");
      const policy = await guardCommand(cmdStr);
      if (policy.decision === "deny") {
        result = `Rejected: ${policy.reason || "Command blocked by policy."}`;
        failed = true;
        steps.push(`propose_command (blocked): ${cmdStr.slice(0, 60)}`);
      } else {
        const hook = await runLifecycleHook(
          "PreToolUse",
          { tool: name, command: cmdStr },
          workRoot,
        );
        if (hook.blocked) {
          result = `Blocked by PreToolUse hook: ${hook.message || "policy"}`;
          failed = true;
        } else {
          const summary = `Run ${cmdStr}`;
          opts?.onEvent?.({ kind: "tool", name: "propose_command", detail: cmdStr });
          const allowed =
            policy.decision === "allow" || opts?.approval !== undefined || opts?.turbo
              ? true
              : approve
                ? await approve(summary, detailToolCall(name, args))
                : false;
          result = !allowed
            ? "Denied"
            : await runLockedCommand(cmdStr, workRoot, {
                turbo: opts?.turbo,
                allowWorktree: isWorktree,
                sandbox: Boolean((args as Record<string, unknown>).sandbox) || isWorktree,
                maxMemoryMb: Math.max(
                  2_048,
                  Math.min(12_288, Math.floor((os.totalmem() / 1_048_576) * 0.4)),
                ),
                timeoutMs:
                  /\b(?:tauri\s+build|cargo\s+build\s+--release|bundleRelease|assembleRelease|packageDistribution|electron-builder|(?:npm|pnpm|yarn)\s+(?:run\s+)?build)\b/i.test(
                    cmdStr,
                  )
                    ? 600_000
                    : /\b(?:gradle|gradlew|cargo|tauri|jpackage|msiexec)\b/i.test(cmdStr)
                      ? 360_000
                      : 90_000,
                signal: controller.signal,
                onOutputChunk: (chunk) => {
                  const clean = redactDiagnostic(chunk.trim(), os.homedir());
                  if (clean)
                    opts?.onEvent?.({
                      kind: "result",
                      name: "propose_command",
                      text: clean.slice(0, 1000),
                      append: true,
                    });
                },
              });
          failed = result.startsWith("Command failed:");
          if (allowed) {
            // A command may have rewritten any file, a build log most of all, so reading one again must run.
            seenReads.clear();
            const postHook = await runLifecycleHook(
              "PostToolUse",
              { tool: name, command: cmdStr, failed, output: result.slice(0, 1000) },
              workRoot,
            );
            if (typeof postHook.updatedOutput === "string") result = postHook.updatedOutput;
            if (postHook.additionalContext)
              result = `${result}\n[Hook context] ${postHook.additionalContext}`;
          }
        }
      }
      if (countsAsVerification(cmdStr, result, failed)) ranVerifyCmd = true;
      opts?.onEvent?.({
        kind: "result",
        name: "propose_command",
        text: redactDiagnostic(result, os.homedir()).slice(0, 300),
      });
      steps.push(
        `${name}: ${redactDiagnostic(cmdStr, os.homedir()).slice(0, 90)} -> ${redactDiagnostic(result.split("\n")[0] || "", os.homedir()).slice(0, 90)}`,
      );
    } else if (name === "shell_session") {
      const act = String(args.action || "");
      const sid = shellSessionIdFromArgs(args as Record<string, unknown>);
      // The other tools tell the stream what they are doing. A session call said nothing, so the owner's phone and the run
      // monitor could not see that a program had been started or why its output could not be read.
      opts?.onEvent?.({
        kind: "tool",
        name: "shell_session",
        detail:
          act === "start"
            ? `start: ${String(args.command || "").slice(0, 200)}`
            : `${act} ${sid}`.trim(),
      });
      if (act === "start") {
        const cmd = String(args.command || "");
        const pol = await guardCommand(cmd);
        if (pol.decision === "deny") {
          result = `Rejected: ${pol.reason}`;
          failed = true;
        } else {
          // A background program may rewrite files, so reads made before it started are no longer current.
          seenReads.clear();
          const started = startShellSession(cmd, workRoot);
          result = `Started shell session ${started.id} (pid ${started.pid ?? "?"}). Pass sessionId "${started.id}" to read, send_input, watch or kill it.`;
        }
      } else if (act === "read") {
        result = readShellSession(sid);
      } else if (act === "send_input") {
        seenReads.clear();
        result = sendShellInput(sid, String((args as Record<string, unknown>).input ?? ""));
      } else if (act === "kill") {
        result = killShellSession(sid);
      } else if (act === "list") {
        result = listShellSessions();
      } else if (act === "watch") {
        const pattern = String((args as Record<string, unknown>).pattern ?? "");
        const watched = watchShellSession(sid, pattern);
        result = watched.ok
          ? `Watching ${sid} for "${pattern.trim()}". Each new output line that holds it goes to the owner's phone.`
          : `Rejected: ${watched.reason}`;
        failed = !watched.ok;
      } else {
        result = "Rejected: unknown shell_session action.";
      }
      opts?.onEvent?.({ kind: "result", name: "shell_session", text: result.slice(0, 300) });
      steps.push(`shell_session: ${act}`);
    } else if (name === "subagent_status") {
      const id = String(args.id ?? "");
      const worker = backgroundSubagentStatus(id);
      if (!worker) {
        result = `Rejected: no background subagent with the id ${id}.`;
        failed = true;
      } else if (worker.status === "running") {
        result = `${worker.id} (${worker.role}) is still running. Check again later.`;
      } else if (worker.status === "error") {
        result = `${worker.id} (${worker.role}) failed: ${worker.output}`;
        failed = true;
      } else {
        result = `${worker.id} (${worker.role}) finished:\n${worker.output}`;
      }
      steps.push(`subagent_status: ${id}`);
    } else if (name === "spawn_subagents") {
      if (depth > 0) {
        result = "Rejected: subagents cannot recursively spawn more subagents.";
      } else {
        const parsed = args as unknown as {
          worktree?: boolean;
          background?: boolean;
          tasks?: Array<{ role?: string; prompt?: string; model?: string; worktree?: boolean }>;
        };
        const tasks = Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, 4) : [];
        if (!tasks.length) {
          result = "Rejected: provide 1 to 4 tasks with { role, prompt }.";
        } else {
          const roles = tasks
            .map((t, i) => resolveSubagentRole(t.role, i, workRoot).label)
            .join(", ");
          opts?.onEvent?.({
            kind: "note",
            text: `Launching ${tasks.length} parallel subagent${tasks.length === 1 ? "" : "s"}: ${roles}`,
          });
          const addUsage = (u: { inputTokens: number; outputTokens: number; costUsd: number }) => {
            usage.inputTokens += u.inputTokens;
            usage.outputTokens += u.outputTokens;
            usage.costUsd = Math.round((usage.costUsd + u.costUsd) * 10000) / 10000;
          };
          const peerBus: Array<{ from: string; to: string; text: string; at: number }> = [];
          // One worker's run. A background worker's usage is not added to this turn, which has ended by the time it finishes.
          const runWorker = async (
            t: { role?: string; prompt?: string; model?: string; worktree?: boolean },
            i: number,
            counted: boolean,
          ): Promise<string> => {
            const spec = resolveSubagentRole(t.role, i, workRoot);
            const role = spec.label;
            const subPrompt = `Role: ${role}${spec.guide ? ` (${spec.guide})` : ""}\n\n${String(t.prompt || "")}`;
            const useWt = Boolean(t.worktree ?? parsed.worktree);
            // A worker works in the same folder as the turn that started it, unless it has its own worktree.
            const execSub = async (subCwd?: string) =>
              runPoolTurn(subPrompt, t.model || modelRef.canonical, {
                turbo: opts?.turbo,
                depth: depth + 1,
                approval: opts?.approval,
                cwd: subCwd ?? workRoot,
                readOnly: spec.readOnly,
                peerBus,
                peerRole: role,
                onApproval: approve,
                onEvent: (ev) => {
                  if (ev.kind === "tool" || ev.kind === "edit") {
                    opts?.onEvent?.({ ...ev, detail: `[${role}] ${String(ev.detail || "")}` });
                  }
                },
              });
            if (!process.env.VITEST) {
              void runLifecycleHook("SubagentStart", { role, worktree: useWt }, workRoot);
            }
            try {
              if (useWt) {
                const wt = await withTempWorktree((wtPath) => execSub(wtPath), workRoot);
                if (counted) addUsage(wt.result.usage);
                opts?.onEvent?.({
                  kind: "note",
                  text: `Subagent [${role}] finished (${wt.result.steps.length} steps, isolated worktree)`,
                });
                const diffPart = wt.diff ? `\n\`\`\`diff\n${wt.diff}\n\`\`\`` : "";
                return `### Subagent: ${role} (${wt.result.model}, isolated worktree)\n${wt.result.text}${diffPart}`;
              }
              const sub = await execSub(undefined);
              if (counted) addUsage(sub.usage);
              return `### Subagent: ${role} (${sub.model})\n${sub.text}`;
            } catch (err) {
              return `### Subagent: ${role} (error)\n${err instanceof Error ? err.message : String(err)}`;
            } finally {
              if (!process.env.VITEST) {
                void runLifecycleHook("SubagentStop", { role, worktree: useWt }, workRoot);
              }
            }
          };
          if (parsed.background === true) {
            // The workers run on after this turn returns. Each id is checked with subagent_status (A-043).
            const ids = tasks.map((t, i) => {
              const role = resolveSubagentRole(t.role, i, workRoot).label;
              return `${startBackgroundSubagent(role, () => runWorker(t, i, false))} (${role})`;
            });
            result = `Started ${tasks.length} background subagent${tasks.length === 1 ? "" : "s"}: ${ids.join(", ")}. This turn does not wait for them. Check one with subagent_status and its id.`;
          } else {
            const reports = await Promise.all(tasks.map((t, i) => runWorker(t, i, true)));
            result = reports.join("\n\n");
            opts?.onEvent?.({
              kind: "result",
              name: "spawn_subagents",
              text: `Completed ${tasks.length} parallel subagents (${roles}).`,
            });
          }
          steps.push(`spawn_subagents: ${roles}`);
        }
      }
    } else if (name === "subagent_message") {
      const bus = opts?.peerBus;
      const myRole = opts?.peerRole || "Coordinator";
      const act = String(args.action || "read");
      if (!bus) {
        result = "No active subagent peer bus for this turn.";
      } else if (act === "send") {
        const to = String(args.to || "all").trim() || "all";
        const text = String(args.text || "").trim();
        if (!text) result = "Rejected: text required.";
        else {
          bus.push({ from: myRole, to, text, at: Date.now() });
          result = `Sent message to ${to}.`;
        }
      } else {
        const mine = bus.filter(
          (m) => m.to.toLowerCase() === "all" || m.to.toLowerCase() === myRole.toLowerCase(),
        );
        result = mine.length
          ? mine.map((m) => `[${m.from} -> ${m.to}] ${m.text}`).join("\n")
          : "No messages.";
      }
      steps.push(`subagent_message: ${act}`);
    } else {
      opts?.onEvent?.({ kind: "tool", name, detail: String(args.path || "") });
      result = await execPoolTool(name, args, workRoot);
      steps.push(`${name}: ${String(args.path || "").slice(0, 120)}`);
    }
    if (ruled) {
      const postHook = await runLifecycleHook(
        "PostToolUse",
        { tool: name, target: toolRuleTarget(name, args), failed, output: result.slice(0, 1000) },
        workRoot,
      );
      if (typeof postHook.updatedOutput === "string") result = postHook.updatedOutput;
      if (postHook.additionalContext)
        result = `${result}\n[Hook context] ${postHook.additionalContext}`;
    }
    return { id: call.id, result, failed };
  };

  // A turn with a limit is stopped by this watch. The run then reports itself as cancelled.
  const stopCapWatch = opts?.turnLimit
    ? watchTurnLimit(opts.turnLimit.clock, opts.turnLimit.limitMs, () => controller.abort())
    : undefined;
  const turnCheckpoint =
    !opts?.readOnly && !opts?.chatOnly && depth === 0 && workRoot && !process.env.VITEST
      ? await createTurnCheckpoint(
          workRoot,
          opts?.inflightId || `${String(opts?.chatKey || "main")}-${Date.now()}`,
        ).catch(() => null)
      : null;
  if (!skipRepo && depth === 0 && workRoot && !process.env.VITEST) {
    void runLifecycleHook("SessionStart", { model, chatKey: opts?.chatKey ?? "main" }, workRoot);
    const submitHook = await runLifecycleHook("UserPromptSubmit", { prompt: ask }, workRoot);
    if (submitHook.blocked) {
      return {
        text: `Blocked by UserPromptSubmit hook: ${submitHook.message || "policy"}`,
        model,
        stopReason: "hook_blocked",
        steps,
        usage,
      };
    }
    if (submitHook.additionalContext) {
      messages.push({
        role: "user",
        content: `[UserPromptSubmit hook] ${submitHook.additionalContext}`,
      });
    }
  }
  const traceSpan =
    depth === 0 && !process.env.VITEST
      ? startTraceSpan("pool.turn", {
          model,
          readOnly: Boolean(opts?.readOnly),
          chatOnly: Boolean(opts?.chatOnly),
        })
      : null;
  try {
    for (let step = 0; step < maxSteps; step += 1) {
      if (depth === 0) {
        saveInflightRun({
          id: opts?.inflightId || String(opts?.chatKey || "main"),
          chatKey: String(opts?.chatKey || "main"),
          repoPath: workRoot,
          prompt: prompt.slice(0, 1200),
          stepsCompleted: steps.slice(-20),
          updatedAt: new Date().toISOString(),
        });
      }
      if (controller.signal.aborted) {
        return { text: "Stopped.", model: lastModel, stopReason: "cancelled", steps, usage };
      }
      while (runState.steerQueue.length) {
        const steer = runState.steerQueue.shift()!;
        opts?.onEvent?.({ kind: "note", text: `Steered: ${steer.slice(0, 120)}` });
        messages.push({ role: "user", content: steer });
      }
      const keepTailForSummary = localBudget ? localBudget.keepTail : 14;
      const rawMiddleText =
        messages.length > keepTailForSummary + 3
          ? messages
              .slice(2, Math.max(2, messages.length - keepTailForSummary))
              .map((m) =>
                typeof m.content === "string" ? `${m.role}: ${m.content.slice(0, 400)}` : "",
              )
              .filter(Boolean)
              .join("\n")
              .slice(0, 12_000)
          : "";
      if (!process.env.VITEST) {
        void runLifecycleHook("PreCompact", { messageCount: messages.length }, workRoot);
      }
      if (fitWindow()) {
        const compactedNode = messages[2];
        if (compactedNode && typeof compactedNode.content === "string") {
          const sidecarNote = await summarizeWithSidecar({
            base,
            key,
            models: status.models.map((id) => ({ id })),
            text: rawMiddleText || compactedNode.content,
            excludeModel: model,
          });
          if (sidecarNote)
            compactedNode.content = `${compactedNode.content}\n\nSidecar summary:\n${sidecarNote}`;
        }
      }
      if (condensationTripped) {
        const msg =
          "Stopped: local context compaction failed to shrink the prompt twice in a row. Start a fresh chat or reduce attached/workspace files.";
        logPoolFailure("compaction_loop", "guardian_stop", msg, msg);
        return {
          text: msg,
          model: lastModel,
          stopReason: "guardian_stop",
          steps,
          usage,
        };
      }
      let res!: Awaited<ReturnType<typeof callModel>>;
      const thinkThisStep = isLocal
        ? shouldThinkForLocalTurn({
            budget: localBudget,
            prompt: ask,
            chatOnly: Boolean(opts?.chatOnly),
            allFileToolsOmitted,
            step,
          })
        : undefined;
      try {
        res = await callModel({
          base,
          key,
          model,
          messages,
          tools: allFileToolsOmitted ? false : tools,
          chatOnly: opts?.chatOnly,
          chatToolBudget: opts?.chatToolBudget,
          scopedPrompt: prompt,
          extraTools,
          omitTools,
          localBudget: localBudget ?? undefined,
          think: thinkThisStep,
          disableStrictTools,
          reasoningEffort: isLocal ? undefined : readLoopEscalated ? "high" : "medium",
          abortSignal: controller.signal,
          onDelta,
        });
      } catch (err) {
        if (err instanceof PoolStreamTimeoutError && err.preToken && !controller.signal.aborted) {
          const stronger = pickEscalationModel(model, status.models, triedModels);
          if (stronger) {
            opts?.onEvent?.({
              kind: "note",
              text: `${model} stalled before first token; failing over to ${stronger}.`,
            });
            opts?.onEvent?.({ kind: "start", model: stronger });
            model = stronger;
            triedModels.add(stronger);
            step -= 1;
            continue;
          }
          if (canRetryPreToken(preTokenRetriesInARow)) {
            preTokenRetriesInARow += 1;
            opts?.onEvent?.({
              kind: "note",
              text: preTokenRetryNote(model, preTokenRetriesInARow),
            });
            step -= 1;
            continue;
          }
        }
        throw err;
      }
      preTokenRetriesInARow = 0;
      if (
        !res.ok &&
        res.status === 400 &&
        tools &&
        isLocal &&
        !disableStrictTools &&
        !outOfTokens(res.errorText)
      ) {
        // Graduated 400 recovery: first drop schema tightening while keeping tools active (#162).
        disableStrictTools = true;
        const why400 = redact(res.errorText).replace(/\s+/g, " ").slice(0, 120);
        opts?.onEvent?.({
          kind: "note",
          text: `${model} rejected tightened tool schemas (400${why400 ? `: ${why400}` : ""}); retrying with standard tool definitions.`,
        });
        res = await callModel({
          base,
          key,
          model,
          messages,
          tools: true,
          chatOnly: opts?.chatOnly,
          scopedPrompt: prompt,
          extraTools,
          omitTools,
          localBudget: localBudget ?? undefined,
          think: thinkThisStep,
          disableStrictTools: true,
          abortSignal: controller.signal,
          onDelta,
        });
      }
      if (!res.ok && res.status === 400 && tools && !outOfTokens(res.errorText)) {
        tools = false;
        res = await callModel({
          base,
          key,
          model,
          messages,
          tools: false,
          chatOnly: opts?.chatOnly,
          scopedPrompt: prompt,
          extraTools,
          omitTools,
          localBudget: localBudget ?? undefined,
          abortSignal: controller.signal,
          onDelta,
        });
      }
      if (!res.ok && res.status === 400 && opts?.images?.length && step === 0) {
        messages[messages.length - 1] = { role: "user", content: prompt };
        imageNote = "This model does not accept images.";
        res = await callModel({
          base,
          key,
          model,
          messages,
          tools,
          chatOnly: opts?.chatOnly,
          scopedPrompt: prompt,
          extraTools,
          omitTools,
          localBudget: localBudget ?? undefined,
          disableStrictTools,
          abortSignal: controller.signal,
          onDelta,
        });
      }
      if (!res.ok) {
        // The body is kept longer than the message shows, so the thread and the log can show what the proxy said.
        const body = redact(res.errorText).slice(0, 600);
        const detail = body.slice(0, 240);
        // Local models have no spend/quota limits; if context length is exceeded, first elide oversized
        // tool results (handles short 1-2 giant-read turns too!), then trim older history preserving task & tool pairs.
        if (isLocal && outOfTokens(detail) && xmlToolRetries < 2) {
          const elided = elideOldToolResults(
            messages as Parameters<typeof elideOldToolResults>[0],
            {
              triggerChars: 0,
              targetChars: Math.max(2_000, Math.floor((localBudget?.targetChars ?? 8_000) * 0.5)),
              keepRecent: 0,
              keepChars: 600,
            },
          );
          const trimmed =
            elided === 0 &&
            safeTrimForOverflow(messages as Parameters<typeof safeTrimForOverflow>[0], 4);
          if (elided > 0 || trimmed) {
            xmlToolRetries += 1;
            seenReads.clear();
            opts?.onEvent?.({
              kind: "note",
              text: `${model} context window full; ${elided > 0 ? `shortened ${elided} oversized tool result(s)` : "trimmed older history"} safely and continuing locally.`,
            });
            step -= 1;
            continue;
          }
        }
        // Ollama's server-side XML tool parser can return 400/500/502 when a local model emits malformed <function>/<parameter> tags.
        if (
          isOllama &&
          (res.status === 400 || res.status === 500 || res.status === 502) &&
          /xml syntax error|element <function>|<\/parameter>|invalid.*tool|tool.*parse/i.test(
            body,
          ) &&
          xmlToolRetries < 2
        ) {
          xmlToolRetries += 1;
          opts?.onEvent?.({
            kind: "note",
            text: `${model} emitted malformed tool-call XML (${res.status}); retrying cleanly.`,
          });
          messages.push({
            role: "user",
            content:
              "Your last tool call failed XML parsing on the local runner. Emit one valid JSON tool call with properly escaped arguments, or reply in plain text if you are done.",
          });
          step -= 1;
          continue;
        }
        const message = isLocal
          ? `Local ${modelRef.provider} error (${res.status}): ${detail}`
          : `LiteLLM pool error (${res.status}): ${detail}`;
        const quota = isLocal ? null : classifyQuotaText(detail, String(res.status));
        if (quota) throw new QuotaLimitError(quota.kind, message, steps.length, quota.retryAt);
        throw new PoolHttpError(res.status, message, body);
      }
      const stepCost = isLocal ? 0 : res.costUsd > 0 ? res.costUsd : 0;
      recordSpend({
        usd: stepCost,
        tokens: res.inputTokens + res.outputTokens,
        model: res.model || model,
      });
      usage.inputTokens += res.inputTokens;
      usage.outputTokens += res.outputTokens;
      if (res.cacheReadTokens) {
        usage.cacheReadTokens = (usage.cacheReadTokens ?? 0) + res.cacheReadTokens;
      }
      if (res.cacheWriteTokens) {
        usage.cacheWriteTokens = (usage.cacheWriteTokens ?? 0) + res.cacheWriteTokens;
      }
      if (res.reasoningTokens) {
        usage.reasoningTokens = (usage.reasoningTokens ?? 0) + res.reasoningTokens;
      }
      usage.costUsd = Math.round((usage.costUsd + stepCost) * 10000) / 10000;
      lastModel = res.model || model;
      let calls = res.toolCalls;
      let replyContent = res.content;
      if (!calls.length && replyContent) {
        const parsed = parseTextToolCalls(replyContent);
        if (parsed.calls.length) {
          calls = parsed.calls;
          replyContent = parsed.stripped;
        }
      }
      if (!calls.length && res.reasoningContent) {
        const parsedReasoning = parseTextToolCalls(res.reasoningContent);
        if (parsedReasoning.calls.length) {
          calls = parsedReasoning.calls;
        }
      }
      if (!calls.length) {
        const goalTurn = Boolean(opts?.goal) && !opts?.chatOnly;
        const verifyBudget = goalTurn ? GOAL_VERIFY_ROUNDS : 1;
        const preCtx = {
          prompt,
          ask,
          rawContent: res.content,
          replyContent,
          lastModel,
          workRoot,
          step,
          maxSteps,
          depth,
          chatOnly: Boolean(opts?.chatOnly),
          turbo: Boolean(opts?.turbo),
          goal: Boolean(opts?.goal),
          readOnly: Boolean(opts?.readOnly),
          noFileTools: allFileToolsOmitted,
          skipCompletionCheck: Boolean(process.env.VITEST),
          steerPendingCount: runState.steerQueue.length,
          steps,
          modifiedPaths,
          otherRepoEdits,
          ranVerifyCmd,
          verifyBudget,
          latestPlanSteps,
          turnCheckpoint,
          counters: pipeCounters,
          runVerify: async () =>
            (await (opts?.verify ?? runAutoVerify)([...modifiedPaths], workRoot)) as {
              ran: boolean;
              ok: boolean;
              command: string | null;
              output: string;
              screenshotPath?: string;
            },
          onAutoCommit: opts?.autoCommit ? () => opts.autoCommit!([...modifiedPaths]) : undefined,
          onNote: (text: string) => opts?.onEvent?.({ kind: "note", text }),
        };
        const preVerdict = await runPreBodyPipeline(preCtx);
        if (preVerdict.action === "throw") throw preVerdict.error;
        if (preVerdict.action === "continue") {
          if (preVerdict.appendAssistant !== undefined) {
            messages.push({ role: "assistant", content: preVerdict.appendAssistant });
          }
          if (preVerdict.appendUser !== undefined) {
            messages.push({ role: "user", content: preVerdict.appendUser });
          }
          if (preVerdict.decrementStep) step -= 1;
          continue;
        }
        let replyBody = stripStrayToolMarkup(res.content);
        if (!replyBody) {
          const reason = res.finishReason || "none reported";
          const isNormalStop = res.finishReason === "stop";
          const reasoningFallback = res.reasoningContent?.trim() || lastReasoningFallback;
          if (reason === "length" && !isLocal) {
            const detail = `Model ${lastModel} returned no reply text (finish_reason: ${reason}${res.usageMissing ? ", no usage reported" : ""}).`;
            throw new QuotaLimitError("tokens", detail, steps.length);
          }
          const maxEmptyNudges = isLocal ? 2 : 1;
          if (
            emptyReplyNudges < maxEmptyNudges &&
            step < maxSteps - 1 &&
            (isNormalStop || isLocal) &&
            (reasoningFallback || steps.length > 0 || reason === "length")
          ) {
            emptyReplyNudges += 1;
            if (reasoningFallback) lastReasoningFallback = reasoningFallback;
            if (isLocal && reason === "length" && !reasoningFallback) {
              safeTrimForOverflow(messages as Parameters<typeof safeTrimForOverflow>[0], 4);
              seenReads.clear();
            }
            opts?.onEvent?.({
              kind: "note",
              text: `${lastModel} returned empty reply text (finish_reason: ${reason}); prompting for final response.`,
            });
            messages.push({
              role: "user",
              content:
                isLocal && reason === "length" && reasoningFallback
                  ? `Your previous reasoning hit the output length limit before producing a visible answer. Based strictly on your reasoning notes below, output ONLY the final answer now (do not restart reasoning):\n\n${reasoningFallback.slice(-2_400)}`
                  : isLocal && reason === "length"
                    ? "Your previous turn hit the output length limit before producing a visible reply. Continue any unfinished work (or call tools now), and output a concise plain-text summary once all requested items are done."
                    : "Your previous turn produced no visible reply text (only internal reasoning or an empty stop). Continue any unfinished work or output your final response directly as normal assistant message text.",
            });
            continue;
          }
          // Only a local model's reasoning can stand in for a missing reply: small local models often write the whole
          // answer there. A pool model's reasoning is internal notes, so an empty pool reply is a failed turn that the
          // caller can fail over, never the reply the chat shows.
          if (isLocal && reasoningFallback) {
            replyBody = reasoningFallback;
            opts?.onEvent?.({
              kind: "note",
              text: `${lastModel} omitted visible reply text; recovered response from reasoning output.`,
            });
          } else {
            // An empty reply is a failed turn, not an answer: surface the real reason so the caller can fail over.
            const detail = `Model ${lastModel} returned no reply text (finish_reason: ${reason}${res.usageMissing ? ", no usage reported" : ""}).`;
            throw new Error(detail);
          }
        }
        const postEarlyVerdict = await runPostBodyPipeline(
          {
            ...preCtx,
            replyBody,
            toolCallsAttempted,
            guardLedger,
            checklist: requirementsChecklist,
            poolModels: status.models,
            ...(lastScreenshotPath ? { screenshotPath: lastScreenshotPath } : {}),
            onProofReceipt: (receipt) =>
              opts?.onEvent?.({
                kind: "proof_receipt",
                receipt,
                checklist: requirementsChecklist,
                turnId: turnCheckpoint?.turnId ?? turnSnapshot?.id ?? null,
              }),
          },
          undefined,
        );
        if (postEarlyVerdict.action === "throw") throw postEarlyVerdict.error;
        if (postEarlyVerdict.action === "continue") {
          if (postEarlyVerdict.appendAssistant !== undefined) {
            messages.push({ role: "assistant", content: postEarlyVerdict.appendAssistant });
          }
          if (postEarlyVerdict.appendUser !== undefined) {
            messages.push({ role: "user", content: postEarlyVerdict.appendUser });
          }
          if (postEarlyVerdict.decrementStep) step -= 1;
          continue;
        }
        const diffWarnings =
          !opts?.chatOnly && modifiedPaths.size > 0
            ? await inspectEndOfTurnDiff([...modifiedPaths], workRoot)
            : [];
        if (diffWarnings.length) {
          opts?.onEvent?.({ kind: "note", text: `Diff check: ${diffWarnings.join(" ")}` });
        }
        if (!opts?.chatOnly && modifiedPaths.size > 0) {
          distillPlaybookLesson(steps, [...modifiedPaths], workRoot);
        }
        recordHarnessScore(
          lastModel,
          !diffWarnings.length && (ranVerifyCmd || modifiedPaths.size === 0),
          steps.length,
          usage.costUsd,
        );
        const guardNote = postEarlyVerdict.guardianNote ?? "";
        const finalText = [replyBody, imageNote].filter(Boolean).join("\n") + guardNote;
        saveSessionTurn(opts?.chatKey, ask, finalText);
        recordRoutingSavings(lastModel, usage.costUsd, usage.outputTokens);
        // The Stop hook runs once the main turn is done. It cannot change the answer (A-080).
        if (depth === 0) await runLifecycleHook("Stop", { steps: steps.length }, workRoot);
        return {
          text: finalText,
          model: lastModel,
          stopReason: "end_turn",
          steps,
          usage,
          ...(modifiedPaths.size > 0 && turnSnapshot ? { snapshotId: turnSnapshot.id } : {}),
        };
      }
      toolCallsAttempted += calls.length;
      messages.push({
        role: "assistant",
        ...(replyContent ? { content: replyContent } : {}),
        tool_calls: calls.map((c) => ({ ...c, type: c.type || "function" })),
      });
      // Read-only calls run together, as do edits/writes targeting distinct file paths.
      const seenWritePaths = new Set<string>();
      let distinctWrites = true;
      for (const c of calls) {
        const fn = c.function?.name || "";
        if (fn === "edit_file" || fn === "write_file") {
          const parsed = repairToolCallArguments(c.function?.arguments || "");
          const p = String(parsed.path || "");
          if (!p || seenWritePaths.has(p)) distinctWrites = false;
          seenWritePaths.add(p);
        }
      }
      const allParallel =
        calls.length > 1 &&
        distinctWrites &&
        calls.every((c) => {
          const fn = c.function?.name || "";
          return (
            READ_ONLY_TOOLS.has(fn) || fn === "ask_bot" || fn === "edit_file" || fn === "write_file"
          );
        });
      const outcomes = allParallel
        ? await Promise.all(calls.map((c) => runOneTool(c)))
        : await (async () => {
            const list: Array<{ id: string; result: string; failed: boolean }> = [];
            for (const c of calls) list.push(await runOneTool(c));
            return list;
          })();
      if (heldFor) {
        return {
          text: `Held for approval: ${heldFor}`,
          model: lastModel,
          stopReason: "held",
          steps,
          usage,
          heldFor,
        };
      }
      // The evidence ledger: what each call changed or ran, using repaired args as single source of truth.
      outcomes.forEach((o, idx) => {
        const call = calls[idx];
        if (!call) return;
        const repairedArgs = repairToolCallArguments(call.function?.arguments || "");
        for (const entry of ledgerEntries(
          guardLedger.length + 1,
          call.function?.name || "",
          call.function?.arguments,
          o,
          repairedArgs,
        )) {
          guardLedger.push(entry);
        }
      });
      // After the ledger, so the ledger reads the raw output. Check 5-class StuckDetector & repeated failures.
      let repeatStop:
        { name: string; repeats: number; last: string; stuckKind?: string | undefined } | undefined;
      for (let idx = 0; idx < outcomes.length; idx += 1) {
        const o = outcomes[idx]!;
        const call = calls[idx];
        if (!call) continue;
        const name = call.function?.name || "";
        const raw = o.result;
        const repairedArgs = repairToolCallArguments(call.function?.arguments || "");
        if (!o.failed && FILE_MUTATING_TOOLS.has(name)) {
          resetCommandRepeatsAfterEdit(repeatCounts);
          const editedPath = String(repairedArgs.path || "").trim();
          if (editedPath) editedSinceLastCmd.add(editedPath);
        }
        const isCmdTool = name === "propose_command" || name === "shell_session";
        const isBuildCheckCmd =
          isCmdTool &&
          /\b(?:gradle|gradlew|tsc|typecheck|test|lint|verify|compile|build|pytest|ruff|mypy|cargo|go\s+(?:test|vet|build)|check)\b/i.test(
            String(repairedArgs.command || ""),
          );
        if (isCmdTool && !o.failed) {
          resetCommandRepeatsAfterEdit(repeatCounts);
          if (isBuildCheckCmd) {
            fileFailCycles.clear();
            editedSinceLastCmd.clear();
          }
        }
        let thrashWarn = "";
        if (isBuildCheckCmd && o.failed && editedSinceLastCmd.size > 0) {
          const hotFiles: string[] = [];
          for (const fp of editedSinceLastCmd) {
            const nextCount = (fileFailCycles.get(fp) ?? 0) + 1;
            fileFailCycles.set(fp, nextCount);
            if (nextCount >= 3) hotFiles.push(`${fp} (${nextCount}x)`);
          }
          editedSinceLastCmd.clear();
          if (hotFiles.length > 0) {
            thrashWarn = `\n\n[Supervisor Thrash Warning: ${hotFiles.join(", ")} failed build/test repeatedly after edits. Stop patching the same lines — check the file's imports, build dependencies (build.gradle.kts / package.json / Cargo.toml), or whether the data/protocol is encrypted or uses a different API before editing again.]`;
            pushNote(`Thrash warning on ${hotFiles.join(", ")}`);
          }
        }
        const repeat = repeatedFailure(
          repeatCounts,
          name,
          call.function?.arguments,
          o.failed === true,
          repairedArgs,
        );
        const cmdErrRepeat = isCmdTool
          ? repeatedCommandError(
              commandErrorCounts,
              name,
              call.function?.arguments,
              raw,
              o.failed === true,
              repairedArgs,
            )
          : { note: "", stop: false, repeats: 0 };
        const strike2Warn =
          !repeat.stop && !cmdErrRepeat.stop && (repeat.repeats === 2 || cmdErrRepeat.repeats === 2)
            ? "\n\n[Guardian warning: this exact call failed 2 times with the same error. Stop using the same failing symbol/command — verify the exact API method name (or check build config/imports) before retrying, because repeated identical failures stop the run.]"
            : "";
        o.result += (repeat.note || cmdErrRepeat.note || strike2Warn) + thrashWarn;
        const stopRep = cmdErrRepeat.stop ? cmdErrRepeat : repeat;
        if (stopRep.stop && !repeatStop) {
          repeatStop = { name, repeats: stopRep.repeats, last: raw };
        }
        const stuck = stuckDetector.recordAction(
          name,
          call.function?.arguments,
          raw,
          o.failed === true,
          repairedArgs,
        );
        if (stuck.warning) o.result += `\n\n[Guardian warning: ${stuck.warning}]`;
        if (stuck.stuck && !repeatStop) {
          repeatStop = {
            name,
            repeats: 3,
            last: stuck.reason || raw,
            stuckKind: stuck.kind,
          };
        }
      }
      if (repeatStop) {
        const msg = repeatStop.stuckKind
          ? `Stopped: ${repeatStop.name} (${repeatStop.stuckKind}) hit the loop guard, so Iris ended the run. Last result: ${repeatStop.last.slice(0, 300)}`
          : `Stopped: ${repeatStop.name} failed ${repeatStop.repeats} times with the same input, so Iris ended the run. Last result: ${repeatStop.last.slice(0, 300)}`;
        logPoolFailure("guardian_stop", "guardian_stop", msg, msg);
        return {
          text: msg,
          model: lastModel,
          stopReason: "guardian_stop",
          steps,
          usage,
        };
      }
      const asksToWriteFile =
        /\b(save|write|create|update|edit|modify|spreadsheet|xlsx|xls|csv|json|pdf|report|chart|file)\b/i.test(
          ask,
        );
      if (
        opts?.chatOnly &&
        asksToWriteFile &&
        step >= 3 &&
        modifiedPaths.size === 0 &&
        otherRepoEdits.size === 0
      ) {
        messages.push(
          ...outcomes.map((o, idx) => ({
            role: "tool" as const,
            tool_call_id: o.id,
            content:
              idx === outcomes.length - 1
                ? `${compressToolOutput(calls[idx]?.function?.name || "", o.result, 12_000)}\n\n[System: You have used ${step + 1} steps researching. Now write/update the requested local file (write_file, edit_file, or propose_command) before replying.]`
                : compressToolOutput(calls[idx]?.function?.name || "", o.result, 12_000),
          })),
        );
        continue;
      }
      let anyFailed = false;
      for (let idx = 0; idx < outcomes.length; idx += 1) {
        const o = outcomes[idx]!;
        if (o.failed) anyFailed = true;
        const fn = calls[idx]?.function?.name || "";
        messages.push({
          role: "tool",
          tool_call_id: o.id,
          content: compressToolOutput(fn, o.result, 12_000),
        });
      }
      if (anyFailed) {
        consecutiveFailures += 1;
        const firstFailedIdx = outcomes.findIndex((o) => o.failed);
        const firstErr =
          firstFailedIdx >= 0
            ? {
                name: calls[firstFailedIdx]?.function?.name || "",
                result: outcomes[firstFailedIdx]!.result,
              }
            : undefined;
        const loopCheck = firstErr
          ? loopTracker.recordError(firstErr.name, firstErr.result)
          : { escalate: false, reason: "", repeatCount: 0 };
        if (consecutiveFailures >= 2 || loopCheck.escalate) {
          if (
            turnCheckpoint &&
            modifiedPaths.size === 1 &&
            firstErr?.name !== "propose_command" &&
            shouldSnapBackOnFailure({ consecutiveFailures, step })
          ) {
            const tombstone = await snapBackToGreen(
              turnCheckpoint,
              firstErr
                ? `${firstErr.name}: ${firstErr.result.slice(0, 180)}`
                : "3 consecutive tool failures",
            ).catch(() => "");
            if (tombstone) {
              modifiedPaths.clear();
              opts?.onEvent?.({ kind: "note", text: tombstone });
              messages.push({
                role: "user",
                content: `${tombstone}\nWorktree restored to last verified green checkpoint. Try a different approach instead of repeating this dead end.`,
              });
            }
          } else if (
            modifiedPaths.size > 0 &&
            shouldSnapBackOnFailure({ consecutiveFailures, step })
          ) {
            consecutiveFailures = 0;
            opts?.onEvent?.({
              kind: "note",
              text: "3 consecutive failures — keeping existing edits intact; pivot approach on the failing step.",
            });
            messages.push({
              role: "user",
              content: `3 consecutive tool failures occurred (${firstErr?.name || "tool"}). Existing edits in ${[...modifiedPaths].slice(0, 8).join(", ")} were NOT reverted — do not keep retrying the same failing command; diagnose the root error or move on to the remaining requirements.`,
            });
          }
          const stronger = pickEscalationModel(model, status.models, triedModels);
          if (stronger) {
            opts?.onEvent?.({
              kind: "note",
              text: `Escalating mid-turn from ${model} → ${stronger} after ${loopCheck.reason || `${consecutiveFailures} consecutive tool failures`}.`,
            });
            opts?.onEvent?.({ kind: "start", model: stronger });
            model = stronger;
            triedModels.add(stronger);
            consecutiveFailures = 0;
          }
          if (loopCheck.repeatCount >= (isLocal ? 3 : 5) && firstErr) {
            tools = false;
            opts?.onEvent?.({
              kind: "note",
              text: `Loop breaker triggered after ${loopCheck.repeatCount} identical failures on ${firstErr.name}; stopping retries.`,
            });
            messages.push({
              role: "user",
              content: `[System: Loop breaker triggered after ${loopCheck.repeatCount} identical failures on ${firstErr.name}. Do not call more tools. Concisely report what was completed and where ${firstErr.name} got stuck.]`,
            });
          } else if (loopCheck.escalate && firstErr) {
            messages.push({
              role: "user",
              content: `[System: ${loopCheck.reason}. STOP repeating the exact same ${firstErr.name} arguments. Re-read the exact lines with read_file first, or use a different tool/approach.]`,
            });
          }
        }
      } else {
        consecutiveFailures = 0;
        loopTracker.recordSuccess();
      }
      const allReadOnlyStep = calls.every((c) => READ_ONLY_TOOLS.has(c.function?.name || ""));
      if (allReadOnlyStep) {
        consecutiveReadSteps += 1;
      } else {
        consecutiveReadSteps = 0;
      }
      if (!opts?.chatOnly && !process.env.VITEST && step > 0 && step % 6 === 0) {
        const stall = await evaluateMidTurnStallGate({
          step,
          recentSteps: steps,
          modifiedCount: modifiedPaths.size,
          consecutiveReadSteps,
          requirementCount: requirementsChecklist.length,
        }).catch(() => ({ stalled: false, probability: 1, guidance: "" }));
        if (stall.stalled) {
          opts?.onEvent?.({ kind: "note", text: stall.guidance });
          messages.push({ role: "user", content: stall.guidance });
        }
      }
      const readWarnAt =
        opts?.turbo || opts?.goal
          ? Math.min(20, Math.max(12, requirementsChecklist.length * 2))
          : 8;
      const readBreakAt = readWarnAt + (opts?.turbo || opts?.goal || relentlessPlan ? 28 : 12);
      if (!opts?.chatOnly && consecutiveReadSteps === readWarnAt && !readLoopEscalated) {
        readLoopEscalated = true;
        const stronger = pickEscalationModel(model, status.models, triedModels);
        if (stronger) {
          opts?.onEvent?.({
            kind: "note",
            text: `Breaking read-only loop: escalating from ${model} → ${stronger} after ${consecutiveReadSteps} read steps without edits.`,
          });
          opts?.onEvent?.({ kind: "start", model: stronger });
          model = stronger;
          triedModels.add(stronger);
        }
        messages.push({
          role: "user",
          content: `READ-LOOP BREAKER: You have spent ${consecutiveReadSteps} consecutive steps reading without editing any files. Stop reading—apply your next edit_file, write_file, or propose_command NOW.`,
        });
      } else if (
        !opts?.chatOnly &&
        consecutiveReadSteps === Math.floor((readWarnAt + readBreakAt) / 2)
      ) {
        messages.push({
          role: "user",
          content:
            "STOP READING: Apply the next code change or run your verification command immediately before continuing.",
        });
      } else if (!opts?.chatOnly && consecutiveReadSteps >= readBreakAt) {
        opts?.onEvent?.({
          kind: "note",
          text: `Stopped read-only loop after ${consecutiveReadSteps} consecutive read steps without any edits.`,
        });
        messages.push({
          role: "user",
          content: `READ-LOOP BREAKER TRIGGERED: ${consecutiveReadSteps} consecutive read-only steps with zero edits. Stop calling tools and summarize what you found and what blocked editing.`,
        });
        break;
      }
      // Per-turn spend guard is off by default (0) because live cost estimates can be inaccurate;
      // only enforce it when a caller explicitly passes a positive maxTurnCostUsd.
      const turnCapUsd = opts?.maxTurnCostUsd ?? 0;
      if (!isLocal && !opts?.chatOnly && turnCapUsd > 0 && usage.costUsd >= turnCapUsd) {
        opts?.onEvent?.({
          kind: "note",
          text: `Stopped at $${usage.costUsd.toFixed(2)} per-turn spend guard (cap $${turnCapUsd.toFixed(2)}) to prevent runaway token burn.`,
        });
        messages.push({
          role: "user",
          content:
            "PER-TURN SPEND GUARD TRIGGERED: Stop calling tools immediately and summarize what you changed, what passed, and any remaining work.",
        });
        break;
      }
      const warnUsd = Math.max(1.25, turnCapUsd * 0.7);
      if (
        !isLocal &&
        !opts?.chatOnly &&
        turnCapUsd > 0 &&
        !costGuardWarned &&
        usage.costUsd >= warnUsd
      ) {
        costGuardWarned = true;
        messages.push({
          role: "user",
          content: `Spend notice: this turn has reached $${usage.costUsd.toFixed(2)} of $${turnCapUsd.toFixed(2)}. Finish your remaining edits with multi-hunk edit_file, run your scoped verification, and conclude.`,
        });
      }
      if (
        !pipeCounters.nudged &&
        ((!opts?.turbo && seenReads.size > 0) ||
          (opts?.turbo && !opts?.chatOnly && seenReads.size >= 4)) &&
        !steps.some(
          (s) =>
            s.startsWith("edit_file") ||
            s.startsWith("propose_patch") ||
            s.startsWith("write_file"),
        )
      ) {
        pipeCounters.nudged = true;
        messages.push({
          role: "user",
          content: readingNudge(prompt, Boolean(opts?.turbo)),
        });
      }
    }
    messages.push({
      role: "user",
      content:
        "You reached the tool step limit. Do not call any tools. Summarize everything you found, every file you changed, every check you ran, and any remaining recommendations.",
    });
    let summaryText = "";
    try {
      const keepTailForSummary = localBudget ? localBudget.keepTail : 14;
      const rawMiddleText =
        messages.length > keepTailForSummary + 3
          ? messages
              .slice(2, Math.max(2, messages.length - keepTailForSummary))
              .map((m) =>
                typeof m.content === "string" ? `${m.role}: ${m.content.slice(0, 400)}` : "",
              )
              .filter(Boolean)
              .join("\n")
              .slice(0, 12_000)
          : "";
      if (!process.env.VITEST) {
        void runLifecycleHook("PreCompact", { messageCount: messages.length }, workRoot);
      }
      if (fitWindow()) {
        const compactedNode = messages[2];
        if (compactedNode && typeof compactedNode.content === "string") {
          const sidecarNote = await summarizeWithSidecar({
            base,
            key,
            models: status.models.map((id) => ({ id })),
            text: rawMiddleText || compactedNode.content,
            excludeModel: model,
          });
          if (sidecarNote)
            compactedNode.content = `${compactedNode.content}\n\nSidecar summary:\n${sidecarNote}`;
        }
      }
      if (steps.length || modifiedPaths.size > 0) {
        const modLine = modifiedPaths.size
          ? `Files modified this turn (${modifiedPaths.size}): ${[...modifiedPaths].join(", ")}\n`
          : "Files modified this turn: none\n";
        const passedChecks = guardLedger
          .filter((e) => e.kind === "command" && e.ok && e.command)
          .map((e) => e.command!.slice(0, 120));
        const checksLine = passedChecks.length
          ? `Passed commands this turn: ${passedChecks.slice(-6).join(" | ")}\n`
          : "Passed commands this turn: NONE (do NOT claim any build/test passed or mark requirements ✅!)\n";
        messages.push({
          role: "user",
          content: `${modLine}${checksLine}Rule: Only mark a requirement ✅ if a real diff above implements it AND a passed command above verified it; otherwise mark ⚠️ or ❌.\nTool steps executed this turn (ground your summary strictly in these facts):\n- ${steps.slice(-40).join("\n- ")}`,
        });
      }
      const finalRes = await callModel({
        base,
        key,
        model,
        messages,
        tools: false,
        think: isLocal ? false : undefined,
        localBudget: localBudget ?? undefined,
        abortSignal: controller.signal,
        onDelta,
      });
      if (finalRes.ok) {
        usage.inputTokens += finalRes.inputTokens;
        usage.outputTokens += finalRes.outputTokens;
        summaryText = finalRes.content.trim();
      }
    } catch {
      /* fall through */
    }
    const fallback = steps.length
      ? `Reached the ${maxSteps}-step limit after ${steps.length} tool steps: ${steps.slice(-5).join("; ")}.`
      : "Could not finish that edit. No patch was applied.";
    const endClaims = checkClaims(summaryText, guardLedger);
    const endNote = endClaims.length
      ? `\n\nGuardian note: ${endClaims.map((v) => v.message).join(" ")}`
      : "";
    const finalText = [summaryText || fallback, imageNote].filter(Boolean).join("\n") + endNote;
    logPoolFailure("max_steps", "max_steps", `Reached the ${maxSteps}-step tool limit.`, finalText);
    saveSessionTurn(opts?.chatKey, ask, finalText);
    // The Stop hook runs once the main turn is done. It cannot change the answer (A-080).
    if (depth === 0) await runLifecycleHook("Stop", { steps: steps.length }, workRoot);
    return { text: finalText, model: lastModel, stopReason: "max_steps", steps, usage };
  } catch (err) {
    if (controller.signal.aborted) {
      return { text: "Stopped.", model: lastModel, stopReason: "cancelled", steps, usage };
    }
    logPoolFailure("exception", "error", err instanceof Error ? err.message : String(err));
    throw err;
  } finally {
    traceSpan?.end(controller.signal.aborted ? "error" : "ok", {
      steps: steps.length,
      costUsd: usage.costUsd,
      tokens: (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0),
    });
    if (!skipRepo && depth === 0 && workRoot && !process.env.VITEST) {
      void runLifecycleHook(
        "SessionEnd",
        { model: lastModel, aborted: controller.signal.aborted, steps: steps.length },
        workRoot,
      );
    }
    if (depth === 0) clearInflightRun(opts?.inflightId || String(opts?.chatKey || "main"));
    stopCapWatch?.();
    activePools.delete(runState);
  }
}
