import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ApprovalLevel } from "./approval-ladder.js";
import { execCliSafe } from "./exec-cli-safe.js";

export type CodexProvider = "openai" | "bedrock" | "vertex";

export type CodexCatalogModel = {
  slug: string;
  label: string;
  providers: readonly CodexProvider[];
  minVersion?: string;
};

/** Codex 0.177.3 made GPT-6.3 Astra the bundled catalog default, including on Bedrock and Vertex (#67276). */
export const CODEX_ASTRA_MIN_VERSION = "0.177.3";
export const CODEX_BUNDLED_DEFAULT_MODEL = "GPT-6.3 Astra";
export const CODEX_BUNDLED_DEFAULT_SLUG = "gpt-6.3-astra";

export const CODEX_BUNDLED_CATALOG: readonly CodexCatalogModel[] = [
  {
    slug: "gpt-6.3-astra",
    label: "GPT-6.3 Astra",
    providers: ["openai", "bedrock", "vertex"],
    minVersion: CODEX_ASTRA_MIN_VERSION,
  },
  { slug: "gpt-6.2-astra", label: "GPT-6.2 Astra", providers: ["openai", "bedrock", "vertex"] },
  { slug: "gpt-6.2-sol", label: "GPT-6.2 Sol", providers: ["openai", "bedrock", "vertex"] },
  { slug: "gpt-5.3-codex", label: "GPT-5.3 Codex", providers: ["openai"] },
];

/** OpenAI Codex CLI ACP spec so Codex can act as a full headless CLI leg alongside Cursor, Antigravity, and Grok. */
export function codexSpec(command: string) {
  return {
    id: "codex" as const,
    label: "OpenAI Codex",
    command,
    args: ["acp"],
    authMethodId: null,
    // The ChatGPT sign-in is used in preference to the saved OpenAI key: the key reaches Codex only when this file is absent.
    signedInFile: join(homedir(), ".codex", "auth.json"),
    keyEnv: ["OPENAI_API_KEY"],
    keyWhenNotSignedIn: true,
    modeFor: (level: ApprovalLevel) =>
      level === "ask" || level === "ultra" ? "suggest" : "full-auto",
    limits: {
      ask: "Suggest mode: Codex proposes edits and commands before applying them.",
      ultra: "Suggest mode: Codex proposes every edit and command for approval.",
    },
  };
}

export function codexVersionAtLeast(
  version: string | null | undefined,
  min = CODEX_ASTRA_MIN_VERSION,
): boolean {
  const got = /(\d+)\.(\d+)\.(\d+)/.exec(version ?? "");
  const want = /(\d+)\.(\d+)\.(\d+)/.exec(min);
  if (!got || !want) return false;
  for (let i = 1; i <= 3; i++) {
    const a = Number(got[i]);
    const b = Number(want[i]);
    if (a !== b) return a > b;
  }
  return true;
}

export function codexBundledModels(
  version?: string | null,
  provider: CodexProvider = "openai",
): readonly CodexCatalogModel[] {
  const hasParsedVersion = /(\d+)\.(\d+)\.(\d+)/.test(version ?? "");
  const atLeastAstra = !hasParsedVersion || codexVersionAtLeast(version, CODEX_ASTRA_MIN_VERSION);
  return CODEX_BUNDLED_CATALOG.filter(
    (m) => m.providers.includes(provider) && (!m.minVersion || atLeastAstra),
  );
}

export function codexDefaultModel(
  version?: string | null,
  provider: CodexProvider = "openai",
): CodexCatalogModel {
  return codexBundledModels(version, provider)[0] ?? CODEX_BUNDLED_CATALOG[1]!;
}

export function detectCodexProvider(
  env: NodeJS.ProcessEnv = process.env,
  hasAuthFile = false,
): CodexProvider | null {
  const explicit = (env.CODEX_MODEL_PROVIDER ?? env.CODEX_PROVIDER ?? "").trim().toLowerCase();
  if (explicit === "bedrock" || explicit === "aws-bedrock") return "bedrock";
  if (explicit === "vertex" || explicit === "vertex-ai" || explicit === "google-vertex")
    return "vertex";
  if (explicit === "openai") return "openai";
  if (env.OPENAI_API_KEY?.trim() || hasAuthFile) return "openai";
  const hasAwsRegion = Boolean(env.AWS_REGION?.trim() || env.AWS_DEFAULT_REGION?.trim());
  if (
    env.AWS_BEARER_TOKEN_BEDROCK?.trim() ||
    (env.AWS_ACCESS_KEY_ID?.trim() &&
      (env.AWS_SECRET_ACCESS_KEY?.trim() || env.AWS_SESSION_TOKEN?.trim())) ||
    (env.AWS_PROFILE?.trim() && hasAwsRegion)
  ) {
    return "bedrock";
  }
  const hasVertexProject = Boolean(
    env.VERTEX_PROJECT?.trim() || env.GOOGLE_CLOUD_PROJECT?.trim() || env.GCLOUD_PROJECT?.trim(),
  );
  if (
    /^(1|true)$/i.test(env.GOOGLE_GENAI_USE_VERTEXAI?.trim() ?? "") ||
    (hasVertexProject && Boolean(env.GOOGLE_APPLICATION_CREDENTIALS?.trim()))
  ) {
    return "vertex";
  }
  return null;
}

/** Codex 0.177.3 hides Persistent reasoning on Bedrock/Vertex and Fast mode on Vertex (#67276). */
export function codexSupportsOption(
  kind: "effort" | "mode",
  value: string,
  provider: CodexProvider = "openai",
): boolean {
  const norm = value.trim().toLowerCase();
  if (kind === "effort" && norm === "persistent" && provider !== "openai") return false;
  if (kind === "mode" && norm === "fast" && provider === "vertex") return false;
  return true;
}

function resolveOnPath(name: string): string {
  const sep = process.platform === "win32" ? ";" : ":";
  const pathVal = process.env.PATH ?? process.env.Path ?? "";
  for (const dir of pathVal.split(sep)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    const candidate = join(trimmed, name);
    if (existsSync(candidate)) return candidate;
  }
  return name;
}

let codexStatusCache: {
  at: number;
  value: {
    installed: boolean;
    version: string | null;
    provider: CodexProvider | null;
    defaultModel: string;
  };
} | null = null;

export async function probeCodexStatus(): Promise<{
  installed: boolean;
  version: string | null;
  provider: CodexProvider | null;
  defaultModel: string;
}> {
  if (!process.env.VITEST && codexStatusCache && Date.now() - codexStatusCache.at < 5 * 60_000) {
    return codexStatusCache.value;
  }
  const bin = resolveOnPath(process.platform === "win32" ? "codex.cmd" : "codex");
  const res = await execCliSafe(bin, ["--version"], { timeoutMs: 2_500 });
  const out = `${res.stdout}\n${res.stderr}`.trim();
  const version = !res.timedOut && !res.error && res.code === 0 ? out : null;
  const hasAuth = existsSync(join(homedir(), ".codex", "auth.json"));
  const provider = detectCodexProvider(process.env, hasAuth);
  const value = {
    installed: version !== null,
    version,
    provider,
    defaultModel: codexDefaultModel(version, provider ?? "openai").label,
  };
  if (!process.env.VITEST) codexStatusCache = { at: Date.now(), value };
  return value;
}
