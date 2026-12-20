import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ApprovalLevel } from "./approval-ladder.js";
import { execCliSafe } from "./exec-cli-safe.js";

export type MuseCatalogModel = {
  slug: string;
  label: string;
  effort: "low" | "medium" | "high" | "xhigh";
  pickerLabel: string;
};

/** Bundled Muse Code model catalog routed through the Meta Model API (`muse exec --model <slug>`). */
export const MUSE_BUNDLED_CATALOG: readonly MuseCatalogModel[] = [
  {
    slug: "muse-wonder",
    label: "Muse Code · Muse Wonder",
    effort: "high",
    pickerLabel: "Muse Wonder",
  },
  {
    slug: "muse-spark-1.3",
    label: "Muse Code · Muse Spark 1.3",
    effort: "high",
    pickerLabel: "Muse Spark 1.3",
  },
  {
    slug: "muse-spark-1.2",
    label: "Muse Code · Muse Spark 1.2",
    effort: "medium",
    pickerLabel: "Muse Spark 1.2",
  },
  {
    slug: "muse-spark-1.1",
    label: "Muse Code · Muse Spark 1.1",
    effort: "medium",
    pickerLabel: "Muse Spark 1.1",
  },
  {
    slug: "muse-ember-1.1",
    label: "Muse Code · Muse Ember 1.1",
    effort: "low",
    pickerLabel: "Muse Ember 1.1",
  },
  {
    slug: "muse-ember-1.0",
    label: "Muse Code · Muse Ember 1.0",
    effort: "low",
    pickerLabel: "Muse Ember 1.0",
  },
];

export const MUSE_DEFAULT_MODEL = MUSE_BUNDLED_CATALOG[1]!;

/** Muse Code CLI spec (`muse exec --json`) for headless execution alongside ACP legs. */
export function museSpec(command: string) {
  return {
    id: "muse" as const,
    label: "Muse Code",
    command,
    args: ["exec", "--json"],
    authMethodId: null,
    modeFor: (level: ApprovalLevel) =>
      level === "turbo" ? "auto" : level === "auto" ? "accept-edits" : "plan",
    limits: {
      ask: "Plan/read-only step limit: Muse Code avoids destructive edits without explicit approval.",
      ultra: "Read-only plan mode: edits and shell actions are constrained in headless mode.",
    },
  };
}

/** Build deterministic CLI args for `muse exec --json` without passing raw prompts through a shell. */
export function buildMuseExecArgs(opts: {
  prompt: string;
  model?: string | null;
  workspace?: string | null;
  maxModelSteps?: number;
  level: ApprovalLevel;
}): string[] {
  const args = ["exec", "--json"];
  if (opts.model?.trim()) args.push("--model", opts.model.trim());
  if (opts.workspace?.trim()) args.push("--workspace", opts.workspace.trim());
  if (opts.maxModelSteps && Number.isInteger(opts.maxModelSteps) && opts.maxModelSteps > 0) {
    args.push("--max-model-steps", String(opts.maxModelSteps));
  } else if (opts.level === "ask" || opts.level === "ultra") {
    args.push("--max-model-steps", "4");
  }
  args.push(opts.prompt);
  return args;
}

export type MuseJsonEvent =
  | { kind: "text"; text: string }
  | { kind: "usage"; usage: unknown }
  | { kind: "session"; sessionId: string }
  | { kind: "error"; message: string }
  | { kind: "tool"; title: string }
  | { kind: "done"; stopReason: string }
  | { kind: "ignored" };

/** Parse one JSONL stdout line emitted by `muse exec --json`. */
export function parseMuseJsonLine(raw: string): MuseJsonEvent {
  const line = raw.trim();
  if (!line || !line.startsWith("{")) return { kind: "ignored" };
  let obj: Record<string, unknown>;
  try {
    obj = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return { kind: "ignored" };
  }
  const type = String(obj.type ?? obj.event ?? "").toLowerCase();
  if (typeof obj.session_id === "string" && obj.session_id) {
    return { kind: "session", sessionId: obj.session_id };
  }
  if (typeof obj.sessionId === "string" && obj.sessionId) {
    return { kind: "session", sessionId: obj.sessionId };
  }
  if (type === "error" || (typeof obj.error === "string" && obj.error)) {
    return { kind: "error", message: String(obj.error ?? obj.message ?? "Muse Code error") };
  }
  if (type === "done" || type === "result" || type === "turn_end" || type === "completed") {
    if (typeof obj.text === "string" && obj.text) return { kind: "text", text: obj.text };
    return { kind: "done", stopReason: String(obj.stop_reason ?? obj.stopReason ?? "end_turn") };
  }
  if (obj.usage && typeof obj.usage === "object") {
    return { kind: "usage", usage: obj.usage };
  }
  if (type.includes("tool")) {
    return { kind: "tool", title: String(obj.title ?? obj.name ?? obj.tool ?? "tool") };
  }
  const delta = obj.delta ?? obj.text ?? obj.content ?? obj.message;
  if (typeof delta === "string" && delta) return { kind: "text", text: delta };
  return { kind: "ignored" };
}

/** Check whether Meta Model API credentials exist in env, `~/.iris/litellm.env`, or `~/.muse`. Never logs secrets. */
export function hasMuseCredentials(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
  irisHome: string = process.env.IRIS_HOME || join(home, ".iris"),
): boolean {
  if (env.META_API_KEY?.trim() || env.MUSE_API_KEY?.trim()) return true;
  const envFile = join(irisHome, "litellm.env");
  if (existsSync(envFile)) {
    try {
      const txt = readFileSync(envFile, "utf8");
      if (/^\s*(META_API_KEY|MUSE_API_KEY)\s*=\s*"?[^"#\r\n]+/m.test(txt)) return true;
    } catch {
      /* ignore unreadable env file */
    }
  }
  return (
    existsSync(join(home, ".muse", "auth.json")) || existsSync(join(home, ".muse", "config.json"))
  );
}

/** Probe whether the `muse` CLI binary is installed and authenticated. */
export async function probeMuseStatus(): Promise<{
  installed: boolean;
  version: string | null;
  authenticated: boolean;
  defaultModel: string;
}> {
  const bin = process.platform === "win32" ? "muse.exe" : "muse";
  const res = await execCliSafe(bin, ["--version"], { timeoutMs: 2_500 });
  const out = `${res.stdout}\n${res.stderr}`.trim();
  const ok = !res.timedOut && !res.error && res.code === 0;
  const version = ok ? out || "installed" : null;
  const authenticated = hasMuseCredentials();
  return {
    installed: ok,
    version,
    authenticated,
    defaultModel: MUSE_DEFAULT_MODEL.pickerLabel,
  };
}
