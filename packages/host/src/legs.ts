import { existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { irisHome } from "./iris-home.js";
import { locateLlamaServerBinary } from "./llamacpp-server.js";
import { findLlamacppCatalogEntry } from "./llamacpp-catalog.js";
import { readSelectedLlamacppModel } from "./llamacpp-install.js";
import { voiceEngineStatus, type VoiceStatus } from "./voice-install.js";
import { REPLIT_LEG_REASON, replitLegStatus } from "./replit-leg.js";
import {
  processNameProbe,
  probeCursorLeg,
  candidacyFlags,
  grokCreditInventory,
  pickForPreset,
  scrapeCursorUsageChip,
  type CreditProbe,
} from "@iris/adapter-cursor";
import {
  cachedClaudeUsage,
  claudeCliStatus,
  claudeOauthUsage,
  hasClaudeCredentials,
} from "@iris/adapter-claude";
import { claudeHasRoom } from "./leg-room.js";
import { readAntigravityActiveModel, scrapeAntigravityUsage } from "@iris/adapter-antigravity";
import { readCursorQuota, readGrokQuota, type UsageResult } from "@iris/usage";
import { CLAUDE_USAGE_EVERY_MS, createUsageRefresher } from "./usage-refresher.js";
import { antigravityGroups } from "./antigravity-meters.js";
import { readAntigravityQuota, type AgQuotaResult } from "./antigravity-quota.js";
import { applyCliMeters, cursorAccountBase } from "./cli-meters.js";
import { jevUsageProduct } from "./usage-products.js";
import { getLatestJevTelemetry, readJevApiKey } from "./supervisor/systemone.js";
import { cliLegReadiness } from "./cli-leg-shared.js";
import {
  disconnectedLegs,
  gateLegModels,
  isLegDisconnected,
  withDisconnectedLegs,
} from "./leg-disconnect.js";
import { probeCodexStatus } from "./codex-leg.js";
import { probeMuseStatus } from "./muse-leg.js";
import { safeProbe } from "./exec-cli-safe.js";
import { createReadingKeeper, type ReadingKeeper } from "./reading-keeper.js";
import { signInLost } from "./leg-signin-memory.js";
import { ladderInventory, ladderLabel } from "./model-ladder.js";
import { listFeasibleLocalModels } from "./local-llm-catalog.js";
import { defaultRunner, probeHardware, type HardwareReport } from "./image-hardware.js";
import { creditHolds } from "./credit-memory.js";
import { applyUsageHolds, familyOf } from "./quota-holds.js";
import { readActionsMinutes } from "./actions-minutes.js";
import { probeGithubAuth } from "./github-auth.js";
import { claudeUsageRow } from "./claude-usage-row.js";
import {
  dropRetiredVeniceModels,
  fetchVeniceLiveInventory,
  persistedRetiredVeniceIds,
  recordedRetiredNotLive,
  veniceMeterFromBalance,
} from "./venice-featured.js";
import { opencodeLegState, veniceLegState } from "./leg-auth-state.js";
import { probePoolProxy, type PoolProxyState } from "./pool-runtime.js";
import { readVeniceKey } from "./venice-key.js";
import { legContextPct } from "./cli-leg-context.js";
import {
  chooseVeniceModels,
  recallVeniceModels,
  rememberVeniceModels,
  veniceHome,
} from "./venice-models-cache.js";
import { pickBestAvailable } from "@iris/router";

const execFileAsync = promisify(execFile);

/** All product legs — connected ones get green dots; others open Add wizard. */
export const LEG_CATALOG = [
  {
    id: "venice",
    label: "Venice (LiteLLM + OpenCode)",
    setup:
      "Featured: paste VENICE_API_KEY in Setup, start local LiteLLM proxy (:4000), and run OpenCode headless.",
  },
  {
    id: "cursor",
    label: "Cursor",
    setup: "Install the Cursor CLI and sign in. Setup sheet does both for you.",
  },
  {
    id: "claude",
    label: "Claude Code",
    setup:
      "Install the Claude Code CLI and sign in with your claude.ai plan. Free plan uses cloud models only.",
  },
  {
    id: "antigravity",
    label: "Antigravity",
    setup: "Install the Antigravity CLI and sign in. Setup sheet does both for you.",
  },
  {
    id: "grok",
    label: "Grok Build",
    setup: "Install Grok Build and sign in. Setup sheet does both for you.",
  },
  {
    id: "codex",
    label: "OpenAI Codex",
    setup:
      "npm i -g @openai/codex && codex login (or set OPENAI_API_KEY, Bedrock, or Vertex credentials). Runs headless on CLI.",
  },
  {
    id: "muse",
    label: "Muse Code",
    setup:
      "Install Muse Code CLI (`muse`), set META_API_KEY in ~/.iris/litellm.env (or sign in via ~/.muse). Runs headless via `muse exec --json`.",
  },
  {
    id: "opencode",
    label: "OpenCode (DeepSeek)",
    setup: "npm i -g opencode-ai && set DEEPSEEK_API_KEY. Runs headless via `opencode acp`.",
  },
  {
    id: "aider",
    label: "Aider (DeepSeek)",
    setup: "pip install aider-chat && set DEEPSEEK_API_KEY. Runs headless via `aider --yes`.",
  },
  {
    id: "cline",
    label: "Cline CLI (DeepSeek)",
    setup: "npm i -g cline && set DEEPSEEK_API_KEY. Runs headless via CLI.",
  },
  {
    id: "kiro",
    label: "Kiro",
    setup:
      "Install the Kiro CLI and sign in with `kiro-cli login`, or paste KIRO_API_KEY (Kiro Pro+). Setup sheet does both for you.",
  },
  {
    id: "fx",
    label: "fx",
    setup:
      "Install fx on macOS or Linux and sign in with `fx login`. fx has no Windows installer. Setup sheet does the rest.",
  },
  {
    id: "copilot",
    label: "GitHub Copilot",
    setup:
      "Install the Copilot CLI and sign in with `copilot login`, or paste COPILOT_GITHUB_TOKEN. Setup sheet does both for you.",
  },
  {
    id: "pi",
    label: "Pi",
    setup:
      "Install Pi and the pi-acp adapter, then run `pi` and type /login. Needs Node.js 22.19 or newer. Setup sheet does the rest.",
  },
  {
    id: "gemini",
    label: "Gemini CLI",
    setup:
      "Install `@google/gemini-cli` and sign in or set GEMINI_API_KEY. Runs headless via `gemini --acp`.",
  },
  {
    id: "goose",
    label: "Goose",
    setup: "Install Block Goose CLI and configure provider keys. Runs headless via `goose acp`.",
  },
  {
    id: "qwen-code",
    label: "Qwen Code",
    setup:
      "Install Qwen Code CLI and set DASHSCOPE_API_KEY or OpenAI-compatible env. Runs via `qwen --acp`.",
  },
  {
    id: "llamacpp",
    label: "llama.cpp (local)",
    setup:
      "Install llama.cpp (`winget install ggml.llamacpp`) and download Muse Glimmer 1.5 below (runs on :8080).",
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    setup: "Install Ollama and pull a local model below, or start `ollama serve` on :11434.",
  },
  {
    id: "comfyui",
    label: "ComfyUI (Image & Video)",
    setup: "Start ComfyUI on :8188 to enable local image and video generation.",
  },
  {
    id: "audio",
    label: "Audio / Voice (Kokoro)",
    setup: "Install Kokoro 82M in Settings → Audio / Voice for local speech synthesis.",
  },
  {
    id: "replit",
    label: "Replit (Free Mode · UI handoff)",
    setup: REPLIT_LEG_REASON,
  },
] as { id: string; label: string; setup: string }[];

export type OllamaDaemonStatus = {
  online: boolean;
  models: string[] | null;
};

/**
 * Probes local Ollama `/api/tags`, distinguishing a running daemon with 0 models (`online: true, models: []`)
 * from a refused/offline daemon (`online: false, models: []`) or timeout/error (`online: false, models: null`).
 */
export async function probeOllamaDaemonStatus(
  fetchImpl: typeof fetch = fetch,
): Promise<OllamaDaemonStatus> {
  try {
    const res = await fetchImpl("http://127.0.0.1:11434/api/tags", {
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return { online: false, models: null };
    const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    const models = (data.models ?? []).map((m) => (m.name || m.model || "").trim()).filter(Boolean);
    return { online: true, models };
  } catch (err) {
    const name = (err as { name?: unknown } | null)?.name;
    return name === "TimeoutError" || name === "AbortError"
      ? { online: false, models: null }
      : { online: false, models: [] };
  }
}

async function probeComfyOnline(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  const base = (process.env.COMFYUI_URL || "http://127.0.0.1:8188").replace(/\/+$/, "");
  try {
    const res = await fetchImpl(`${base}/system_stats`, {
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * The models Ollama reports, or null when the answer did not come: the request ran out of time, or Ollama replied with
 * an error. A refused connection is a real answer (Ollama is not running), so it gives an empty list.
 */
export async function probeOllamaModelsKnown(
  fetchImpl: typeof fetch = fetch,
): Promise<string[] | null> {
  return (await probeOllamaDaemonStatus(fetchImpl)).models;
}

/** The models Ollama reports; an empty list when the answer did not come. */
export async function probeOllamaModels(fetchImpl: typeof fetch = fetch): Promise<string[]> {
  return (await probeOllamaModelsKnown(fetchImpl)) ?? [];
}

export async function listProcessNames(): Promise<string[]> {
  try {
    if (process.platform === "win32") {
      const { stdout } = await execFileAsync("tasklist", ["/FO", "CSV", "/NH"], {
        windowsHide: true,
        encoding: "utf8",
        timeout: 2_500,
      });
      return stdout
        .split(/\r?\n/)
        .map((line) => {
          const m = line.match(/^"([^"]+)"/);
          return m?.[1] ?? "";
        })
        .filter(Boolean);
    }
    const { stdout } = await execFileAsync("ps", ["-eo", "comm="], {
      encoding: "utf8",
      timeout: 2_500,
    });
    return stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function cursorCredits(): CreditProbe {
  // Equal ranks so status.model stays the balanced default, not xhigh by score.
  const models = grokCreditInventory(1).map((m) => ({
    id: m.id,
    remainingPct: m.remainingPct,
    rank: 1,
  }));
  const best = pickForPreset("balanced");
  return {
    snapshot: () => ({
      remainingPct: 1,
      bestModel: best.id,
      models,
    }),
  };
}

async function antigravityReachable(): Promise<boolean> {
  try {
    const res = await fetch("http://127.0.0.1:9000/json/version", {
      signal: AbortSignal.timeout(1500),
    });
    return res.ok;
  } catch {
    return false;
  }
}

type UsageReading = {
  live: Awaited<ReturnType<typeof scrapeCursorUsageChip>>;
  anti: Awaited<ReturnType<typeof scrapeAntigravityUsage>>;
  agy: AgQuotaResult | null;
  cursorQuota: UsageResult | null;
  grokQuota: UsageResult | null;
};

const USAGE_PROBE_EVERY_MS = 60_000;
const EMPTY_USAGE_READING: UsageReading = {
  live: null,
  anti: [],
  agy: null,
  cursorQuota: null,
  grokQuota: null,
};

type AntigravityReadiness = Awaited<ReturnType<typeof cliLegReadiness>>;

/**
 * How long the last real reading of a probe is kept for, when a later call of that probe times out. A slow CLI or
 * Ollama call under load then does not switch its leg off, or drop its quota read, for that call.
 */
const PROBE_READING_KEEP_MS = 30 * 60_000;
let readings: ReadingKeeper = createReadingKeeper(PROBE_READING_KEEP_MS);

/** Forgets every kept reading. Tests call it so one test's readings do not reach the next. */
export function forgetProbeReadings(): void {
  readings = createReadingKeeper(PROBE_READING_KEEP_MS);
}

/** Which tools the probes may ask, as the last status found them. The probes read this; a status reply sets it. */
let usageInputs: { antiUp: boolean; agyPath: string | null; grokReady: boolean } = {
  antiUp: false,
  agyPath: null,
  grokReady: false,
};

/** The usage readings, refreshed on the host's timer (startLegUsageRefresh) and never awaited by a status reply. */
const usageReadings = createUsageRefresher<UsageReading>({
  everyMs: USAGE_PROBE_EVERY_MS,
  probe: async () => {
    const { antiUp, agyPath, grokReady } = usageInputs;
    // Independent reads, so they run together rather than one after another.
    const [cursorQuota, anti, agy, grokQuota] = await Promise.all([
      readCursorQuota().catch(() => null),
      antiUp ? scrapeAntigravityUsage().catch(() => []) : Promise.resolve([]),
      agyPath ? readAntigravityQuota(agyPath).catch(() => null) : Promise.resolve(null),
      grokReady ? readGrokQuota().catch(() => null) : Promise.resolve(null),
    ]);
    // Headless Cursor account only: no open-window scraping, so there is no live chip.
    return { ...EMPTY_USAGE_READING, anti, agy, cursorQuota, grokQuota };
  },
});

/**
 * Start the usage readings for as long as the host runs: the probes every minute, and the Claude reading on the same
 * beat, so the dials stay current whether or not a window is polling. Called once by the host.
 */
export function startLegUsageRefresh(): void {
  usageReadings.start();
  setInterval(() => void claudeOauthUsage().catch(() => null), CLAUDE_USAGE_EVERY_MS).unref();
}

/**
 * Whether a command is on the PATH: true, false, or null when the check was cut short by its own timeout, which says
 * nothing about the command.
 */
async function commandExists(bin: string): Promise<boolean | null> {
  try {
    const tool = process.platform === "win32" ? "where.exe" : "which";
    await execFileAsync(tool, [bin], { timeout: 600, windowsHide: true });
    return true;
  } catch (err) {
    return commandCheckAnswer(err);
  }
}

/** The answer a failed command check gives: null when its timeout killed it, false when the command is not found. */
export function commandCheckAnswer(err: unknown): boolean | null {
  return (err as { killed?: unknown } | null)?.killed === true ? null : false;
}

/** The local LiteLLM proxy's own answer. Venice is read separately, so a slow Venice call cannot mark the proxy down. */
function probeLiteLlm(): Promise<PoolProxyState> {
  return probePoolProxy();
}

let cachedHw: { at: number; report: HardwareReport } | null = null;
async function cachedHardware(): Promise<HardwareReport | null> {
  if (cachedHw && Date.now() - cachedHw.at < 60_000) return cachedHw.report;
  const report = await probeHardware({ run: defaultRunner }).catch(() => null);
  if (report) cachedHw = { at: Date.now(), report };
  return report;
}

export type SnapshotLegsOverrides = {
  probeTimeoutMs?: number;
  probeCodex?: typeof probeCodexStatus;
  probeMuse?: typeof probeMuseStatus;
  readCli?: typeof cliLegReadiness;
  probeOllama?: () => Promise<string[] | null>;
  probeBin?: (bin: string) => Promise<boolean | null>;
  readActions?: typeof readActionsMinutes;
  probeGithub?: typeof probeGithubAuth;
};

/**
 * Builds an immediate, zero-wait usage snapshot from already-cached host readings and local config
 * so cold `paired` replies and fallback `status` replies always carry non-empty `usage.products`.
 */
export function fastInitialUsage(now = Date.now()) {
  const usageNow = usageReadings.last()?.value ?? EMPTY_USAGE_READING;
  const base = cursorAccountBase(usageNow.live, usageNow.cursorQuota);
  const usage = { ...base, products: base.products.map((p) => ({ ...p })) };
  for (const product of usageNow.anti) usage.products.push(product);
  const claudeUse = cachedClaudeUsage();
  const claudeAuthed = Boolean(hasClaudeCredentials() || claudeUse);
  const claudeRow = claudeUsageRow({
    reading: claudeUse,
    claudeAuthed,
    holds: Object.entries(creditHolds(now))
      .filter(([id]) => id.startsWith("claude:"))
      .map(([id, minutes]) => `${ladderLabel(id)} out of credits, retry in ${minutes} min`),
    now,
  });
  if (claudeRow) usage.products.push(claudeRow);
  const veniceKey = readVeniceKey();
  if (veniceKey) {
    const meter = veniceMeterFromBalance(null);
    usage.products.push({
      id: "venice",
      program: "venice",
      label: "Venice",
      name: "Venice",
      models: meter.models,
      h5Left: null,
      d7Left: meter.d7Left,
      reset7d: "prepaid",
      h5Disabled: true,
      remainingUsd: meter.remainingUsd,
    });
  }
  if (readJevApiKey()) {
    usage.products.push(jevUsageProduct(getLatestJevTelemetry()));
  }
  applyCliMeters({
    usage,
    live: usageNow.live,
    cursorReady: false,
    antigravityReady: Boolean(usageInputs.agyPath || usageInputs.antiUp),
    antigravityVersion: null,
    antigravityContextPct: legContextPct("antigravity"),
    grokReady: usageInputs.grokReady,
    antiProducts: usageNow.anti,
    agyQuota: usageNow.agy,
    cursorQuota: usageNow.cursorQuota,
    grokQuota: usageNow.grokQuota,
    now,
  });
  usage.source = usage.products.length > 1 ? "chip" : usage.source;
  const holds = applyUsageHolds(usage.products, now);
  for (const product of usage.products) {
    const note = holds.find((hold) => hold.quota === familyOf(product.id))?.note;
    if (note) product.models = `${product.models} · ${note}`;
  }
  return usage;
}

export async function snapshotLegs(overrides: SnapshotLegsOverrides = {}) {
  const capMs = overrides.probeTimeoutMs ?? 3_000;
  // A caller's probeTimeoutMs (a test, for one) caps every probe here, not only the first ones.
  const capOr = (ms: number) => overrides.probeTimeoutMs ?? ms;
  const readCli = overrides.readCli ?? cliLegReadiness;
  const binCheck = overrides.probeBin ?? commandExists;
  const ide = processNameProbe(listProcessNames);
  // Actions minutes and GitHub login do not depend on the rest, so they start now and are awaited where used.
  const actionsP = safeProbe(
    "actions-minutes",
    () => (overrides.readActions ?? readActionsMinutes)(),
    capMs,
    null,
  );
  const githubP = safeProbe(
    "github-auth",
    () => (overrides.probeGithub ?? probeGithubAuth)(),
    capMs,
    { authenticated: false, authLost: false, ghInstalled: false },
  );
  // Antigravity and the Claude CLI read do not depend on each other, so they run together.
  const antiUpCheck = safeProbe(
    "antigravity-http",
    () => antigravityReachable(),
    capOr(1_600),
    false,
  );
  const [antiUp, antiModel, claude] = await Promise.all([
    antiUpCheck,
    antiUpCheck.then((up) =>
      up
        ? safeProbe("antigravity-model", () => readAntigravityActiveModel(), capOr(2_000), null)
        : null,
    ),
    safeProbe("claude-cli-status", () => claudeCliStatus(), capMs, {
      installed: hasClaudeCredentials(),
      loggedIn: hasClaudeCredentials(),
    }),
  ]);
  // Claude usage: answer with the last reading at once, and refresh behind this reply. The refresh is throttled to
  // one live request a minute, so a slow Anthropic usage endpoint never holds up a status reply.
  const claudeUse = cachedClaudeUsage();
  void claudeOauthUsage().catch(() => null);
  const claudeAuthed = Boolean(claude.loggedIn || hasClaudeCredentials() || claudeUse);
  const cursor = await safeProbe("cursor-leg", () => probeCursorLeg(ide, cursorCredits()), capMs, {
    enabled: false,
    reason: "timeout",
  });
  const flags = candidacyFlags(cursor);
  const credits = await safeProbe(
    "cursor-credits",
    () => cursorCredits().snapshot(),
    capOr(1_000),
    {
      remainingPct: 1,
      bestModel: pickForPreset("balanced").id,
      models: [],
    },
  );
  const veniceKey = readVeniceKey();
  const notReadyCli = { ready: false, authLost: false, tool: null } as Awaited<
    ReturnType<typeof cliLegReadiness>
  >;
  // Cursor and Antigravity answer through their command-line tools now. An open window is not needed.
  const [
    cursorCli,
    antigravityCliRaw,
    grokCli,
    codexStatus,
    museStatus,
    ollamaStatusRaw,
    comfyOnline,
    voiceStatus,
    veniceLive,
    proxyState,
    opencodeRaw,
    aiderRaw,
    clineRaw,
  ] = await Promise.all([
    safeProbe("cli-cursor", () => readCli("cursor"), capMs, notReadyCli),
    safeProbe(
      "cli-antigravity",
      async () => {
        const ready = await readCli("antigravity");
        // Kept even when it lands after the cap, so the next snapshot can use it (see the reading keeper).
        readings.record("antigravity", ready, Date.now());
        return ready;
      },
      capMs,
      notReadyCli,
    ),
    safeProbe("cli-grok", () => readCli("grok"), capMs, notReadyCli),
    safeProbe("codex-status", () => (overrides.probeCodex ?? probeCodexStatus)(), capMs, {
      installed: false,
      version: null,
      provider: null,
      defaultModel: "GPT-6.3 Astra",
    }),
    safeProbe("muse-status", () => (overrides.probeMuse ?? probeMuseStatus)(), capMs, {
      installed: false,
      version: null,
      authenticated: false,
      defaultModel: "Muse Spark 1.3",
    }),
    safeProbe<OllamaDaemonStatus>(
      "ollama-models",
      async () => {
        if (overrides.probeOllama) {
          const models = await overrides.probeOllama();
          return { online: models !== null && models.length > 0, models };
        }
        return probeOllamaDaemonStatus();
      },
      capOr(3_000),
      { online: false, models: null },
    ),
    safeProbe("comfyui", () => probeComfyOnline(), capOr(3_000), false),
    safeProbe<VoiceStatus | null>(
      "voice-kokoro",
      () => voiceEngineStatus("kokoro"),
      capOr(3_000),
      null,
    ),
    veniceKey
      ? safeProbe("venice-live", () => fetchVeniceLiveInventory(veniceKey), capMs, null)
      : Promise.resolve(null),
    veniceKey
      ? safeProbe("litellm", () => probeLiteLlm(), capOr(2_000), "timeout")
      : Promise.resolve<PoolProxyState>("not_configured"),
    safeProbe("bin-opencode", () => binCheck("opencode"), capOr(1_000), null),
    safeProbe("bin-aider", () => binCheck("aider"), capOr(1_000), null),
    safeProbe("bin-cline", () => binCheck("cline"), capOr(1_000), null),
  ]);
  // A probe that timed out answers its sentinel (null, or the not-ready object); the last real reading stands in for it.
  const readAt = Date.now();
  const antigravityCli = readings.keep<AntigravityReadiness, AntigravityReadiness>(
    "antigravity",
    antigravityCliRaw,
    notReadyCli,
    notReadyCli,
    readAt,
  );
  const ollamaRaw = ollamaStatusRaw.models;
  const ollamaModels = readings.keep<string[], null>("ollama-models", ollamaRaw, null, [], readAt);
  const ollamaOnline = ollamaStatusRaw.online || ollamaModels.length > 0;
  const opencodeBin = readings.keep<boolean, null>(
    "bin-opencode",
    opencodeRaw,
    null,
    false,
    readAt,
  );
  const aiderBin = readings.keep<boolean, null>("bin-aider", aiderRaw, null, false, readAt);
  const clineBin = readings.keep<boolean, null>("bin-cline", clineRaw, null, false, readAt);
  const veniceHasBalance =
    veniceLive == null || (veniceLive.usdBalance ?? 0) > 0 || (veniceLive.diemBalance ?? 0) > 0;
  const veniceHealthy = veniceLegState(
    { configured: Boolean(veniceKey), live: veniceLive, proxy: proxyState },
    "",
  ).on;
  const rawLegs = LEG_CATALOG.map((meta) => {
    if (meta.id === "cursor") {
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: cursorCli.ready,
        quotaOk: cursorCli.ready,
        available: cursorCli.ready,
        disabledReason: cursorCli.ready
          ? undefined
          : cursorCli.authLost
            ? "auth_lost"
            : "cli_not_ready",
        authLost: Boolean(cursorCli.authLost),
        model: cursorCli.ready ? "via Cursor CLI" : null,
        rank: cursorCli.ready ? 40 : 0,
        enabled: cursorCli.ready,
        connected: cursorCli.ready,
      };
    }
    if (meta.id === "claude") {
      const on = (claude.installed || claudeAuthed) && claudeAuthed;
      const authLost = !on && claude.installed;
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: claudeAuthed,
        quotaOk: on,
        // The 5-hour and weekly windows both have some left; no reading means no room is known.
        quotaRoom: on && claudeHasRoom(claudeUse),
        available: on,
        disabledReason: on ? undefined : authLost ? "auth_lost" : "not_configured",
        authLost,
        model: on ? "claude.ai" : null,
        rank: on ? 25 : 0,
        enabled: on,
        connected: on,
      };
    }
    if (meta.id === "antigravity") {
      const antiReady = antigravityCli.ready || Boolean(antigravityCli.tool?.installed && antiUp);
      const authLost = !antiReady && Boolean(antigravityCli.authLost);
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: antiReady,
        quotaOk: antiReady,
        available: antiReady,
        disabledReason: antiReady ? undefined : authLost ? "auth_lost" : "cli_not_ready",
        authLost,
        model: antiReady ? antiModel || "Claude Sonnet 5.5" : null,
        rank: antiReady ? 30 : 0,
        enabled: antiReady,
        connected: antiReady,
      };
    }
    if (meta.id === "venice") {
      const configured = Boolean(veniceKey);
      const state = veniceLegState({ configured, live: veniceLive, proxy: proxyState }, meta.setup);
      return {
        id: meta.id,
        label: meta.label,
        setup: state.setup,
        hasCredentials: configured,
        quotaOk: veniceHasBalance,
        available: state.on,
        disabledReason: state.on ? undefined : (state.reason ?? undefined),
        authLost: state.authLost,
        model: state.on ? "Venice Pool (LiteLLM)" : null,
        rank: state.on ? 40 : 0,
        enabled: state.on,
        connected: state.on,
      };
    }
    if (meta.id === "codex") {
      const on = codexStatus.provider !== null;
      const authLost = signInLost("codex", on, codexStatus.installed);
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: on,
        quotaOk: on,
        available: on,
        disabledReason: on ? undefined : authLost ? "auth_lost" : "not_configured",
        authLost,
        model: on ? codexStatus.defaultModel : null,
        rank: on ? 20 : 0,
        enabled: on,
        connected: on,
      };
    }
    if (meta.id === "muse") {
      const on = museStatus.installed && museStatus.authenticated;
      const authLost = signInLost("muse", on, museStatus.installed);
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: museStatus.authenticated,
        quotaOk: on,
        available: on,
        disabledReason: on ? undefined : authLost ? "auth_lost" : "not_configured",
        authLost,
        model: on ? museStatus.defaultModel : null,
        rank: on ? 22 : 0,
        enabled: on,
        connected: on,
      };
    }
    if (meta.id === "opencode" || meta.id === "aider" || meta.id === "cline") {
      const hasBin =
        meta.id === "opencode" ? opencodeBin : meta.id === "aider" ? aiderBin : clineBin;
      const hasApi = Boolean(process.env.DEEPSEEK_API_KEY?.trim() || veniceHealthy);
      const state = opencodeLegState({ binInstalled: hasBin, hasApi }, meta.setup);
      return {
        id: meta.id,
        label: meta.label,
        setup: state.setup,
        hasCredentials: hasApi,
        quotaOk: hasApi,
        available: state.on,
        disabledReason: state.on ? undefined : (state.reason ?? undefined),
        authLost: state.authLost,
        model: state.on ? "DeepSeek / Venice" : null,
        rank: state.on ? 18 : 0,
        enabled: state.on,
        connected: state.on,
      };
    }
    if (meta.id === "grok") {
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: grokCli.ready,
        quotaOk: grokCli.ready,
        available: grokCli.ready,
        disabledReason: grokCli.ready ? undefined : "cli_not_ready",
        model: grokCli.ready ? "Grok 4.7" : null,
        rank: grokCli.ready ? 35 : 0,
        enabled: grokCli.ready,
        connected: grokCli.ready,
      };
    }
    if (meta.id === "llamacpp") {
      const binary = locateLlamaServerBinary();
      const selected = readSelectedLlamacppModel(irisHome());
      const modelReady = Boolean(selected && existsSync(selected.modelPath));
      const on = Boolean(binary && modelReady);
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: on,
        quotaOk: on,
        available: on,
        disabledReason: on ? undefined : !binary ? "cli_not_ready" : "not_configured",
        model: modelReady && selected ? selected.modelId : null,
        rank: on ? 16 : 0,
        enabled: on,
        connected: on,
      };
    }
    if (meta.id === "ollama") {
      const hasModels = ollamaModels.length > 0;
      const preview =
        ollamaModels.length > 2
          ? `${ollamaModels.slice(0, 2).join(", ")} (+${ollamaModels.length - 2})`
          : ollamaModels.join(", ");
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: ollamaOnline,
        quotaOk: hasModels,
        available: hasModels,
        disabledReason: ollamaOnline ? undefined : "not_configured",
        model: hasModels ? preview : ollamaOnline ? "Daemon online · 0 models installed" : null,
        rank: hasModels ? 15 : 0,
        enabled: ollamaOnline,
        connected: ollamaOnline,
      };
    }
    if (meta.id === "comfyui") {
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: comfyOnline,
        quotaOk: comfyOnline,
        available: comfyOnline,
        disabledReason: comfyOnline ? undefined : "not_configured",
        model: comfyOnline ? "Image & Video (:8188)" : null,
        rank: 0,
        enabled: comfyOnline,
        connected: comfyOnline,
      };
    }
    if (meta.id === "audio") {
      const installed = Boolean(voiceStatus?.installed);
      const running = Boolean(voiceStatus?.running);
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: installed,
        quotaOk: installed,
        available: installed,
        disabledReason: installed ? undefined : "not_configured",
        model: running
          ? "Kokoro 82M (running :8880)"
          : installed
            ? "Kokoro 82M (installed, idle)"
            : null,
        rank: 0,
        enabled: installed,
        connected: installed,
      };
    }
    if (meta.id === "replit") {
      const rs = replitLegStatus();
      return {
        id: meta.id,
        label: meta.label,
        setup: meta.setup,
        hasCredentials: false,
        quotaOk: false,
        available: false,
        disabledReason: "ui_only_no_api",
        model: `mode: ${rs.state.mode}${rs.cooldownActive ? " (cooldown)" : ""} · handoff: ${rs.launchUrl}`,
        rank: 0,
        enabled: false,
        connected: false,
      };
    }
    return {
      id: meta.id,
      label: meta.label,
      setup: meta.setup,
      hasCredentials: false,
      quotaOk: false,
      available: false,
      disabledReason: "not_configured",
      model: null,
      rank: 0,
      enabled: false,
      connected: false,
    };
  });
  const legs = withDisconnectedLegs(rawLegs, disconnectedLegs());
  const ranked = legs.filter((l) => l.enabled);
  const best = pickBestAvailable(ranked);
  const now = Date.now();
  // The probes run on the host's timer. This reply takes the last reading at once and never waits for one.
  usageInputs = {
    antiUp: Boolean(antiUp),
    agyPath: antigravityCli.tool?.installed ? (antigravityCli.tool?.path ?? null) : null,
    grokReady: Boolean(grokCli.ready),
  };
  const usageLast = usageReadings.last();
  // A reading that has gone two beats without a refresh means the timer stalled, so this reply starts one too.
  if (!usageLast || now - usageLast.at > USAGE_PROBE_EVERY_MS * 2) void usageReadings.refresh();
  const usageNow = usageLast?.value ?? EMPTY_USAGE_READING;
  const live = usageNow.live;
  const agyQuota = usageNow.agy;
  const cursorQuota = usageNow.cursorQuota;
  const base = cursorAccountBase(live, cursorQuota);
  const usage = { ...base, products: base.products.map((p) => ({ ...p })) };
  const antiProducts = usageNow.anti;
  for (const product of antiProducts) usage.products.push(product);
  // A model that Claude Code refused for lack of credits is held for a while; say so in its row.
  const claudeRow = claudeUsageRow({
    reading: claudeUse,
    claudeAuthed,
    holds: Object.entries(creditHolds(Date.now()))
      .filter(([id]) => id.startsWith("claude:"))
      .map(([id, minutes]) => `${ladderLabel(id)} out of credits, retry in ${minutes} min`),
    now: Date.now(),
  });
  if (claudeRow) usage.products.push(claudeRow);
  const actions = await actionsP;
  if (actions) {
    const left = Math.max(0, actions.included - actions.used);
    usage.products.push({
      id: "actions",
      program: "actions",
      label: "GitHub Actions",
      name: "GitHub Actions",
      models: `${left} of ${actions.included} minutes left`,
      h5Left: null,
      d7Left: actions.leftPct,
      reset7d: "included",
      h5Disabled: true,
    });
  }
  // The live list is saved, so a Venice outage keeps the models this key reaches on the ladder. Without it the
  // pool would fall back to a short list with no Anthropic, OpenAI or Google models.
  const veniceLiveIds = veniceLive?.models ?? [];
  if (veniceKey) rememberVeniceModels(veniceHome(), veniceLiveIds);
  const veniceIds = dropRetiredVeniceModels(
    chooseVeniceModels(veniceLiveIds, veniceKey ? recallVeniceModels(veniceHome()) : []),
    recordedRetiredNotLive(persistedRetiredVeniceIds(), veniceLiveIds),
  );
  if (veniceKey) {
    const meter = veniceMeterFromBalance(veniceLive?.usdBalance ?? null);
    const diem =
      veniceLive?.diemBalance != null && Number.isFinite(veniceLive.diemBalance)
        ? ` · ${veniceLive.diemBalance.toFixed(2)} DIEM`
        : "";
    const cnt = veniceLive?.models?.length ? ` · ${veniceLive.models.length} models` : "";
    usage.products.push({
      id: "venice",
      program: "venice",
      label: "Venice",
      name: "Venice",
      models: `${meter.models}${diem}${cnt}`,
      h5Left: null,
      d7Left: meter.d7Left,
      reset7d: meter.low ? `recharge @ $10` : "prepaid",
      h5Disabled: true,
      remainingUsd: meter.remainingUsd,
    });
  }
  if (readJevApiKey()) {
    usage.products.push(jevUsageProduct(getLatestJevTelemetry()));
  }
  applyCliMeters({
    usage,
    live,
    cursorReady: cursorCli.ready,
    antigravityReady: antigravityCli.ready,
    antigravityVersion: antigravityCli.tool?.version ?? null,
    antigravityContextPct: legContextPct("antigravity"),
    // The Grok Build meter shows only when Grok Build is ready, so an unused CLI adds no dial.
    grokReady: grokCli.ready,
    antiProducts,
    agyQuota,
    cursorQuota,
    grokQuota: usageNow.grokQuota,
    now: Date.now(),
  });
  usage.source = usage.products.length > 1 ? "chip" : usage.source;
  // A family whose 5-hour or weekly window is empty is held until that window resets. The note goes on its meter.
  const holds = applyUsageHolds(usage.products, now);
  for (const product of usage.products) {
    const note = holds.find((hold) => hold.quota === familyOf(product.id))?.note;
    if (note) product.models = `${product.models} · ${note}`;
  }
  const antiReady =
    antigravityCli.ready ||
    Boolean(antigravityCli.tool?.installed && (agyQuota?.ok || antiProducts.length > 0 || antiUp));
  const antiLeg = legs.find((l) => l.id === "antigravity");
  if (antiLeg && antiReady && !antiLeg.connected) {
    antiLeg.hasCredentials = true;
    antiLeg.quotaOk = true;
    antiLeg.available = true;
    antiLeg.disabledReason = undefined;
    antiLeg.authLost = false;
    antiLeg.model = antiModel || "Claude Sonnet 5.5";
    antiLeg.rank = 30;
    antiLeg.enabled = true;
    antiLeg.connected = true;
  }
  const cursorLeft = usage.products.find((p) => p.id === "cursor")?.d7Left ?? null;
  const antiGroups = antigravityGroups(usage.products, agyQuota?.ok ? agyQuota.quota : null);
  const hw = await safeProbe("hardware", () => cachedHardware(), capOr(2_500), null);
  if (!usage.products.length) {
    usage.products.push(...fastInitialUsage(now).products);
  }
  const ollamaAvailableModels = hw
    ? listFeasibleLocalModels(hw, false)
        .filter((m) => Boolean(m.aaKey))
        .map((m) => m.id)
    : [];
  const llamacppBinary = locateLlamaServerBinary();
  const llamacppSel = readSelectedLlamacppModel(irisHome());
  const llamacppModels =
    llamacppBinary && llamacppSel && existsSync(llamacppSel.modelPath)
      ? [
          {
            id: llamacppSel.modelId,
            label: findLlamacppCatalogEntry(llamacppSel.modelId)?.label ?? llamacppSel.modelId,
          },
        ]
      : [];
  const inventory = ladderInventory({
    cursorLeft,
    groups: antiGroups,
    claudeOn: claude.loggedIn || Boolean(claudeUse),
    antiOn: antiReady,
    grokOn: grokCli.ready,
    cursorOn: !isLegDisconnected("cursor"),
    museOn: museStatus.installed && museStatus.authenticated,
    codexOn: codexStatus.installed && codexStatus.provider !== null,
    poolOn: !isLegDisconnected("venice"),
    poolModels: veniceIds.map((id) => `venice/${id}`),
    ollamaModels: gateLegModels("ollama", ollamaModels),
    ollamaAvailableModels: gateLegModels("ollama", ollamaAvailableModels),
    llamacppModels: gateLegModels("llamacpp", llamacppModels),
    creditsOut: creditHolds(Date.now()),
  });
  const githubAuth = await githubP;
  return {
    legs,
    bestLeg: best,
    cursor,
    models: inventory,
    poolModels:
      veniceIds.length > 0
        ? veniceIds.map((id) => `venice/${id}`)
        : ["venice/z-ai-glm-5-3", "venice/deepseek-v4-1-flash", "venice/qwen-3-6-plus"],
    ollamaModels,
    ollamaAvailableModels,
    llamacppModels,
    usage,
    antiGroups,
    pickedModel: flags.model ?? credits.bestModel ?? pickForPreset("balanced").id,
    githubAuth,
  };
}
