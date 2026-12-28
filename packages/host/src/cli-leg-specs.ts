import { existsSync } from "node:fs";
import type { ApprovalLevel } from "./approval-ladder.js";
import {
  CODEX_BUNDLED_CATALOG,
  codexSpec,
  codexSupportsOption,
  detectCodexProvider,
  type CodexProvider,
} from "./codex-leg.js";

import { MUSE_BUNDLED_CATALOG, museSpec } from "./muse-leg.js";
/**
 * How each command-line leg is started over ACP, and what each approval level means on it.
 */
export type CliLegId =
  | "cursor"
  | "antigravity"
  | "grok"
  | "codex"
  | "muse"
  | "kiro"
  | "fx"
  | "copilot"
  | "pi"
  | "opencode"
  | "gemini"
  | "goose"
  | "qwen-code";

/** One session config option the leg sets, such as Kiro's autopilot. */
export type LegConfigOption = { configId: string; value: string };

export type CliLegSpec = {
  id: CliLegId;
  label: string;
  command: string;
  args: string[];
  authMethodId: string | null;
  modeFor: (level: ApprovalLevel) => string | null;
  /** Config options that follow the approval level, for a leg whose modes are config options rather than modes. */
  levelConfig?: (level: ApprovalLevel) => LegConfigOption[];
  /** The environment variables this leg's own CLI reads for its key. Only these reach its process. */
  keyEnv?: readonly string[];
  /**
   * The file the leg's own sign-in writes, when it has one (Codex's ChatGPT login). A leg with `keyWhenNotSignedIn` gets
   * its key only while this file is absent.
   */
  signedInFile?: string;
  /**
   * The keys in `keyEnv` reach the process only when the leg is not signed in. Codex uses this: a ChatGPT sign-in is the
   * plan the owner pays for, so a saved OpenAI key is a fallback for an owner who has no sign-in, not a second bill.
   */
  keyWhenNotSignedIn?: boolean;
  /** Whether the host's GitHub token is passed to the process. Off for Copilot, which would use it instead of its login. */
  githubAuthEnv?: boolean;
  limits: Partial<Record<ApprovalLevel, string>>;
};

/** What the approval ladder asks at each level. Legs whose own modes do not decide the asks use this text. */
const LADDER_LIMITS: Partial<Record<ApprovalLevel, string>> = {
  auto: "Iris asks you before commands, network calls, deletes and moves. Edits and reads run without asking.",
  ask: "Iris asks you before edits, commands, network calls, deletes and moves. Reads run without asking.",
  ultra: "Iris asks you about every request, reads included.",
};

/**
 * The environment a leg's process gets for its own key: only the names the spec lists, and only when they are set. The
 * host's other keys stay in the host.
 */
export function legKeyEnv(
  spec: Pick<CliLegSpec, "keyEnv" | "keyWhenNotSignedIn">,
  env: Record<string, string | undefined> = process.env,
  signedIn = false,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (spec.keyWhenNotSignedIn && signedIn) return out;
  for (const name of spec.keyEnv ?? []) {
    const value = env[name]?.trim();
    if (value) out[name] = value;
  }
  return out;
}

/** Whether the leg's own sign-in file exists, so the leg is signed in on this computer. */
export function legSignedIn(spec: Pick<CliLegSpec, "signedInFile">): boolean {
  return Boolean(spec.signedInFile && existsSync(spec.signedInFile));
}

/** The config options a turn starts with: the leg's own options, then the ones its approval level sets. */
export function legConfigOptions(
  spec: CliLegSpec,
  level: ApprovalLevel,
  base: readonly LegConfigOption[],
): LegConfigOption[] {
  return [...base, ...(spec.levelConfig?.(level) ?? [])];
}

/**
 * Kiro over its V3 ACP server. Kiro starts each session with autopilot on, so every level but Turbo turns it off. With
 * autopilot off, Kiro sends each write and command to Iris as a permission request, and the approval ladder decides.
 */
export function kiroSpec(command: string): CliLegSpec {
  return {
    id: "kiro",
    label: "Kiro",
    command,
    args: ["acp", "--agent-engine=v3", "--auth-method=cli"],
    authMethodId: null,
    modeFor: () => null,
    keyEnv: ["KIRO_API_KEY"],
    levelConfig: (level) => [{ configId: "autopilot", value: level === "turbo" ? "on" : "off" }],
    limits: {
      turbo:
        "Kiro's autopilot is on, so Kiro runs without sending requests. Iris asks you about nothing.",
      ...LADDER_LIMITS,
    },
  };
}

/**
 * fx over its ACP server. fx has its own session modes: Ask, Auto and Full access (fx 0.0.14 or newer). Ultra stays
 * on Ask, the most careful mode fx has.
 */
export function fxSpec(command: string): CliLegSpec {
  return {
    id: "fx",
    label: "fx",
    command,
    args: ["acp"],
    authMethodId: null,
    modeFor: (level) => (level === "turbo" ? "full-access" : level === "auto" ? "auto" : "ask"),
    limits: {
      turbo: "fx runs in Full access, and Iris asks you about nothing.",
      ...LADDER_LIMITS,
    },
  };
}

/**
 * GitHub Copilot over its ACP server (`copilot --acp`). Copilot's own login is used. The host's GitHub token is not passed,
 * because Copilot reads a GitHub token from the environment before its login and would use that one instead.
 */
export function copilotSpec(command: string): CliLegSpec {
  return {
    id: "copilot",
    label: "GitHub Copilot",
    command,
    args: ["--acp"],
    authMethodId: null,
    modeFor: () => null,
    keyEnv: ["COPILOT_GITHUB_TOKEN"],
    githubAuthEnv: false,
    limits: { turbo: "Iris asks you about nothing.", ...LADDER_LIMITS },
  };
}

/**
 * Pi over the pi-acp adapter, a third-party ACP adapter pinned in the catalog. Pi signs in inside Pi with /login and keeps
 * its own provider keys, so this spec passes no key.
 */
export function piSpec(command: string): CliLegSpec {
  return {
    id: "pi",
    label: "Pi",
    command,
    args: [],
    authMethodId: null,
    modeFor: () => null,
    limits: { turbo: "Iris asks you about nothing.", ...LADDER_LIMITS },
  };
}

/**
 * OpenCode (`sst/opencode` / `anomalyco/opencode`) over ACP stdio server (`opencode acp`, INSP-01).
 * Tracked `cli-rs-v0.1.0-preview.10` / `v2.6.7` (2026-12-26): global `~/` plugin path expansion and
 * byte-exact API streaming semantics apply when running OpenCode native plugins.
 */
export function opencodeSpec(command: string): CliLegSpec {
  return {
    id: "opencode",
    label: "OpenCode",
    command,
    args: ["acp"],
    authMethodId: null,
    modeFor: (level) => (level === "ask" || level === "ultra" ? "plan" : "build"),
    keyEnv: ["OPENROUTER_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"],
    limits: { turbo: "Iris asks you about nothing.", ...LADDER_LIMITS },
  };
}

/** Gemini CLI (`google-gemini/gemini-cli`) over experimental ACP stdio (`gemini --acp`, INSP-01). */
export function geminiCliSpec(command: string): CliLegSpec {
  return {
    id: "gemini",
    label: "Gemini CLI",
    command,
    args: ["--acp"],
    authMethodId: null,
    modeFor: (level) =>
      level === "ask" || level === "ultra" ? "plan" : level === "turbo" ? "yolo" : "auto_edit",
    keyEnv: ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
    limits: { turbo: "Iris asks you about nothing.", ...LADDER_LIMITS },
  };
}

/** Goose (`block/goose`) over ACP server (`goose acp`, INSP-01). */
export function gooseSpec(command: string): CliLegSpec {
  return {
    id: "goose",
    label: "Goose",
    command,
    args: ["acp"],
    authMethodId: null,
    modeFor: (level) =>
      level === "ask" || level === "ultra" ? "chat" : level === "turbo" ? "auto" : "smart_approve",
    keyEnv: ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"],
    limits: { turbo: "Iris asks you about nothing.", ...LADDER_LIMITS },
  };
}

/** Qwen Code (`QwenLM/qwen-code`) over ACP stdio (`qwen --acp`, INSP-01). */
export function qwenCodeSpec(command: string): CliLegSpec {
  return {
    id: "qwen-code",
    label: "Qwen Code",
    command,
    args: ["--acp"],
    authMethodId: null,
    modeFor: (level) => (level === "ask" || level === "ultra" ? "plan" : "auto_edit"),
    keyEnv: ["DASHSCOPE_API_KEY", "OPENAI_API_KEY"],
    limits: { turbo: "Iris asks you about nothing.", ...LADDER_LIMITS },
  };
}

export { codexSpec, museSpec };

export function cursorSpec(command: string): CliLegSpec {
  return {
    id: "cursor",
    label: "Cursor",
    command,
    args: ["acp"],
    authMethodId: "cursor_login",
    modeFor: (level) => (level === "ask" || level === "ultra" ? "ask" : "agent"),
    limits: {
      ask: "Ask mode: reads run. Edits and commands are refused, so the phone is not asked.",
      ultra:
        "Same as Ask on Cursor: Ask mode blocks edits and commands. Cursor does not ask before reads.",
    },
  };
}

export function antigravitySpec(command: string): CliLegSpec {
  return {
    id: "antigravity",
    label: "Antigravity",
    command,
    args: ["acp"],
    authMethodId: null,
    // Antigravity's modes (probed over ACP on 1.5.30): default = "Ask before edits and commands", accept-edits,
    // auto, plan. Turbo must not use default, or the CLI asks before every edit even though Iris allows them.
    modeFor: (level) =>
      level === "ask" || level === "ultra" ? "plan" : level === "turbo" ? "auto" : "accept-edits",
    limits: {
      ask: "Plan mode: reads run and edits are refused. Shell commands still ask your phone.",
      ultra:
        "Same as Ask on Antigravity: Plan mode blocks edits. Antigravity does not ask before reads.",
    },
  };
}

export function grokSpec(command: string): CliLegSpec {
  return {
    id: "grok",
    label: "Grok Build",
    command,
    args: ["agent", "stdio"],
    authMethodId: null,
    modeFor: () => null,
    keyEnv: ["XAI_API_KEY"],
    limits: {
      auto: "Grok asks before some commands, such as writes. Plain commands run without asking.",
      ask: "Grok asks before edits and some commands. Plain commands and reads run without asking.",
      ultra:
        "Grok asks before edits and some commands. Plain commands and reads run without asking.",
    },
  };
}

/** Cursor model ids carry their settings in brackets, e.g. grok-4.7[context=256k,reasoning_effort=high,fast=true]. */
export function cursorModelId(
  base: string,
  effort: string | undefined,
  available: string[],
): string | null {
  const matches = available.filter((id) => id === base || id.startsWith(`${base}[`));
  if (!matches.length) return null;
  const wanted = effort
    ? matches.find(
        (id) =>
          new RegExp(`[,\\[]reasoning_effort=${effort}[,\\]]`).test(id) ||
          new RegExp(`[,\\[]effort=${effort}[,\\]]`).test(id),
      )
    : undefined;
  return wanted ?? matches[0] ?? null;
}

const ANTIGRAVITY_MODEL: Record<string, string> = {
  "Claude Opus 5.5": "claude-opus-5-5",
  "Claude Sonnet 5.5": "claude-sonnet-5-5",
  "Gemini 4 Neon": "gemini-4-neon",
  "Gemini 4 Carbon": "gemini-4-carbon",
  "Gemini 4 Hydrogen": "gemini-4-hydrogen",
  "Gemini Helium": "gemini-helium",
  "Gemini 3.8 Flash": "gemini-3.8-flash",
  "GPT-OSS 120B": "gpt-oss-120b-medium",
};

export function antigravityModelValue(pickerLabel: string | undefined): string | null {
  return pickerLabel ? (ANTIGRAVITY_MODEL[pickerLabel] ?? null) : null;
}

export function cursorBaseModel(pickerLabel: string | undefined): string | null {
  return pickerLabel ? pickerLabel.trim().toLowerCase().replace(/\s+/g, "-") : null;
}

export type CliLegPick = {
  id?: string;
  pickerLabel?: string;
  effort?: string;
  mode?: string;
  provider?: CodexProvider;
};
type ConfigOffer = { id: string; options?: Array<{ value: string }> };

export function cliConfigFor(
  leg: CliLegId,
  pick: CliLegPick,
): (session: {
  models?: unknown;
  configOptions?: unknown;
}) => Array<{ configId: string; value: string }> {
  return (session) => {
    if (leg === "muse") {
      const slug = pick.pickerLabel
        ? MUSE_BUNDLED_CATALOG.find(
            (m) => m.pickerLabel.toLowerCase() === pick.pickerLabel!.trim().toLowerCase(),
          )?.slug
        : undefined;
      return slug ? [{ configId: "model", value: slug }] : [];
    }
    if (leg === "grok" || leg === "codex") {
      const offers = (session.configOptions as ConfigOffer[] | undefined) ?? [];
      const model = offers.find((o) => o.id === "model");
      const effort = offers.find((o) => o.id === "reasoning_effort" || o.id === "thought_level");
      const mode = offers.find((o) => o.id === "mode" || o.id === "speed");
      const provider =
        leg === "codex" ? (pick.provider ?? detectCodexProvider() ?? "openai") : "openai";
      const catalogHit =
        leg === "codex" && pick.pickerLabel
          ? CODEX_BUNDLED_CATALOG.find(
              (m) => m.label.toLowerCase() === pick.pickerLabel!.trim().toLowerCase(),
            )?.slug
          : undefined;
      const base = catalogHit ?? cursorBaseModel(pick.pickerLabel);
      const out: Array<{ configId: string; value: string }> = [];
      if (base && model?.options?.some((o) => o.value === base))
        out.push({ configId: "model", value: base });
      if (
        effort &&
        pick.effort &&
        (leg !== "codex" || codexSupportsOption("effort", pick.effort, provider)) &&
        effort.options?.some((o) => o.value === pick.effort)
      ) {
        out.push({ configId: effort.id, value: pick.effort });
      }
      if (
        leg === "codex" &&
        mode &&
        pick.mode &&
        codexSupportsOption("mode", pick.mode, provider) &&
        mode.options?.some((o) => o.value === pick.mode)
      ) {
        out.push({ configId: mode.id, value: pick.mode });
      }
      return out;
    }
    if (leg === "cursor") {
      const models = (
        session.models as { availableModels?: Array<{ modelId: string }> } | undefined
      )?.availableModels;
      const base = cursorBaseModel(pick.pickerLabel);
      const id =
        base && models
          ? cursorModelId(
              base,
              pick.effort,
              models.map((m) => m.modelId),
            )
          : null;
      return id ? [{ configId: "model", value: id }] : [];
    }
    if (leg === "antigravity") {
      const out: Array<{ configId: string; value: string }> = [];
      const model = antigravityModelValue(pick.pickerLabel);
      if (model) out.push({ configId: "model", value: model });
      if (pick.effort) out.push({ configId: "thought_level", value: pick.effort });
      return out;
    }
    return [];
  };
}
