import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseEnvText } from "./cloud-coding.js";
import { loadEncryptedLegKeys } from "./os-keychain.js";

export type SyncedCloudKeys = Partial<
  Record<
    | "venice"
    | "openai"
    | "deepseek"
    | "anthropic"
    | "gemini"
    | "cursor"
    | "claudeAgent"
    | "claudeEnvironment"
    | "antigravityAgent"
    | "copilot"
    | "codex"
    | "codexBaseUrl"
    | "devin"
    | "jules"
    | "openhands"
    | "openhandsUrl",
    string
  >
>;

export interface OfflineCloudTurn {
  id: string;
  prompt: string;
  reply: string;
  provider: string;
  model: string;
  tokens?: number;
  costUsd?: number;
  ts: number;
  chatId?: string;
}

const KEY_ENV_MAP: Record<keyof SyncedCloudKeys, string> = {
  venice: "VENICE_API_KEY",
  openai: "OPENAI_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  gemini: "GEMINI_API_KEY",
  cursor: "CURSOR_API_KEY",
  claudeAgent: "CLAUDE_AGENT_ID",
  claudeEnvironment: "CLAUDE_ENVIRONMENT_ID",
  antigravityAgent: "ANTIGRAVITY_AGENT_ID",
  copilot: "GITHUB_TOKEN",
  codex: "CODEX_API_KEY",
  codexBaseUrl: "CODEX_API_BASE",
  devin: "DEVIN_API_KEY",
  jules: "JULES_API_KEY",
  openhands: "OPENHANDS_API_KEY",
  openhandsUrl: "OPENHANDS_API_URL",
};

function readJsonRecord(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  try {
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof v === "string" && v.trim()) out[k] = v.trim();
    }
    return out;
  } catch {
    return {};
  }
}

export function readSyncedCloudKeys(
  irisHome: string = process.env.IRIS_HOME || join(homedir(), ".iris"),
  env: NodeJS.ProcessEnv = process.env,
): SyncedCloudKeys {
  const envFilePath = join(irisHome, "cloud-coding.env");
  const fromEnvFile = existsSync(envFilePath)
    ? parseEnvText(readFileSync(envFilePath, "utf8"))
    : {};
  const fromAuth = readJsonRecord(join(irisHome, "auth.json"));
  const fromVault =
    irisHome === (process.env.IRIS_HOME || join(homedir(), ".iris")) ? loadEncryptedLegKeys() : {};
  const out: SyncedCloudKeys = {};
  for (const [provider, envName] of Object.entries(KEY_ENV_MAP) as Array<
    [keyof SyncedCloudKeys, string]
  >) {
    const val = (
      fromEnvFile[envName] ||
      fromVault[envName] ||
      fromAuth[envName] ||
      fromAuth[provider] ||
      env[envName] ||
      ""
    ).trim();
    if (val) out[provider] = val;
  }
  return out;
}

const syncedTurnIds = new Set<string>();

export function resetSyncedTurnIdsForTest(): void {
  syncedTurnIds.clear();
}

export function applyOfflineCloudTurns(
  turns: OfflineCloudTurn[],
  deps: {
    rememberTurn: (
      leg: "pool",
      prompt: string,
      reply: string,
      meta: { startedAt: number; model: string; chatId?: string },
    ) => void;
    recordSpend: (spend: { usd: number; tokens: number; model: string }) => void;
  },
): string[] {
  const accepted: string[] = [];
  for (const turn of turns) {
    const id = typeof turn.id === "string" ? turn.id.trim() : "";
    if (!id || syncedTurnIds.has(id)) {
      if (id) accepted.push(id);
      continue;
    }
    const prompt = typeof turn.prompt === "string" ? turn.prompt.trim() : "";
    const reply = typeof turn.reply === "string" ? turn.reply : "";
    if (!prompt || !reply) continue;
    const model =
      typeof turn.model === "string" && turn.model.trim()
        ? `${turn.provider || "cloud"}/${turn.model.trim()}`
        : turn.provider || "cloud";
    const startedAt =
      typeof turn.ts === "number" && Number.isFinite(turn.ts) ? turn.ts : Date.now();
    deps.rememberTurn("pool", prompt, reply, {
      startedAt,
      model,
      ...(turn.chatId ? { chatId: turn.chatId } : {}),
    });
    const usd =
      typeof turn.costUsd === "number" && Number.isFinite(turn.costUsd)
        ? Math.max(0, turn.costUsd)
        : 0;
    const tokens =
      typeof turn.tokens === "number" && Number.isFinite(turn.tokens)
        ? Math.max(0, turn.tokens)
        : 0;
    if (usd > 0 || tokens > 0) {
      deps.recordSpend({ usd, tokens, model });
    }
    syncedTurnIds.add(id);
    accepted.push(id);
  }
  return accepted;
}
