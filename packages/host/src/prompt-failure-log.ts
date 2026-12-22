import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { redactDiagnostic } from "./error-redact.js";

export type PromptFailureSource = "code" | "pool" | "cli" | "bot" | "schedule";
export type PromptFailureCategory =
  | "compaction_loop"
  | "guardian_stop"
  | "max_steps"
  | "timeout"
  | "no_available_leg"
  | "unconfirmed"
  | "exception"
  | "bot_failed"
  | "error";

export interface PromptFailureLocalBudget {
  mode: string;
  numCtx: number;
  compactChars: number;
  reason?: string;
}

export interface PromptFailureUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
}

/** One self-contained diagnostic record written whenever Iris fails to finish a prompt. */
export interface PromptFailureEntry {
  id: string;
  ts: string;
  source: PromptFailureSource;
  category: PromptFailureCategory;
  leg: string;
  model: string;
  stopReason: string;
  cwd: string;
  prompt: string;
  error: string;
  reply: string;
  elapsedMs: number;
  steps: string[];
  notes: string[];
  streamPath: string;
  usage?: PromptFailureUsage;
  localBudget?: PromptFailureLocalBudget;
}

export interface RecordPromptFailureInput {
  source: PromptFailureSource;
  category?: PromptFailureCategory | undefined;
  leg: string;
  model?: string | undefined;
  stopReason?: string | undefined;
  cwd?: string | undefined;
  prompt?: string | undefined;
  error?: string | undefined;
  reply?: string | undefined;
  elapsedMs?: number | undefined;
  steps?: readonly string[] | undefined;
  notes?: readonly string[] | undefined;
  streamId?: string | undefined;
  usage?: PromptFailureUsage | undefined;
  localBudget?: PromptFailureLocalBudget | undefined;
  dedupKey?: string | undefined;
  home?: string | undefined;
  now?: Date | undefined;
}

const KEEP_LINES = 200;
const TRIM_AT_LINES = 300;
const DEDUP_WINDOW_MS = 5_000;
const recentKeys = new Map<string, number>();

function defaultHome(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

export function promptFailureLogFile(home: string = defaultHome()): string {
  return join(home, "errors", "prompt-failures.jsonl");
}

export function latestFailureFile(home: string = defaultHome()): string {
  return join(home, "errors", "latest-failure.md");
}

function clip(value: unknown, max: number, home: string): string {
  return redactDiagnostic(value, home).slice(0, max);
}

/** True when a finished turn ended in failure or incomplete state (never true for user cancel). */
export function isFailureStopReason(stopReason: string | undefined, text = ""): boolean {
  const sr = String(stopReason || "").toLowerCase();
  if (sr === "cancelled" || sr === "interrupted") return false;
  if (
    sr === "guardian_stop" ||
    sr === "timeout" ||
    sr === "max_steps" ||
    sr === "length" ||
    sr === "stalled" ||
    sr === "failed" ||
    sr === "no_available_leg" ||
    sr.startsWith("error")
  ) {
    return true;
  }
  const t = String(text || "").trim();
  return (
    t.startsWith("Stopped:") ||
    /^Reached the \d+-step limit\b/.test(t) ||
    t.startsWith("Could not finish that edit.")
  );
}

export function classifyFailureCategory(
  stopReason: string | undefined,
  errorOrReply = "",
): PromptFailureCategory {
  const sr = String(stopReason || "").toLowerCase();
  const text = String(errorOrReply || "").toLowerCase();
  if (text.includes("compaction failed to shrink")) return "compaction_loop";
  if (sr === "guardian_stop") return "guardian_stop";
  if (sr === "max_steps" || /step limit/.test(text)) return "max_steps";
  if (sr === "timeout" || /timed out|stalled/.test(text)) return "timeout";
  if (sr.includes("no_available_leg")) return "no_available_leg";
  if (sr === "unconfirmed") return "unconfirmed";
  return "error";
}

export function formatFailureMarkdown(e: PromptFailureEntry): string {
  const lines: string[] = [
    `# Latest Iris Prompt Failure (${e.id})`,
    "",
    `- **When:** ${e.ts}`,
    `- **Source / Leg / Model:** \`${e.source}\` / \`${e.leg}\` / \`${e.model || "unknown"}\``,
    `- **Category / Stop reason:** \`${e.category}\` / \`${e.stopReason}\``,
    `- **Elapsed:** ${Math.round(e.elapsedMs)} ms`,
    e.cwd ? `- **Workspace:** \`${e.cwd}\`` : "",
    e.streamPath ? `- **Full stream trace:** \`${e.streamPath}\`` : "",
    e.usage
      ? `- **Usage:** in=${e.usage.inputTokens ?? 0} out=${e.usage.outputTokens ?? 0} cost=$${(e.usage.costUsd ?? 0).toFixed(4)}`
      : "",
    e.localBudget
      ? `- **Local budget:** mode=\`${e.localBudget.mode}\` numCtx=\`${e.localBudget.numCtx}\` compactChars=\`${e.localBudget.compactChars}\` (${e.localBudget.reason || "n/a"})`
      : "",
    "",
    "## Prompt",
    "",
    e.prompt || "(not recorded)",
    "",
    "## Error / Stop Detail",
    "",
    e.error || e.reply || "(none)",
  ];
  if (e.notes.length) {
    lines.push("", "## Notes / Warnings", "", ...e.notes.map((n) => `- ${n}`));
  }
  if (e.steps.length) {
    lines.push(
      "",
      `## Tool Steps (${e.steps.length})`,
      "",
      ...e.steps.map((s, idx) => `${idx + 1}. ${s}`),
    );
  }
  if (e.reply && e.reply !== e.error) {
    lines.push("", "## Partial Reply", "", e.reply);
  }
  return `${lines
    .filter((l) => l !== undefined)
    .join("\n")
    .trim()}\n`;
}

function trimLog(file: string): void {
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  if (lines.length <= TRIM_AT_LINES) return;
  writeFileSync(file, `${lines.slice(-KEEP_LINES).join("\n")}\n`, "utf8");
}

/**
 * Appends a redacted failure record to `~/.iris/errors/prompt-failures.jsonl` and refreshes
 * `~/.iris/errors/latest-failure.md` so outside agents can inspect the latest failure in one read.
 * Never throws; returns false if skipped (dedup) or write fails.
 */
export function recordPromptFailure(input: RecordPromptFailureInput): boolean {
  const home = input.home ?? defaultHome();
  const now = input.now ?? new Date();
  const nowMs = now.getTime();
  const dKey =
    input.dedupKey ||
    input.streamId ||
    `${input.source}|${input.leg}|${input.model || ""}|${String(input.error || input.reply || "").slice(0, 120)}`;
  const prev = recentKeys.get(dKey);
  if (prev !== undefined && nowMs - prev < DEDUP_WINDOW_MS) return false;
  recentKeys.set(dKey, nowMs);
  if (recentKeys.size > 200) {
    for (const [k, at] of recentKeys) {
      if (nowMs - at > DEDUP_WINDOW_MS * 4) recentKeys.delete(k);
    }
  }

  const stopReason = clip(input.stopReason || "error", 80, home);
  const error = clip(input.error || "", 2_500, home);
  const reply = clip(input.reply || "", 2_500, home);
  const entry: PromptFailureEntry = {
    id: randomUUID().slice(0, 8),
    ts: now.toISOString(),
    source: input.source,
    category: input.category ?? classifyFailureCategory(stopReason, `${error}\n${reply}`),
    leg: clip(input.leg, 60, home),
    model: clip(input.model || "", 120, home),
    stopReason,
    cwd: clip(input.cwd || "", 300, home),
    prompt: clip(input.prompt || "", 2_000, home),
    error,
    reply,
    elapsedMs: Math.max(0, Math.round(input.elapsedMs ?? 0)),
    steps: (input.steps ?? []).slice(-40).map((s) => clip(s, 220, home)),
    notes: (input.notes ?? []).slice(-25).map((n) => clip(n, 320, home)),
    streamPath: input.streamId
      ? clip(join(home, "stream", `${input.streamId}.jsonl`), 300, home)
      : "",
    ...(input.usage ? { usage: input.usage } : {}),
    ...(input.localBudget
      ? {
          localBudget: {
            mode: clip(input.localBudget.mode, 32, home),
            numCtx: input.localBudget.numCtx,
            compactChars: input.localBudget.compactChars,
            ...(input.localBudget.reason
              ? { reason: clip(input.localBudget.reason, 220, home) }
              : {}),
          },
        }
      : {}),
  };

  try {
    const file = promptFailureLogFile(home);
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, `${JSON.stringify(entry)}\n`, "utf8");
    trimLog(file);
    writeFileSync(latestFailureFile(home), formatFailureMarkdown(entry), "utf8");
    return true;
  } catch {
    return false;
  }
}

/** Reads the newest prompt failures first. Damaged lines are skipped cleanly. */
export function readRecentPromptFailures(
  limit = 20,
  home: string = defaultHome(),
): PromptFailureEntry[] {
  try {
    const lines = readFileSync(promptFailureLogFile(home), "utf8").split("\n").filter(Boolean);
    const out: PromptFailureEntry[] = [];
    for (let i = lines.length - 1; i >= 0 && out.length < limit; i -= 1) {
      try {
        const parsed = JSON.parse(lines[i] ?? "") as Partial<PromptFailureEntry>;
        if (typeof parsed.id === "string" && typeof parsed.ts === "string") {
          out.push(parsed as PromptFailureEntry);
        }
      } catch {
        /* skip damaged line */
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function clearPromptFailureDedupForTest(): void {
  recentKeys.clear();
}
