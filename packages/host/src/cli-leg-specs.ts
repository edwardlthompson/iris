import type { ApprovalLevel } from "./approval-ladder.js";

/**
 * How each command-line leg is started over ACP, and what each approval level means on it.
 * The limits come from the spike on 29 November 2026: each CLI asks over ACP only for some tool kinds.
 */
export type CliLegId = "cursor" | "antigravity" | "grok";

export type CliLegSpec = {
  id: CliLegId;
  label: string;
  command: string;
  args: string[];
  authMethodId: string | null;
  /** The ACP session mode for a level, or null to keep the agent's default. */
  modeFor: (level: ApprovalLevel) => string | null;
  /** What the leg cannot ask about. Shown next to the level in the phone's settings. */
  limits: Partial<Record<ApprovalLevel, string>>;
};

export function cursorSpec(command: string): CliLegSpec {
  return {
    id: "cursor",
    label: "Cursor",
    command,
    args: ["acp"],
    authMethodId: "cursor_login",
    // Cursor does not send edit requests over ACP, so the phone cannot ask about them. Ask and Ultra safe
    // therefore use Cursor's own read-only mode, which refuses edits and commands.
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
    // Antigravity's ACP does not ask before edits either. Plan mode refuses workspace edits, so Ask and
    // Ultra safe use it. Its shell commands still come to the phone.
    modeFor: (level) => (level === "ask" || level === "ultra" ? "plan" : "default"),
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

/** Antigravity lists its models and thinking levels as config options. Picker labels map to the model values. */
const ANTIGRAVITY_MODEL: Record<string, string> = {
  "Claude Opus 5.5": "claude-opus-5-5",
  "Claude Sonnet 5.5": "claude-sonnet-5-5",
  "Gemini 4 Neon": "gemini-4-neon",
  "Gemini 4 Carbon": "gemini-4-carbon",
  "Gemini 3.8 Flash": "gemini-3.8-flash",
  "GPT-OSS 120B": "gpt-oss-120b-medium",
};

export function antigravityModelValue(pickerLabel: string | undefined): string | null {
  return pickerLabel ? (ANTIGRAVITY_MODEL[pickerLabel] ?? null) : null;
}

/** Cursor's model names are the picker label in lower case with dashes, e.g. "Grok 4.7" → "grok-4.7". */
export function cursorBaseModel(pickerLabel: string | undefined): string | null {
  return pickerLabel ? pickerLabel.trim().toLowerCase().replace(/\s+/g, "-") : null;
}

export type CliLegPick = { id?: string; pickerLabel?: string; effort?: string };

/** The session config to set for a pick, chosen from what the new session offers (Cursor) or fixed (Antigravity). */
type ConfigOffer = { id: string; options?: Array<{ value: string }> };

export function cliConfigFor(
  leg: CliLegId,
  pick: CliLegPick,
): (session: {
  models?: unknown;
  configOptions?: unknown;
}) => Array<{ configId: string; value: string }> {
  return (session) => {
    if (leg === "grok") {
      // Grok lists its models and reasoning levels as config options, with the values it accepts.
      const offers = (session.configOptions as ConfigOffer[] | undefined) ?? [];
      const model = offers.find((o) => o.id === "model");
      const effort = offers.find((o) => o.id === "reasoning_effort" || o.id === "thought_level");
      const base = cursorBaseModel(pick.pickerLabel);
      const out: Array<{ configId: string; value: string }> = [];
      if (base && model?.options?.some((o) => o.value === base))
        out.push({ configId: "model", value: base });
      if (effort && pick.effort && effort.options?.some((o) => o.value === pick.effort)) {
        out.push({ configId: effort.id, value: pick.effort });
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
