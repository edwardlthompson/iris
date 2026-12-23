// Cloud coding (BUILD_PLAN #25, #32). A Cloud-mode coding prompt on a GitHub repo runs as a cloud agent: the host
// launches it through the matching adapter in packages/adapter-cloud, polls it, and returns an outcome that the chat
// posts. The keys are read on the PC, so they never reach the phone (BUILD_PLAN #26, decided 2026-12-12).
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import {
  CLOUD_PLUGIN_CATALOG,
  createAntigravityAdapter,
  createClaudeSessionsAdapter,
  createCodexCloudAdapter,
  createCursorCloudAdapter,
  createDevinCloudAdapter,
  createGitHubCopilotCloudAdapter,
  createJulesCloudAdapter,
  createOpenHandsCloudAdapter,
  type CloudCodingAdapter,
  type CloudFetch,
  type CloudPluginVendor,
  type CloudRunHandle,
  type CloudRunStatus,
  type CloudVendor,
} from "@iris/adapter-cloud";
import { deleteEncryptedLegKey, loadEncryptedLegKeys, saveEncryptedLegKey } from "./os-keychain.js";
import { needsPhoneApproval, type ApprovalLevel } from "./approval-ladder.js";

/** The settings file in the Iris home folder. The process environment is the fallback, as for the Venice key. */
export const CLOUD_CODING_ENV_FILE = "cloud-coding.env";

/** How often a run is read, and how long the host waits before it stops watching. The run keeps going at the vendor. */
export const CLOUD_CODING_POLL_MS = 15_000;
export const CLOUD_CODING_MAX_WAIT_MS = 30 * 60_000;

/** The chat's reply is cut to this length, as other turns are. */
const REPLY_CHARS = 4000;

export const CLOUD_CODING_LABEL: Record<CloudVendor, string> = {
  cursor: "Cursor Cloud Agent",
  claude: "Claude cloud session",
  antigravity: "Antigravity managed agent",
  copilot: "GitHub Copilot Cloud Agent",
  codex: "OpenAI Codex Cloud Tasks",
  devin: "Devin Cloud API",
  jules: "Google Jules Async Agent",
  openhands: "OpenHands / Modal / Daytona Cloud",
};

/** List optional plug-in cloud coding agents with configured status (never returns raw key values). */
export function listCloudPlugins(env: Record<string, string | undefined> = process.env) {
  const vault = loadEncryptedLegKeys();
  return CLOUD_PLUGIN_CATALOG.map((entry) => {
    const hasKey = Boolean((vault[entry.envKey] || env[entry.envKey] || "").trim());
    const extraValue = entry.extraEnvKey
      ? (vault[entry.extraEnvKey] || env[entry.extraEnvKey] || "").trim()
      : "";
    return {
      ...entry,
      configured: hasKey,
      extraConfigured: Boolean(extraValue),
      extraValue: extraValue || entry.defaultBaseUrl,
    };
  });
}

export function saveCloudPluginKey(
  vendor: CloudPluginVendor,
  apiKey: string,
  extraUrl?: string,
): void {
  const entry = CLOUD_PLUGIN_CATALOG.find((e) => e.id === vendor);
  if (!entry) throw new Error(`Unknown cloud plugin vendor: ${vendor}`);
  if (apiKey.trim()) saveEncryptedLegKey(entry.envKey, apiKey.trim());
  if (entry.extraEnvKey && typeof extraUrl === "string" && extraUrl.trim()) {
    saveEncryptedLegKey(entry.extraEnvKey, extraUrl.trim());
  }
}

export function deleteCloudPluginKey(vendor: CloudPluginVendor): void {
  const entry = CLOUD_PLUGIN_CATALOG.find((e) => e.id === vendor);
  if (!entry) return;
  deleteEncryptedLegKey(entry.envKey);
  if (entry.extraEnvKey) deleteEncryptedLegKey(entry.extraEnvKey);
}

export function buildCloudPluginAdapter(
  vendor: CloudPluginVendor,
  env: Record<string, string | undefined> = process.env,
  fetchImpl?: CloudFetch,
): CloudCodingAdapter {
  const vault = loadEncryptedLegKeys();
  const get = (k: string) => (vault[k] || env[k] || "").trim();
  const t = fetchImpl ? { fetch: fetchImpl } : {};
  if (vendor === "copilot") {
    return createGitHubCopilotCloudAdapter({ token: get("GITHUB_TOKEN"), ...t });
  }
  if (vendor === "codex") {
    const baseUrl = get("CODEX_API_BASE") || undefined;
    return createCodexCloudAdapter({
      apiKey: get("CODEX_API_KEY"),
      ...(baseUrl ? { baseUrl } : {}),
      ...t,
    });
  }
  if (vendor === "devin") {
    return createDevinCloudAdapter({ apiKey: get("DEVIN_API_KEY"), ...t });
  }
  if (vendor === "jules") {
    return createJulesCloudAdapter({ apiKey: get("JULES_API_KEY"), ...t });
  }
  const baseUrl = get("OPENHANDS_API_URL") || undefined;
  return createOpenHandsCloudAdapter({
    apiKey: get("OPENHANDS_API_KEY"),
    ...(baseUrl ? { baseUrl } : {}),
    ...t,
  });
}

export const NOT_GITHUB_NOTE =
  "Cloud coding works on GitHub repos only. This repo has no GitHub origin, so nothing was sent. Push it to GitHub, or switch to Local to work on it here.";
export const CAP_NOTE = "Cloud mode: today's cloud cap is spent, so the coding run did not start.";

export type CloudCodingConfig = {
  cursorKey: string;
  anthropicKey: string;
  claudeAgent: string;
  claudeEnvironment: string;
  geminiKey: string;
  antigravityAgent: string;
};

/** The name each setting has in the settings file or the environment. */
const CONFIG_NAMES: Record<keyof CloudCodingConfig, string> = {
  cursorKey: "CURSOR_API_KEY",
  anthropicKey: "ANTHROPIC_API_KEY",
  claudeAgent: "CLAUDE_AGENT_ID",
  claudeEnvironment: "CLAUDE_ENVIRONMENT_ID",
  geminiKey: "GEMINI_API_KEY",
  antigravityAgent: "ANTIGRAVITY_AGENT_ID",
};

/** Reads NAME=value lines. Quotes are removed, and comments, blank lines and empty values are skipped. */
export function parseEnvText(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^([A-Z_][A-Z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const value = (m[2] ?? "")
      .trim()
      .replace(/^"(.*)"$/, "$1")
      .replace(/^'(.*)'$/, "$1")
      .trim();
    if (value) out[m[1]!] = value;
  }
  return out;
}

export function defaultIrisHome(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

/** The keys and agent ids the cloud agents need. The settings file wins over the environment. */
export function readCloudCodingConfig(
  home: string = defaultIrisHome(),
  env: Record<string, string | undefined> = process.env,
): CloudCodingConfig {
  let fromFile: Record<string, string> = {};
  const file = join(home, CLOUD_CODING_ENV_FILE);
  if (existsSync(file)) {
    try {
      fromFile = parseEnvText(readFileSync(file, "utf8"));
    } catch {
      /* An unreadable file falls through to the environment. */
    }
  }
  const read = (key: keyof CloudCodingConfig): string => {
    const name = CONFIG_NAMES[key];
    return (fromFile[name] ?? env[name] ?? "").trim();
  };
  return {
    cursorKey: read("cursorKey"),
    anthropicKey: read("anthropicKey"),
    claudeAgent: read("claudeAgent"),
    claudeEnvironment: read("claudeEnvironment"),
    geminiKey: read("geminiKey"),
    antigravityAgent: read("antigravityAgent"),
  };
}

/** Whether the vendor has what it needs: its key, and for Claude the agent and environment ids. */
export function canRunVendor(vendor: CloudVendor, config: CloudCodingConfig): boolean {
  if (vendor === "cursor") return config.cursorKey.length > 0;
  if (vendor === "claude") {
    return (
      config.anthropicKey.length > 0 &&
      config.claudeAgent.length > 0 &&
      config.claudeEnvironment.length > 0
    );
  }
  return config.geminiKey.length > 0;
}

/** The adapter for a vendor. Throws when the vendor is not set up, so a missing key never reaches the network. */
export function buildCloudCodingAdapter(
  vendor: CloudVendor,
  config: CloudCodingConfig,
  fetchImpl?: CloudFetch,
): CloudCodingAdapter {
  if (!canRunVendor(vendor, config)) throw new Error(`cloud coding: ${vendor} is not set up`);
  const transport = fetchImpl ? { fetch: fetchImpl } : {};
  if (vendor === "cursor")
    return createCursorCloudAdapter({ apiKey: config.cursorKey, ...transport });
  if (vendor === "claude") {
    return createClaudeSessionsAdapter({
      apiKey: config.anthropicKey,
      agentId: config.claudeAgent,
      environmentId: config.claudeEnvironment,
      ...transport,
    });
  }
  return createAntigravityAdapter({
    apiKey: config.geminiKey,
    ...transport,
    ...(config.antigravityAgent ? { agent: config.antigravityAgent } : {}),
  });
}

/**
 * The cloud agent for a routed cloud path. A Claude model runs in the Claude cloud session, a Gemini model in the
 * Antigravity agent, and any other model in Cursor's Cloud Agent. A vendor that is not set up is skipped. Null means
 * no agent is set up, so the prompt keeps its pool path.
 */
export function codingVendorFor(modelId: string, config: CloudCodingConfig): CloudVendor | null {
  if (/claude/i.test(modelId) && canRunVendor("claude", config)) return "claude";
  if (/gemini/i.test(modelId) && canRunVendor("antigravity", config)) return "antigravity";
  return canRunVendor("cursor", config) ? "cursor" : null;
}

const GITHUB_REMOTE_PATTERNS: readonly RegExp[] = [
  /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/,
  /^git@github\.com:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/,
  /^ssh:\/\/git@github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?\/?$/,
];

/**
 * The https URL of a GitHub remote, the form the adapters take. Other hosts, remotes with credentials in them, and
 * local paths give null, so cloud coding refuses them.
 */
export function githubRepoUrlOf(origin: string | null | undefined): string | null {
  const text = (origin ?? "").trim();
  for (const pattern of GITHUB_REMOTE_PATTERNS) {
    const m = pattern.exec(text);
    if (m) return `https://github.com/${m[1]}/${m[2]}`;
  }
  return null;
}

const execFileAsync = promisify(execFile);

/** The origin remote's URL, or null when the folder is not a git repo or has no origin. */
export async function originOf(repoPath: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", ["-C", repoPath, "remote", "get-url", "origin"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 3000,
    });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

export type CloudCodingInput = {
  prompt: string;
  /** The GitHub URL from githubRepoUrlOf, or null when the chat's repo is not on GitHub. */
  repoUrl: string | null;
  vendor: CloudVendor;
  approvalLevel: ApprovalLevel;
  /** Money left under today's cloud cap, or null when there is no cap. */
  remainingUsd: number | null;
};

export type CloudCodingDeps = {
  adapter: CloudCodingAdapter;
  /** Asks the phone. Resolves true only when the phone allows the run. */
  approve: (summary: string) => Promise<boolean>;
  /** Waits between reads. It resolves early when the Stop button fires. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
  pollMs?: number;
  maxWaitMs?: number;
};

type RunRef = { vendor: CloudVendor; runId: string; url?: string };

export type CloudCodingOutcome =
  | { kind: "refused"; reason: string }
  | { kind: "declined" }
  | { kind: "launchFailed"; vendor: CloudVendor; reason: string }
  | ({ kind: "finished"; summary?: string; prUrl?: string } & RunRef)
  | ({ kind: "failed"; reason: string } & RunRef)
  | ({ kind: "stopped" } & RunRef)
  | ({ kind: "waiting" } & RunRef)
  | ({ kind: "timeout" } & RunRef)
  | ({ kind: "interrupted" } & RunRef);

let activeRun: AbortController | null = null;

/** The Stop button. Ends the host's wait for the cloud run in progress. The run keeps going at the vendor. */
export function interruptActiveCloudCoding(): boolean {
  if (!activeRun) return false;
  activeRun.abort();
  return true;
}

const defaultSleep = (ms: number, signal: AbortSignal): Promise<void> =>
  new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });

const messageOf = (err: unknown): string => (err instanceof Error ? err.message : "unknown error");

/** The question the phone shows before a cloud run starts. */
export function approvalSummaryFor(vendor: CloudVendor, repoUrl: string): string {
  const repo = repoUrl.replace(/^https:\/\/github\.com\//, "");
  return `Start a ${CLOUD_CODING_LABEL[vendor]} run on ${repo}? It can change files and open a pull request.`;
}

/**
 * Runs one coding prompt as a cloud agent run. The order is fixed: the cap, the GitHub check, the phone's approval,
 * the launch, then the polls. Nothing is sent to the vendor until the checks pass.
 */
export async function runCloudCoding(
  input: CloudCodingInput,
  deps: CloudCodingDeps,
): Promise<CloudCodingOutcome> {
  if (input.remainingUsd !== null && input.remainingUsd <= 0)
    return { kind: "refused", reason: CAP_NOTE };
  if (input.repoUrl === null) return { kind: "refused", reason: NOT_GITHUB_NOTE };
  if (needsPhoneApproval(input.approvalLevel, "execute")) {
    const allowed = await deps.approve(approvalSummaryFor(input.vendor, input.repoUrl));
    if (!allowed) return { kind: "declined" };
  }

  const controller = new AbortController();
  activeRun = controller;
  try {
    let handle: CloudRunHandle;
    try {
      handle = await deps.adapter.launch({ prompt: input.prompt, repoUrl: input.repoUrl });
    } catch (err) {
      return { kind: "launchFailed", vendor: input.vendor, reason: messageOf(err) };
    }
    const ref: RunRef = {
      vendor: input.vendor,
      runId: handle.id,
      ...(handle.url ? { url: handle.url } : {}),
    };
    const pollMs = Math.max(1, deps.pollMs ?? CLOUD_CODING_POLL_MS);
    const polls = Math.max(1, Math.ceil((deps.maxWaitMs ?? CLOUD_CODING_MAX_WAIT_MS) / pollMs));
    const sleep = deps.sleep ?? defaultSleep;
    for (let i = 0; i < polls; i++) {
      await sleep(pollMs, controller.signal);
      if (controller.signal.aborted) return { kind: "interrupted", ...ref };
      let status: CloudRunStatus;
      try {
        status = await deps.adapter.status(handle);
      } catch (err) {
        return { kind: "failed", reason: `could not read the run: ${messageOf(err)}`, ...ref };
      }
      switch (status.state) {
        case "finished":
          return {
            kind: "finished",
            ...ref,
            ...(status.summary ? { summary: status.summary } : {}),
            ...(status.prUrl ? { prUrl: status.prUrl } : {}),
          };
        case "failed":
          return {
            kind: "failed",
            reason: status.summary || "the run failed at the vendor",
            ...ref,
          };
        case "stopped":
          return { kind: "stopped", ...ref };
        case "idle":
          // Idle is not a finish: Claude reports idle before and after its work, and Antigravity waits for an
          // answer the host does not give. The host reports it and leaves the run to the owner.
          return { kind: "waiting", ...ref };
        default:
          break;
      }
    }
    return { kind: "timeout", ...ref };
  } finally {
    if (activeRun === controller) activeRun = null;
  }
}

function cutText(text: string): string {
  return text.length > REPLY_CHARS ? `${text.slice(0, REPLY_CHARS)}…` : text;
}

const linkLine = (url: string | undefined): string => (url ? `\n\nRun: ${url}` : "");

/** The chat's text for an outcome. It names the run and never a key. */
export function cloudCodingReply(outcome: CloudCodingOutcome): string {
  switch (outcome.kind) {
    case "refused":
      return outcome.reason;
    case "declined":
      return "Cloud coding did not run: the phone did not allow it.";
    case "launchFailed":
      return `${CLOUD_CODING_LABEL[outcome.vendor]} did not start: ${outcome.reason}.`;
    case "finished": {
      const label = CLOUD_CODING_LABEL[outcome.vendor];
      const summary = outcome.summary ? `\n\n${cutText(outcome.summary)}` : "";
      if (outcome.prUrl) return `${label} finished.${summary}\n\nPull request: ${outcome.prUrl}`;
      return `${label} finished.${summary}${linkLine(outcome.url)}`;
    }
    case "failed":
      return `${CLOUD_CODING_LABEL[outcome.vendor]} did not finish: ${outcome.reason}${linkLine(outcome.url)}`;
    case "stopped":
      return `${CLOUD_CODING_LABEL[outcome.vendor]} stopped the run.${linkLine(outcome.url)}`;
    case "waiting":
      return `${CLOUD_CODING_LABEL[outcome.vendor]} is idle at the vendor (run ${outcome.runId}). Open the run to read it or continue it.${linkLine(outcome.url)}`;
    case "timeout":
      return `${CLOUD_CODING_LABEL[outcome.vendor]} was still running when the host stopped waiting. It keeps running at the vendor (run ${outcome.runId}).${linkLine(outcome.url)}`;
    case "interrupted":
      return `Stopped waiting for ${CLOUD_CODING_LABEL[outcome.vendor]}. The run keeps going at the vendor (run ${outcome.runId}).${linkLine(outcome.url)}`;
  }
}
