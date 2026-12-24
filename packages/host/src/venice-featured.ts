import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { access, mkdir, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readVeniceKey } from "./venice-key.js";

const execFileAsync = promisify(execFile);

export const VENICE_MODELS_URL = "https://api.venice.ai/api/v1/models";

/**
 * Models Venice has retired. A saved list can still hold them from before the retirement, so they are dropped
 * before the pool uses any list. The daily Venice check also records the ids it sees Venice stop listing
 * (persistedRetiredVeniceIds), so a later retirement is dropped without a code change.
 */
export const VENICE_RETIRED_MODELS: readonly { id: string; retiredOn: string }[] = [
  { id: "minimax-m2-5", retiredOn: "2026-12-03" },
  // Venice stopped listing it. retiredOn is the day Iris's saved list dropped it (commit df7bb28), not Venice's own end date.
  { id: "z-ai-glm-5-turbo", retiredOn: "2026-12-19" },
];

const RETIRED_VENICE_IDS = new Set(VENICE_RETIRED_MODELS.map((m) => m.id));

/** The worker list the daily Venice check keeps in the repo's phone assets (scripts/refresh-benchmarks.mjs). */
const WORKER_LIST_PATH = fileURLToPath(
  new URL("../../../apps/phone/www/venice-models.json", import.meta.url),
);

/**
 * The ids the daily Venice check recorded as retired (its `retiredModels`). Empty when the file is missing or damaged,
 * so a packaged build still drops the built-in list.
 */
export function persistedRetiredVeniceIds(path: string = WORKER_LIST_PATH): string[] {
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { retiredModels?: unknown };
    if (!Array.isArray(parsed.retiredModels)) return [];
    return parsed.retiredModels
      .map((r) => (r && typeof r === "object" ? (r as { id?: unknown }).id : undefined))
      .filter((id): id is string => typeof id === "string" && id.length > 0);
  } catch {
    return [];
  }
}

/**
 * The recorded retirements that today's live Venice list does not show. A record kept from an earlier day yields to a
 * live listing, so a model Venice briefly left off its list stays in the pool once it is listed again.
 */
export function recordedRetiredNotLive(
  recorded: readonly string[],
  live: readonly string[],
): string[] {
  const listed = new Set(live);
  return recorded.filter((id) => !listed.has(id));
}

/** The list without the models Venice has retired: the built-in list plus any extra ids. Order is kept. */
export function dropRetiredVeniceModels(
  ids: readonly string[],
  extraRetired: readonly string[] = [],
): string[] {
  const retired = new Set([...RETIRED_VENICE_IDS, ...extraRetired]);
  return ids.filter((id) => !retired.has(id));
}

export const FEATURED_LINKS = {
  veniceHome: "https://venice.ai",
  veniceQuickstart: "https://docs.venice.ai/overview/getting-started",
  veniceApiKey: "https://docs.venice.ai/guides/getting-started/generating-api-key",
  veniceReferralHelp:
    "https://veniceaihelp.zendesk.com/hc/en-gb/articles/4530102972447-Venice-Referral-Program-How-does-it-work",
  litellmQuickstart: "https://docs.litellm.ai/docs/proxy/quick_start",
  litellmConfigs: "https://docs.litellm.ai/docs/proxy/configs",
  opencodeHome: "https://opencode.ai",
  opencodeDocs: "https://opencode.ai/docs",
  veniceOpenCode: "https://docs.venice.ai/guides/integrations/opencode",
  litellmOpenCode: "https://docs.litellm.ai/docs/tutorials/opencode_integration",
  llmBenchmark: "https://llmbenchmark.ai/leaderboard",
} as const;

export const WHY_FEATURED_HINTS = [
  "One credit pool instead of many subscriptions: Claude, Gemini, Grok, DeepSeek, Qwen, GLM, Kimi, and MiniMax M3/M4 from one top-up.",
  "No gateway tax: Venice charges published rates and self-hosted LiteLLM adds 0% fee.",
  "Quality parity: same frontier models as commercial tools, backed by OpenCode and daily LLMBenchmark rankings.",
  "Real usage dial: LiteLLM tracks actual spend, budgets, and per-model usage.",
  "Privacy-friendly: Venice emphasizes private inference and keys stay local on your machine.",
] as const;

export type VeniceLiveInventory = {
  models: string[];
  usdBalance: number | null;
  diemBalance: number | null;
  bundledCredits: number | null;
  accessPermitted: boolean | null;
  nextEpochBegins: string | null;
  /** Venice answered 401 for this key, so the key is not valid. Not set when the check could not run. */
  keyRejected?: boolean;
};

/** Venice has no weekly/hourly window — only a prepaid balance. Warn / top up around this floor. */
export const VENICE_RECHARGE_AT_USD = 10;

/**
 * Soft ring fill for Venice: full when the balance covers a typical top-up ($25), empty at $0.
 * The chip shows the dollar amount; this only colours the ring.
 */
export const VENICE_RING_FULL_USD = 25;

/** Remaining-dollar display and a soft ring %, plus a low-balance note when under the recharge floor. */
export function veniceMeterFromBalance(usd: number | null): {
  remainingUsd: number | null;
  d7Left: number | null;
  models: string;
  low: boolean;
} {
  if (usd == null || !Number.isFinite(usd)) {
    return { remainingUsd: null, d7Left: null, models: "Connected", low: false };
  }
  const remainingUsd = Math.max(0, usd);
  const d7Left = Math.max(
    0,
    Math.min(100, Math.round((remainingUsd / VENICE_RING_FULL_USD) * 100)),
  );
  const low = remainingUsd < VENICE_RECHARGE_AT_USD;
  const models = low
    ? `$${remainingUsd.toFixed(2)} left · recharge at $${VENICE_RECHARGE_AT_USD}`
    : `$${remainingUsd.toFixed(2)} USD remaining`;
  return { remainingUsd, d7Left, models, low };
}

let veniceCache: { at: number; data: VeniceLiveInventory } | null = null;

/** Fetch live Venice models + balance/epoch from Venice API (60s TTL cache). */
export async function fetchVeniceLiveInventory(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<VeniceLiveInventory | null> {
  const key = apiKey.trim();
  if (!key) return null;
  if (veniceCache && Date.now() - veniceCache.at < 60_000) return veniceCache.data;
  const headers = { Authorization: `Bearer ${key}` };
  try {
    const [mRes, rRes] = await Promise.all([
      fetchImpl(VENICE_MODELS_URL, { headers }),
      fetchImpl("https://api.venice.ai/api/v1/api_keys/rate_limits", { headers }),
    ]);
    const models = mRes.ok
      ? (((await mRes.json()) as { data?: Array<{ id?: string }> }).data ?? [])
          .map((m) => String(m.id ?? ""))
          .filter(Boolean)
      : [];
    let usdBalance: number | null = null;
    let diemBalance: number | null = null;
    let bundledCredits: number | null = null;
    let accessPermitted: boolean | null = null;
    let nextEpochBegins: string | null = null;
    if (rRes.ok) {
      const rJson = (await rRes.json()) as {
        data?: {
          accessPermitted?: boolean;
          balances?: { USD?: number; DIEM?: number; BUNDLED_CREDITS?: number };
          nextEpochBegins?: string;
        };
      };
      if (typeof rJson.data?.accessPermitted === "boolean")
        accessPermitted = rJson.data.accessPermitted;
      if (typeof rJson.data?.balances?.USD === "number") usdBalance = rJson.data.balances.USD;
      if (typeof rJson.data?.balances?.DIEM === "number") diemBalance = rJson.data.balances.DIEM;
      if (typeof rJson.data?.balances?.BUNDLED_CREDITS === "number")
        bundledCredits = rJson.data.balances.BUNDLED_CREDITS;
      if (typeof rJson.data?.nextEpochBegins === "string")
        nextEpochBegins = rJson.data.nextEpochBegins;
    }
    const data: VeniceLiveInventory = {
      models,
      usdBalance,
      diemBalance,
      bundledCredits,
      accessPermitted,
      nextEpochBegins,
      keyRejected: mRes.status === 401 || rRes.status === 401,
    };
    veniceCache = { at: Date.now(), data };
    return data;
  } catch {
    return veniceCache?.data ?? null;
  }
}

/** Validate a Venice API key against https://api.venice.ai/api/v1/models without ever logging the key. */
export async function validateVeniceApiKey(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; modelCount: number; models: string[]; error?: string }> {
  const trimmed = apiKey.trim();
  if (!trimmed) return { ok: false, modelCount: 0, models: [], error: "Venice API key is empty." };
  try {
    const res = await fetchImpl(VENICE_MODELS_URL, {
      headers: { Authorization: `Bearer ${trimmed}` },
    });
    if (!res.ok) {
      return { ok: false, modelCount: 0, models: [], error: `Venice returned HTTP ${res.status}` };
    }
    const json = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (json.data ?? []).map((m) => String(m.id ?? "")).filter(Boolean);
    return { ok: true, modelCount: models.length, models };
  } catch (err) {
    return {
      ok: false,
      modelCount: 0,
      models: [],
      error: err instanceof Error ? err.message : "Network error validating Venice key",
    };
  }
}

/** Generate a LiteLLM config.yaml with Venice as the primary OpenAI-compatible provider. */
export function buildLiteLlmVeniceConfig(): string {
  return [
    "model_list:",
    "  - model_name: venice/*",
    "    litellm_params:",
    "      model: openai/*",
    "      api_base: https://api.venice.ai/api/v1",
    "      api_key: os.environ/VENICE_API_KEY",
    "",
    "general_settings:",
    "  master_key: os.environ/LITELLM_MASTER_KEY",
    "",
  ].join("\n");
}

/** Generate an opencode.json pointing at the local LiteLLM proxy (or direct Venice). */
export function buildOpenCodeLiteLlmConfig(opts?: {
  baseURL?: string;
  defaultModel?: string;
}): string {
  const baseURL = opts?.baseURL ?? "http://localhost:4000/v1";
  const cfg: Record<string, unknown> = {
    $schema: "https://opencode.ai/config.json",
    provider: {
      litellm: {
        npm: "@ai-sdk/openai-compatible",
        name: "LiteLLM",
        options: { baseURL },
      },
    },
  };
  if (opts?.defaultModel) {
    cfg.model = opts.defaultModel;
  }
  return JSON.stringify(cfg, null, 2) + "\n";
}

export type VeniceStackStatus = {
  veniceKey: boolean;
  litellmInstalled: boolean;
  litellmRunning: boolean;
  opencodeInstalled: boolean;
  opencodeConfigured: boolean;
};

export type VeniceSetupResult = {
  ok: boolean;
  modelCount: number;
  steps: string[];
  stack?: VeniceStackStatus;
  error?: string;
};

async function hasBinary(cmd: string): Promise<boolean> {
  try {
    await execFileAsync(process.platform === "win32" ? "where" : "which", [cmd], {
      windowsHide: true,
    });
    return true;
  } catch {
    return false;
  }
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

/** Check live readiness of Venice key, LiteLLM, and OpenCode on the host PC. */
export async function checkVeniceStackStatus(
  fetchImpl: typeof fetch = fetch,
): Promise<VeniceStackStatus> {
  const veniceKey = Boolean(readVeniceKey());
  const [litellmInstalled, opencodeInstalled, opencodeConfigured] = await Promise.all([
    hasBinary("litellm"),
    hasBinary("opencode"),
    fileExists(join(homedir(), ".config", "opencode", "opencode.json")),
  ]);
  let litellmRunning = false;
  try {
    const r = await fetchImpl("http://127.0.0.1:4000/health/liveliness");
    litellmRunning = r.ok;
  } catch {
    litellmRunning = false;
  }
  return { veniceKey, litellmInstalled, litellmRunning, opencodeInstalled, opencodeConfigured };
}

/**
 * Automated one-click setup on the host PC:
 * 1. Validates VENICE_API_KEY against Venice /api/v1/models (never logs the key)
 * 2. Persists VENICE_API_KEY + LITELLM_MASTER_KEY to process.env and Windows User env
 * 3. Writes ~/.iris/litellm-config.yaml and ~/.config/opencode/opencode.json
 * 4. Installs litellm[proxy] if missing and starts litellm on port 4000 if not already listening
 */
export async function runVeniceAutomatedSetup(
  apiKey: string,
  fetchImpl: typeof fetch = fetch,
  onStackUpdate?: (stack: VeniceStackStatus) => void,
): Promise<VeniceSetupResult> {
  const steps: string[] = [];
  const check = await validateVeniceApiKey(apiKey, fetchImpl);
  if (!check.ok) {
    return { ok: false, modelCount: 0, steps, error: check.error ?? "Invalid Venice API key." };
  }
  steps.push(`Validated Venice key (${check.modelCount} models available)`);

  const trimmed = apiKey.trim();
  const masterKey =
    process.env.LITELLM_MASTER_KEY?.trim() || `sk-iris-${randomBytes(16).toString("hex")}`;
  process.env.VENICE_API_KEY = trimmed;
  process.env.LITELLM_MASTER_KEY = masterKey;

  const home = homedir();
  const irisDir = join(home, ".iris");
  const litellmCfg = join(irisDir, "litellm-config.yaml");
  const ocDir = join(home, ".config", "opencode");
  const ocCfg = join(ocDir, "opencode.json");

  // Run env save + config writes in parallel so the user gets instant feedback (~1s).
  await Promise.all([
    mkdir(irisDir, { recursive: true }).then(() =>
      writeFile(litellmCfg, buildLiteLlmVeniceConfig(), "utf8"),
    ),
    mkdir(ocDir, { recursive: true }).then(() =>
      writeFile(ocCfg, buildOpenCodeLiteLlmConfig({ baseURL: "http://localhost:4000/v1" }), "utf8"),
    ),
    process.platform === "win32"
      ? Promise.all([
          execFileAsync("setx", ["VENICE_API_KEY", trimmed], { windowsHide: true }).catch(() => {}),
          execFileAsync("setx", ["LITELLM_MASTER_KEY", masterKey], { windowsHide: true }).catch(
            () => {},
          ),
        ])
      : Promise.resolve(),
  ]);
  steps.push("Saved keys & wrote LiteLLM + OpenCode configs");

  const stack = await checkVeniceStackStatus(fetchImpl);
  if (stack.litellmRunning) {
    steps.push("LiteLLM proxy already running on :4000");
  } else {
    steps.push(
      stack.litellmInstalled
        ? "Starting LiteLLM on :4000…"
        : "Installing & starting LiteLLM in background…",
    );
    // Background install/start so key verification never blocks the UI.
    void (async () => {
      let hasLitellm = stack.litellmInstalled;
      if (!hasLitellm) {
        try {
          await execFileAsync("uv", ["tool", "install", "litellm[proxy]"], {
            windowsHide: true,
            timeout: 180_000,
          });
          hasLitellm = true;
        } catch {
          // Config write failure leaves hasLitellm false; the proxy is simply not started.
        }
      }
      if (hasLitellm) {
        try {
          const child = spawn("litellm", ["--config", litellmCfg, "--port", "4000"], {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
            env: { ...process.env, VENICE_API_KEY: trimmed, LITELLM_MASTER_KEY: masterKey },
          });
          child.unref();
        } catch {
          // Spawning LiteLLM is best-effort; the host still works without the proxy.
        }
      }
      if (onStackUpdate) {
        onStackUpdate(await checkVeniceStackStatus(fetchImpl));
      }
    })();
  }

  return { ok: true, modelCount: check.modelCount, steps, stack };
}
