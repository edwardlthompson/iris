/**
 * Plan usage from `claude -p "/usage"`. Matches the bars Claude Code shows in the terminal.
 * Costs nothing (zero tokens). Prefer this over the OAuth HTTP endpoint when the CLI is installed.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { claudeCommand } from "./cli-runtime.js";
import type { ClaudeUsageSnapshot } from "./oauth-usage.js";

const execFileAsync = promisify(execFile);

/** One line of the CLI report, e.g. "Current session: 60% used · resets …". */
const USED_LINE = /Current\s+(session|week(?:\s*\([^)]*\))?)\s*:\s*(\d+(?:\.\d+)?)\s*%\s*used/i;

/**
 * Remaining share from a "% used" figure. Null when the line is missing or not a number.
 */
export function leftFromUsedPct(used: number): number | null {
  if (!Number.isFinite(used)) return null;
  return Math.max(0, Math.min(100, Math.round(100 - used)));
}

/**
 * Parses the prose Claude Code prints for `/usage` into session and week remaining %.
 * Reset times stay null here — the OAuth reading supplies absolute resets when available.
 */
export function parseClaudeCliUsageText(
  text: string,
  now = Date.now(),
): ClaudeUsageSnapshot | null {
  let sessionLeft: number | null = null;
  let weekLeft: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = USED_LINE.exec(line);
    if (!m?.[1] || m[2] === undefined) continue;
    const label = m[1].toLowerCase();
    const used = Number(m[2]);
    const left = leftFromUsedPct(used);
    if (label.startsWith("session")) sessionLeft = left;
    else if (label.startsWith("week") && !/fable|opus|sonnet/i.test(label)) weekLeft = left;
  }
  if (sessionLeft == null && weekLeft == null) return null;
  return { sessionLeft, weekLeft, reset5h: null, reset7d: null, fetchedAt: now };
}

/** Pulls the `result` string out of `claude -p "/usage" --output-format json`, or treats plain stdout as the report. */
export function usageTextFromCliOutput(stdout: string): string {
  const trimmed = stdout.trim();
  if (!trimmed) return "";
  try {
    const parsed = JSON.parse(trimmed) as { result?: unknown };
    if (typeof parsed.result === "string" && parsed.result.trim()) return parsed.result;
  } catch {
    /* plain text report */
  }
  return trimmed;
}

export type CliUsageRunner = (
  cmd: string,
  args: string[],
  timeoutMs: number,
) => Promise<{ stdout: string; stderr: string }>;

async function defaultRun(
  cmd: string,
  args: string[],
  timeoutMs: number,
): Promise<{ stdout: string; stderr: string }> {
  const { stdout, stderr } = await execFileAsync(cmd, args, {
    timeout: timeoutMs,
    windowsHide: true,
    maxBuffer: 2 * 1024 * 1024,
    shell: process.platform === "win32" && !cmd.toLowerCase().endsWith(".exe"),
  });
  return { stdout: String(stdout ?? ""), stderr: String(stderr ?? "") };
}

/**
 * Asks Claude Code for the live plan bars. Returns null when the CLI is missing or the report does not parse.
 */
export async function claudeCliUsage(opts?: {
  now?: number;
  run?: CliUsageRunner;
  command?: string;
  timeoutMs?: number;
}): Promise<ClaudeUsageSnapshot | null> {
  const now = opts?.now ?? Date.now();
  const run = opts?.run ?? defaultRun;
  const cmd = opts?.command ?? claudeCommand();
  try {
    const { stdout, stderr } = await run(
      cmd,
      ["-p", "/usage", "--output-format", "json"],
      opts?.timeoutMs ?? 12_000,
    );
    const text = usageTextFromCliOutput(stdout) || usageTextFromCliOutput(stderr);
    return parseClaudeCliUsageText(text, now);
  } catch {
    return null;
  }
}
