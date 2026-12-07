import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  applyLockedDiff,
  deleteLockedFile,
  editLockedFile,
  execPoolTool,
  grepLockedFiles,
  listLockedFiles,
  runLockedCommand,
  userContent,
  writeLockedFile,
  type PoolImage,
} from "./pool-tools.js";
import {
  buildRepoContext,
  loadPoolSessions,
  persistPoolSessions,
  pickEscalationModel,
} from "./pool-context.js";
import { postPoolStream } from "./pool-stream.js";
import { classifyQuotaText, QuotaLimitError } from "./quota-failure.js";
import { runAutoVerify } from "./pool-verify.js";
import { webFetchUrl, webSearchDocs } from "./pool-web.js";
import { withTempWorktree } from "./pool-worktree.js";
import { callMcpTool, listMcpTools } from "./pool-mcp.js";
import { recordRoutingSavings } from "./budget-guard.js";
import { appendBotMemory, botMemoryPrompt } from "./bot-memory.js";
import { readBotThread } from "./bot-threads.js";
import { appendRepoMemory } from "./repo-memory.js";
import { findSymbolInRepo } from "./symbol-index.js";
import { lockedRepo } from "./workspace-lock.js";
import { BOT_TOOLS, BOT_TOOL_NOTE } from "./bot-tool-defs.js";
import { botToolKind, needsPhoneApproval, type ApprovalLevel } from "./approval-ladder.js";
import { BOT_TOOL_NAMES, runBotToolCall, type BotToolContext } from "./bot-peer-tools.js";
import { watchTurnLimit, type TurnClock } from "./turn-clock.js";
import { homedir } from "node:os";
import { join } from "node:path";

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

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function readSpend(): { month: string; spentUsd: number } {
  const file = join(irisDir(), "pool-spend.json");
  const month = currentMonth();
  if (!existsSync(file)) return { month, spentUsd: 0 };
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as { month?: string; spentUsd?: number };
    return raw.month === month && typeof raw.spentUsd === "number"
      ? { month, spentUsd: raw.spentUsd }
      : { month, spentUsd: 0 };
  } catch {
    return { month, spentUsd: 0 };
  }
}

/** Current month's Venice/LiteLLM spend in USD. */
export function getCurrentPoolSpendUsd(): number {
  return readSpend().spentUsd;
}

function recordSpend(deltaUsd: number): void {
  if (!Number.isFinite(deltaUsd) || deltaUsd <= 0) return;
  const cur = readSpend();
  const next = {
    month: cur.month,
    spentUsd: Math.round((cur.spentUsd + deltaUsd) * 1_000_000) / 1_000_000,
  };
  mkdirSync(irisDir(), { recursive: true });
  writeFileSync(join(irisDir(), "pool-spend.json"), JSON.stringify(next, null, 2));
}

let poolStatusCache: { key: string; at: number; status: PoolStatus; ttlMs: number } | null = null;
const POOL_STATUS_TTL_MS = 5 * 60 * 1000;
/** A failed probe is kept this long, so each turn does not wait again on a proxy that is down. */
const POOL_FAILED_TTL_MS = 30 * 1000;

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
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 1500);
  try {
    const res = await fetch(`${base}/v1/models`, {
      signal: ctrl.signal,
      ...(key ? { headers: { authorization: `Bearer ${key}` } } : {}),
    });
    if (!res.ok) {
      return remember({
        configured: true,
        connected: false,
        models: [],
        defaultModel: cfg.defaultModel ?? null,
        remainingPct: 0,
        summary: `LiteLLM HTTP ${res.status}`,
        disabledReason: "proxy_error",
      });
    }
    const body = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (body.data ?? []).map((m) => m.id || "").filter(Boolean);
    const spend = readSpend();
    const cap =
      typeof cfg.monthlyCapUsd === "number" && cfg.monthlyCapUsd > 0 ? cfg.monthlyCapUsd : null;
    const rem = cap ? Math.max(0, Math.round(((cap - spend.spentUsd) / cap) * 100)) : 100;
    const def = cfg.defaultModel || models[0] || null;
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
  } finally {
    clearTimeout(timer);
  }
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
  "grep_search",
  "find_symbol",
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

/** Keep total context well under model limits by trimming older tool outputs while keeping recent steps intact. */
function pruneMessages(messages: ChatMessage[], maxChars = 90_000): void {
  const size = () =>
    messages.reduce(
      (sum, m) =>
        sum +
        (typeof m.content === "string" ? m.content.length : JSON.stringify(m.content || "").length),
      0,
    );
  if (size() <= maxChars) return;
  const keepTail = 8;
  for (let i = 1; i < Math.max(1, messages.length - keepTail); i += 1) {
    const m = messages[i];
    if (m?.role === "tool" && typeof m.content === "string" && m.content.length > 500) {
      m.content = `${m.content.slice(0, 400)}\n…[trimmed older tool output]`;
      if (size() <= maxChars) break;
    }
  }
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
  while (hist.length > 20) hist.splice(0, 2);
  s.set(chatKey, hist);
  persistPoolSessions(s);
}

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
  const detail = toolDetail(args);
  return detail ? `${name}: ${detail.slice(0, 160)}` : name;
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
    newChat?: boolean | undefined;
    depth?: number | undefined;
    cwd?: string | undefined;
    /** Asks the owner about one step. `summary` is one line; `detail` is the step's whole text, for the sheet. */
    onApproval?: ((summary: string, detail?: string) => Promise<boolean>) | undefined;
    onEvent?: ((event: Record<string, unknown>) => void) | undefined;
    /** Set for a bot turn: adds list_bots, ask_bot and create_document. */
    botTools?: BotToolContext | undefined;
    /** A bot turn's approval level. The tools it asks about wait for onApproval. Turbo asks about none. */
    approval?: ApprovalLevel | undefined;
    /** False removes the web tools, web_search and web_fetch, from this turn. Unset counts as on. */
    webTools?: boolean | undefined;
    /** A scheduled run has no one to ask: a step that needs approval holds the run there, and nothing after it runs. */
    holdForApproval?: boolean | undefined;
    /** Called for each request sent to the proxy, retries included. A bot turn counts its model calls with it. */
    onModelCall?: (() => void) | undefined;
    /** Called once, when the first token of this call streams in. */
    onFirstToken?: (() => void) | undefined;
    /** A chat bot sends only the most recent this many messages of its thread. Unset sends them all. */
    historyLimit?: number | undefined;
    /** The most tool steps this turn may make. Unset keeps the default. */
    maxToolSteps?: number | undefined;
    /**
     * Stops the turn once it has been working for limitMs. Time held for the owner's approval or another bot's answer
     * does not count. The turn then reports itself as cancelled.
     */
    turnLimit?: { clock: TurnClock; limitMs: number } | undefined;
    /** Abandons a model call that sends no token in this many milliseconds. Set only when another candidate is left. */
    noTokenMs?: number | undefined;
  },
): Promise<{
  text: string;
  model: string;
  stopReason: string;
  steps: string[];
  usage: PoolTurnUsage;
  /** Set when the run stopped at a step that needs approval: that step, for the thread. */
  heldFor?: string;
}> {
  const cfg = readPoolConfig();
  if (!cfg || cfg.enabled === false) throw new Error("LiteLLM pool is not configured");
  const spend = readSpend();
  if (
    typeof cfg.monthlyCapUsd === "number" &&
    cfg.monthlyCapUsd > 0 &&
    spend.spentUsd >= cfg.monthlyCapUsd
  ) {
    throw new Error(`Monthly pool cap ($${cfg.monthlyCapUsd}) reached`);
  }
  const base = (cfg.proxyUrl || "http://127.0.0.1:4000").replace(/\/$/, "");
  const key = readPoolMasterKey();
  const status = await probePoolStatus();
  const rawModel = (modelId || "").replace(/^pool:/, "").trim();
  let model =
    rawModel && rawModel !== "default"
      ? rawModel
      : status.defaultModel || status.models[0] || "venice/default";
  const sessions = getSessions();
  if (opts?.newChat && opts.chatKey) {
    sessions.delete(opts.chatKey);
    persistPoolSessions(sessions);
  }
  const MAX_HISTORY_CHARS = 140_000;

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
  if (history.length === 0 && opts?.botMemoryId) {
    history = readBotThread(opts.botMemoryId, 500)
      .filter((e) => (e.role === "user" || e.role === "bot") && e.text)
      .map((e) => ({
        role: e.role === "user" ? ("user" as const) : ("assistant" as const),
        content: e.text,
      }));
    if (history.length && opts.chatKey) sessions.set(opts.chatKey, history);
  }
  const sliced = opts?.historyLimit ? history.slice(-opts.historyLimit) : history;
  const { prior, digest: historyDigest } = fitHistoryWithDigest(sliced);
  const depth = opts?.depth ?? 0;
  const workRoot = opts?.cwd ?? lockedRepo().path;
  const isWorktree = Boolean(opts?.cwd);
  const repoCtx = opts?.chatOnly ? "" : await buildRepoContext(workRoot).catch(() => "");
  const baseSystem = opts?.chatOnly
    ? opts?.webTools === false
      ? "You are an Iris assistant bot running on the user's local PC with your own persistent workspace (treat it like your own Linux/Windows VM). Always call list_files first when continuing a topic, create local files with write_file, edit them with edit_file, and run Python/Node/shell commands via propose_command inside your workspace to analyze data, crunch numbers, and build charts/spreadsheets/reports. Reference your local files on follow-up prompts. Be concise, accurate, and helpful."
      : "You are an Iris assistant bot running on the user's local PC with web search and your own persistent workspace (treat it like your own VM). Always check the workspace file list first, keep web research concise (2-3 parallel web_search/web_fetch calls max), then IMMEDIATELY save/update the local file with write_file, edit_file, or propose_command (Python/Node) to build charts, spreadsheets, or reports. Never spend all steps searching without writing the requested file. When the user asks for links or sources, reply with concrete https URLs — never invent or omit them. Be concise, accurate, and helpful."
    : opts?.turbo
      ? "You are the frontier coding agent Iris selected. Tools: find_symbol, list_files, grep_search, read_file, edit_file, write_file, delete_file, propose_command, spawn_subagents (up to 4 parallel workers; set worktree=true for isolated edits), update_plan (live checklist), save_memory (persist repo rules), web_search, web_fetch, mcp_list, and mcp_call. Prefer find_symbol for definitions, edit_file over propose_patch for targeted changes, and write_file for new files. All edits and commands run immediately in Turbo mode. Keep the final reply concise and factual."
      : "You are the frontier coding agent Iris selected. Tools: find_symbol, list_files, grep_search, read_file, edit_file, write_file, propose_patch, propose_command, update_plan, save_memory, web_search, web_fetch, mcp_list, and mcp_call. Prefer edit_file for targeted edits. propose_command waits for approval. Keep the final reply concise and factual.";
  const botTools = opts?.botTools;
  // The owner's answer and another bot's answer are waited for with the turn's limit paused.
  const holdTurn = <T>(work: () => Promise<T>): Promise<T> =>
    opts?.turnLimit ? opts.turnLimit.clock.hold(work) : work();
  const askOwner = opts?.onApproval;
  const approve = askOwner
    ? (summary: string, detail?: string) => holdTurn(() => askOwner(summary, detail))
    : undefined;
  const extraTools = botTools ? BOT_TOOLS : undefined;
  const approvalNote =
    opts?.approval && opts.approval !== "turbo"
      ? '\n\nSome tools wait for the user\'s answer before they run. A refused tool returns "Denied": do not retry it, and go on without it.'
      : "";
  // With web search off, the tool list in the prompt names no web tool, and the request offers none.
  const webOff = opts?.webTools === false;
  const omitTools = webOff ? ["web_search", "web_fetch"] : undefined;
  const toolPrompt = botTools ? `${baseSystem}\n\n${BOT_TOOL_NOTE}` : baseSystem;
  // A chat bot reads the notes it saved before, so it does not ask the user for them again.
  const memoryNote = opts?.botMemoryId ? botMemoryPrompt(opts.botMemoryId) : "";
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
  const system =
    (webOff ? toolPrompt.replace("web_search, web_fetch, ", "") : toolPrompt) +
    approvalNote +
    memoryNote +
    filesNote +
    historyDigest;
  const messages: ChatMessage[] = [
    { role: "system", content: repoCtx ? `${system}\n\n${repoCtx}` : system },
    ...prior,
    { role: "user", content: userContent(prompt, opts?.images) },
  ];
  const steps: string[] = [];
  const modifiedPaths = new Set<string>();
  let ranVerifyCmd = false;
  let autoVerified = false;
  let imageNote = "";
  let lastModel = model;
  let tools = true;
  let heldFor: string | undefined;
  const seenReads = new Set<string>();
  let nudged = false;
  let patchRetry = false;
  let consecutiveFailures = 0;
  const triedModels = new Set<string>([model]);
  const usage: PoolTurnUsage = { inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const maxSteps = opts?.maxToolSteps ?? (depth > 0 ? 12 : opts?.turbo ? 60 : 12);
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

  const runOneTool = async (
    call: ToolCall,
  ): Promise<{ id: string; result: string; failed: boolean }> => {
    const name = call.function?.name || "";
    let args: Record<string, string> = {};
    try {
      args = JSON.parse(call.function?.arguments || "{}") as Record<string, string>;
    } catch {
      /* empty args */
    }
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
    if (
      !chatWorkspaceTool &&
      opts?.approval !== undefined &&
      needsPhoneApproval(opts.approval, botToolKind(name))
    ) {
      if (opts.holdForApproval) {
        // A scheduled run has no one to ask. It stops at this step, and the step does not run.
        heldFor = describeToolCall(name, args);
        steps.push(`${name}: held for approval`);
        return { id: call.id, result: "Held for approval. The run stops here.", failed: false };
      }
      const allowed = approve
        ? await approve(describeToolCall(name, args), detailToolCall(name, args))
        : false;
      if (!allowed) {
        steps.push(`${name}: refused, no approval`);
        opts.onEvent?.({
          kind: "note",
          text: `${name} needs the user's approval, which was not given.`,
        });
        return { id: call.id, result: "Denied", failed: false };
      }
    }
    if (name === "read_file") {
      opts?.onEvent?.({ kind: "tool", name: "read_file", detail: String(args.path || "") });
      const rkey = `${args.path || ""}|${args.start || ""}`;
      if (!opts?.turbo && seenReads.has(rkey)) {
        result = "Already shown. Call edit_file or propose_patch. Do not read this file again.";
      } else {
        seenReads.add(rkey);
        result = await execPoolTool(name, args, workRoot);
      }
      steps.push(`${name}: ${String(args.path || "").slice(0, 120)}`);
    } else if (name === "edit_file") {
      const target = String(args.path || "");
      opts?.onEvent?.({ kind: "edit", name: "edit_file", detail: target });
      result = await editLockedFile(
        target,
        String(args.target ?? ""),
        String(args.replacement ?? ""),
        workRoot,
      );
      failed = result.startsWith("Edit failed:") || result.startsWith("Rejected:");
      if (!failed && target) {
        modifiedPaths.add(target);
        for (const k of seenReads) {
          if (k.startsWith(`${target}|`)) seenReads.delete(k);
        }
      }
      opts?.onEvent?.({ kind: "result", name: "edit_file", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "propose_patch") {
      opts?.onEvent?.({ kind: "edit", name: "propose_patch", detail: "Applying unified diff" });
      result = await applyLockedDiff(String(args.diff || ""), workRoot);
      failed = result.startsWith("Patch failed:") || result.startsWith("Rejected:");
      if (!failed) {
        const applied = result.replace(/^Applied\s+/, "").split(/,\s*/);
        for (const p of applied) if (p) modifiedPaths.add(p);
      }
      opts?.onEvent?.({ kind: "result", name: "propose_patch", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "write_file") {
      const target = String(args.path || "");
      opts?.onEvent?.({ kind: "edit", name: "write_file", detail: target });
      result = await writeLockedFile(target, String(args.content ?? ""), workRoot);
      failed = result.startsWith("Write failed:") || result.startsWith("Rejected:");
      if (!failed && target) {
        modifiedPaths.add(target);
        for (const k of seenReads) {
          if (k.startsWith(`${target}|`)) seenReads.delete(k);
        }
      }
      opts?.onEvent?.({ kind: "result", name: "write_file", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "delete_file") {
      const target = String(args.path || "");
      opts?.onEvent?.({ kind: "edit", name: "delete_file", detail: target });
      result = await deleteLockedFile(target, workRoot);
      failed = result.startsWith("Delete failed:") || result.startsWith("Rejected:");
      opts?.onEvent?.({ kind: "result", name: "delete_file", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "list_files") {
      const detail = String(args.path || ".");
      opts?.onEvent?.({ kind: "tool", name: "list_files", detail });
      result = await listLockedFiles(detail, args.pattern, workRoot);
      steps.push(`${name}: ${detail}`);
    } else if (name === "grep_search") {
      const q = String(args.query || "");
      opts?.onEvent?.({ kind: "tool", name: "grep_search", detail: q });
      result = await grepLockedFiles(q, args.path, workRoot);
      steps.push(`${name}: ${q.slice(0, 80)}`);
    } else if (name === "find_symbol") {
      const q = String(args.query || "");
      opts?.onEvent?.({ kind: "tool", name: "find_symbol", detail: q });
      result = await findSymbolInRepo(q, workRoot);
      steps.push(`${name}: ${q.slice(0, 80)}`);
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
    } else if (name === "update_plan") {
      const rawSteps = (args as unknown as { steps?: Array<{ title: string; status: string }> })
        .steps;
      const planSteps = Array.isArray(rawSteps) ? rawSteps.slice(0, 12) : [];
      opts?.onEvent?.({ kind: "plan", steps: planSteps });
      result = `Plan updated (${planSteps.length} steps).`;
      steps.push(`update_plan: ${planSteps.length} steps`);
    } else if (name === "propose_command") {
      const cmdStr = String(args.command || "");
      const summary = `Run ${cmdStr}`;
      opts?.onEvent?.({ kind: "tool", name: "propose_command", detail: cmdStr });
      const allowed =
        opts?.approval !== undefined || opts?.turbo
          ? true
          : approve
            ? await approve(summary, detailToolCall(name, args))
            : false;
      result = !allowed
        ? "Denied"
        : await runLockedCommand(cmdStr, workRoot, {
            turbo: opts?.turbo,
            allowWorktree: isWorktree,
            signal: controller.signal,
          });
      failed = result.startsWith("Command failed:");
      if (!failed && /typecheck|test|lint|verify|check/i.test(cmdStr)) ranVerifyCmd = true;
      opts?.onEvent?.({ kind: "result", name: "propose_command", text: result.slice(0, 300) });
      steps.push(`${name}: ${result.split("\n")[0]}`);
    } else if (name === "spawn_subagents") {
      if (depth > 0) {
        result = "Rejected: subagents cannot recursively spawn more subagents.";
      } else {
        const parsed = args as unknown as {
          worktree?: boolean;
          tasks?: Array<{ role?: string; prompt?: string; model?: string; worktree?: boolean }>;
        };
        const tasks = Array.isArray(parsed.tasks) ? parsed.tasks.slice(0, 4) : [];
        if (!tasks.length) {
          result = "Rejected: provide 1 to 4 tasks with { role, prompt }.";
        } else {
          const roles = tasks.map((t, i) => t.role || `Worker ${i + 1}`).join(", ");
          opts?.onEvent?.({
            kind: "note",
            text: `Launching ${tasks.length} parallel subagent${tasks.length === 1 ? "" : "s"}: ${roles}`,
          });
          const reports = await Promise.all(
            tasks.map(async (t, i) => {
              const role = t.role || `Worker ${i + 1}`;
              const subPrompt = `Role: ${role}\n\n${String(t.prompt || "")}`;
              const useWt = Boolean(t.worktree ?? parsed.worktree);
              const execSub = async (subCwd?: string) =>
                runPoolTurn(subPrompt, t.model || model, {
                  turbo: opts?.turbo,
                  depth: depth + 1,
                  approval: opts?.approval,
                  cwd: subCwd,
                  onApproval: approve,
                  onEvent: (ev) => {
                    if (ev.kind === "tool" || ev.kind === "edit") {
                      opts?.onEvent?.({ ...ev, detail: `[${role}] ${String(ev.detail || "")}` });
                    }
                  },
                });
              try {
                if (useWt) {
                  const wt = await withTempWorktree((wtPath) => execSub(wtPath), workRoot);
                  usage.inputTokens += wt.result.usage.inputTokens;
                  usage.outputTokens += wt.result.usage.outputTokens;
                  usage.costUsd =
                    Math.round((usage.costUsd + wt.result.usage.costUsd) * 10000) / 10000;
                  const diffPart = wt.diff ? `\n\`\`\`diff\n${wt.diff}\n\`\`\`` : "";
                  return `### Subagent: ${role} (${wt.result.model}, isolated worktree)\n${wt.result.text}${diffPart}`;
                }
                const sub = await execSub(undefined);
                usage.inputTokens += sub.usage.inputTokens;
                usage.outputTokens += sub.usage.outputTokens;
                usage.costUsd = Math.round((usage.costUsd + sub.usage.costUsd) * 10000) / 10000;
                return `### Subagent: ${role} (${sub.model})\n${sub.text}`;
              } catch (err) {
                return `### Subagent: ${role} (error)\n${err instanceof Error ? err.message : String(err)}`;
              }
            }),
          );
          result = reports.join("\n\n");
          opts?.onEvent?.({
            kind: "result",
            name: "spawn_subagents",
            text: `Completed ${tasks.length} parallel subagents (${roles}).`,
          });
          steps.push(`spawn_subagents: ${roles}`);
        }
      }
    } else {
      opts?.onEvent?.({ kind: "tool", name, detail: String(args.path || "") });
      result = await execPoolTool(name, args, workRoot);
      steps.push(`${name}: ${String(args.path || "").slice(0, 120)}`);
    }
    return { id: call.id, result, failed };
  };

  // A turn with a limit is stopped by this watch. The run then reports itself as cancelled.
  const stopCapWatch = opts?.turnLimit
    ? watchTurnLimit(opts.turnLimit.clock, opts.turnLimit.limitMs, () => controller.abort())
    : undefined;
  try {
    for (let step = 0; step < maxSteps; step += 1) {
      if (controller.signal.aborted) {
        return { text: "Stopped.", model: lastModel, stopReason: "cancelled", steps, usage };
      }
      while (runState.steerQueue.length) {
        const steer = runState.steerQueue.shift()!;
        opts?.onEvent?.({ kind: "note", text: `Steered: ${steer.slice(0, 120)}` });
        messages.push({ role: "user", content: steer });
      }
      pruneMessages(messages);
      let res = await callModel({
        base,
        key,
        model,
        messages,
        tools,
        chatOnly: opts?.chatOnly,
        extraTools,
        omitTools,
        abortSignal: controller.signal,
        onDelta,
      });
      if (!res.ok && res.status === 400 && tools) {
        tools = false;
        res = await callModel({
          base,
          key,
          model,
          messages,
          tools: false,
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
          tools: true,
          chatOnly: opts?.chatOnly,
          extraTools,
          omitTools,
          abortSignal: controller.signal,
          onDelta,
        });
      }
      if (!res.ok) {
        // The body is kept longer than the message shows, so the thread and the log can show what the proxy said.
        const body = redact(res.errorText).slice(0, 600);
        const detail = body.slice(0, 240);
        const message = `LiteLLM pool error (${res.status}): ${detail}`;
        const quota = classifyQuotaText(detail, String(res.status));
        if (quota) throw new QuotaLimitError(quota.kind, message, steps.length, quota.retryAt);
        throw new PoolHttpError(res.status, message, body);
      }
      const est = res.costUsd > 0 ? res.costUsd : (res.inputTokens + res.outputTokens) * 0.000002;
      const stepCost = est > 0 ? est : 0.0005;
      recordSpend(stepCost);
      usage.inputTokens += res.inputTokens;
      usage.outputTokens += res.outputTokens;
      usage.costUsd = Math.round((usage.costUsd + stepCost) * 10000) / 10000;
      lastModel = res.model || model;
      const calls = res.toolCalls;
      if (!calls.length) {
        if (runState.steerQueue.length) {
          messages.push({ role: "assistant", content: res.content });
          continue;
        }
        const failed = steps.some((s) => s.startsWith("propose_patch: Patch failed"));
        if (failed && !patchRetry) {
          patchRetry = true;
          messages.push({
            role: "user",
            content:
              "The patch failed. Call edit_file or propose_patch once to complete the edit. Do not explain.",
          });
          step -= 1;
          continue;
        }
        // Auto-verify modified code files in Turbo mode and allow one self-heal pass before notifying the user.
        if (
          opts?.turbo &&
          depth === 0 &&
          modifiedPaths.size > 0 &&
          !ranVerifyCmd &&
          !autoVerified
        ) {
          autoVerified = true;
          const v = await runAutoVerify([...modifiedPaths], workRoot);
          if (v.ran) {
            opts?.onEvent?.({
              kind: "note",
              text: v.ok
                ? `Auto-verify passed (${v.command}).`
                : `Auto-verify failed (${v.command}); running self-heal pass…`,
            });
            if (!v.ok) {
              messages.push({ role: "assistant", content: res.content });
              messages.push({
                role: "user",
                content: `Auto-verification (${v.command}) failed after your edits:\n${v.output.slice(0, 3000)}\n\nFix the errors now and verify again.`,
              });
              continue;
            }
          }
        }
        if (
          opts?.chatOnly &&
          !nudged &&
          steps.length === 0 &&
          /\b(add|column|update|edit|modify|file|spreadsheet|xlsx|xls|csv|json|pdf|chart|graph|save|write|table|calculate)\b/i.test(
            prompt,
          )
        ) {
          nudged = true;
          messages.push({ role: "assistant", content: res.content });
          messages.push({
            role: "user",
            content:
              "You did not call any tool yet. Do NOT claim the file was updated or invent sandbox:/ links. Actually inspect and update the existing file in your workspace using list_files, read_file, edit_file, write_file, or propose_command now.",
          });
          continue;
        }
        if (!res.content.trim()) {
          // An empty reply is a failed turn, not an answer: surface the real reason so the caller can fail over.
          const reason = res.finishReason || "none reported";
          const detail = `Model ${lastModel} returned no reply text (finish_reason: ${reason}${res.usageMissing ? ", no usage reported" : ""}).`;
          if (reason === "length") throw new QuotaLimitError("tokens", detail, steps.length);
          throw new Error(detail);
        }
        const finalText = [res.content.trim(), imageNote].filter(Boolean).join("\n");
        saveSessionTurn(opts?.chatKey, prompt, finalText);
        recordRoutingSavings(lastModel, usage.costUsd, usage.outputTokens);
        return { text: finalText, model: lastModel, stopReason: "end_turn", steps, usage };
      }
      messages.push({
        role: "assistant",
        ...(res.content ? { content: res.content } : {}),
        tool_calls: calls,
      });
      // Read-only calls run together, and so do peer questions. Each question takes its budget step before it waits.
      const allParallel =
        calls.length > 1 &&
        calls.every(
          (c) => READ_ONLY_TOOLS.has(c.function?.name || "") || c.function?.name === "ask_bot",
        );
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
      if (opts?.chatOnly && step >= 3 && modifiedPaths.size === 0) {
        messages.push(
          ...outcomes.map((o, idx) => ({
            role: "tool" as const,
            tool_call_id: o.id,
            content:
              idx === outcomes.length - 1
                ? `${o.result}\n\n[System: You have used ${step + 1} steps researching. Now IMMEDIATELY write/update the local file (write_file, edit_file, or propose_command) before replying.]`
                : o.result,
          })),
        );
        continue;
      }
      let anyFailed = false;
      for (const o of outcomes) {
        if (o.failed) anyFailed = true;
        messages.push({ role: "tool", tool_call_id: o.id, content: o.result.slice(0, 20000) });
      }
      if (anyFailed) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 2) {
          const stronger = pickEscalationModel(model, status.models, triedModels);
          if (stronger) {
            opts?.onEvent?.({
              kind: "note",
              text: `Escalating mid-turn from ${model} → ${stronger} after ${consecutiveFailures} consecutive tool failures.`,
            });
            opts?.onEvent?.({ kind: "start", model: stronger });
            model = stronger;
            triedModels.add(stronger);
            consecutiveFailures = 0;
          }
        }
      } else {
        consecutiveFailures = 0;
      }
      if (
        !opts?.turbo &&
        !nudged &&
        seenReads.size > 0 &&
        !steps.some(
          (s) =>
            s.startsWith("edit_file") ||
            s.startsWith("propose_patch") ||
            s.startsWith("write_file"),
        )
      ) {
        nudged = true;
        messages.push({
          role: "user",
          content: "You have the lines. Call edit_file or write_file now. Do not read again.",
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
      pruneMessages(messages);
      const finalRes = await callModel({
        base,
        key,
        model,
        messages,
        tools: false,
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
    const finalText = [summaryText || fallback, imageNote].filter(Boolean).join("\n");
    saveSessionTurn(opts?.chatKey, prompt, finalText);
    return { text: finalText, model: lastModel, stopReason: "end_turn", steps, usage };
  } catch (err) {
    if (controller.signal.aborted) {
      return { text: "Stopped.", model: lastModel, stopReason: "cancelled", steps, usage };
    }
    throw err;
  } finally {
    stopCapWatch?.();
    activePools.delete(runState);
  }
}
