/**
 * Counts identical failing tool calls within one run using canonicalized JSON arguments,
 * and provides a 5-class StuckDetector (OpenHands-inspired, MIT pattern, #165):
 *  1. Repeated action + identical observation
 *  2. Repeated action + normalized error fingerprint
 *  3. Consecutive agent monologue without tool progress
 *  4. Alternating A-B-A-B ping-pong loop
 *  5. Context-overflow / condensation loop
 */
import { repairToolCallArguments } from "./pool-tool-repair.js";

export const REPEAT_LIMIT = 3;

/**
 * Steps the no-progress check looks back over (#160). A failing call with one named error that comes back inside this
 * window counts, even with edits, reads or other results between the failures. Under the 16 steps StuckDetector keeps.
 */
const FAILURE_WINDOW_STEPS = 12;

/**
 * Identical failures of a read-only check before Iris stops the run. A check reports a result (tests, verify,
 * `--check` status scripts, git and gh queries), so repeating it cannot damage the work; it only spends steps and
 * budget, which the step limit and spend guard still cap. Mutating commands keep REPEAT_LIMIT. This sets the retry
 * budget only: what a command may do is still decided by commandGuardReason.
 */
export const READ_ONLY_CHECK_REPEAT_LIMIT = 6;

const READ_ONLY_CHECK_NOTE = `\n\n[Guardian: this read-only check has failed the same way ${REPEAT_LIMIT} times. A check reports a result; it is not a retry target. Record it as the blocker, finish whatever the request still allows without it (a commit that does not depend on it, for example), and report. Iris ends the run after ${READ_ONLY_CHECK_REPEAT_LIMIT} identical results.]`;

/** Each chained part of a command must match one of these to count as a read-only check. */
const READ_ONLY_SEGMENT_RES: readonly RegExp[] = [
  /^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:verify|test|lint|typecheck|validate)(?:\s|$)/i,
  /^npx\s+(?:vitest|jest|eslint)(?:\s|$)/i,
  /^npx\s+tsc\s+--noEmit(?:\s|$)/i,
  /^(?:python3?|py)\s+\S+\.py\b(?:\s+\S+)*\s+--check(?:\s|$)/i,
  /^node\s+\S*(?:typecheck|verify|lint|check)\S*\.m?js(?:\s|$)/i,
  /^git\s+(?:status|diff|log|show|ls-files|rev-parse|describe|fetch|ls-remote)(?:\s|$)/i,
  /^git\s+branch\s+--show-current\s*$/i,
  /^git\s+tag\s+(?:-l|--list)(?:\s|$)/i,
  /^gh\s+(?:run|release|pr|issue)\s+(?:view|list|watch|status)(?:\s|$)/i,
  /^(?:cd|echo|cat|type|ls|dir|head|tail|wc|grep|rg|findstr|cut|Get-Content|Get-ChildItem|Get-Item|Test-Path|Select-String|Select-Object|Where-Object|Sort-Object|Format-Table|Format-List|Out-String|Measure-Object)(?:\s|$)/i,
];

const CHAIN_SPLIT_RE = /&&|\|\||[;|&\n]/;
const UNSAFE_SHELL_RE =
  /\$\(|`|[{}]|\beval\b|\b(?:bash|sh|zsh|cmd|powershell|pwsh)\b[^|;&\n]*\s-(?:c|command|e)\b|\b(?:python3?|node)\s+-[ce]\b|\bInvoke-Expression\b|\biex\b/i;
const WRITE_FLAG_RE =
  /(?:^|\s)(?:-u|-U|--update|--update-snapshot|--fix|--write)(?=\s|$)|(?:^|\s)--output(?:=|\s)/i;
const COMMAND_TOOLS = new Set(["propose_command", "shell_session"]);

/**
 * True when a shell command only reads or checks: every chained part is a known check, status query or read, with no
 * file redirect, no inline code, no braces and no write flag. Used to pick the retry budget, never to allow a command.
 */
export function isReadOnlyCheckCommand(command: string): boolean {
  const text = String(command || "").trim();
  if (!text || UNSAFE_SHELL_RE.test(text) || WRITE_FLAG_RE.test(text)) return false;
  // `2>&1`, `2>$null` and `2>/dev/null` write no file; any other `>` does.
  const stripped = text
    .replace(/\d?>&\d/g, " ")
    .replace(/\d?>\s*(?:\$null|\/dev\/null|nul)\b/gi, " ");
  if (stripped.includes(">")) return false;
  const parts = stripped
    .split(CHAIN_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 && parts.every((p) => READ_ONLY_SEGMENT_RES.some((re) => re.test(p)));
}

/** Identical failures allowed before the run stops: READ_ONLY_CHECK_REPEAT_LIMIT for a read-only check, else REPEAT_LIMIT. */
export function failureRepeatLimit(
  name: string,
  rawArgs: string | undefined,
  repairedArgs?: Record<string, unknown>,
): number {
  if (!COMMAND_TOOLS.has(name)) return REPEAT_LIMIT;
  const parsed = repairedArgs ?? (rawArgs ? repairToolCallArguments(rawArgs) : {});
  const command = typeof parsed.command === "string" ? parsed.command : "";
  return isReadOnlyCheckCommand(command) ? READ_ONLY_CHECK_REPEAT_LIMIT : REPEAT_LIMIT;
}

export const FILE_MUTATING_TOOLS = new Set([
  "edit_file",
  "propose_patch",
  "write_file",
  "delete_file",
  "atomic_edit",
  "ast_rewrite",
  "notebook_edit",
]);

export function resetCommandRepeatsAfterEdit(counts: Map<string, number>): void {
  for (const key of counts.keys()) {
    if (key.startsWith("propose_command|") || key.startsWith("shell_session|")) {
      counts.delete(key);
    }
  }
}

export function repeatedCommandError(
  errorCounts: Map<string, number>,
  name: string,
  rawArgs: string | undefined,
  result: string,
  failed: boolean,
  repairedArgs?: Record<string, unknown>,
): RepeatedFailure {
  const signature = canonicalCallSignature(name, rawArgs, repairedArgs);
  if (!failed) {
    for (const key of errorCounts.keys()) {
      if (key.startsWith(`${signature}\n`)) errorCounts.delete(key);
    }
    return { note: "", stop: false, repeats: 0 };
  }
  const errKey = `${signature}\n${normalizeErrorFingerprint(result)}`;
  const repeats = (errorCounts.get(errKey) ?? 0) + 1;
  errorCounts.set(errKey, repeats);
  const limit = failureRepeatLimit(name, rawArgs, repairedArgs);
  if (repeats === REPEAT_LIMIT && limit > REPEAT_LIMIT) {
    return { note: READ_ONLY_CHECK_NOTE, stop: false, repeats };
  }
  if (repeats < limit) return { note: "", stop: false, repeats };
  return {
    note: `\n\n[Guardian: this command failed ${repeats} times with the same error. Change approach or stop and report the failure.]`,
    stop: true,
    repeats,
  };
}

export type RepeatedFailure = {
  note: string;
  stop: boolean;
  repeats: number;
};

/** Deterministic JSON serialization independent of key order or whitespace. */
export function stableArgStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((v) => stableArgStringify(v)).join(",")}]`;
  const rec = value as Record<string, unknown>;
  const keys = Object.keys(rec).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableArgStringify(rec[k])}`).join(",")}}`;
}

export function canonicalCallSignature(
  name: string,
  rawArgs: string | undefined,
  repairedArgs?: Record<string, unknown>,
): string {
  const parsed = repairedArgs ?? (rawArgs ? repairToolCallArguments(rawArgs) : {});
  const keys = Object.keys(parsed);
  const payload = keys.length > 0 ? stableArgStringify(parsed) : String(rawArgs ?? "").trim();
  return `${name}|${payload}`;
}

const ERROR_LINE_RE =
  /^(?:e:\s|error\b|.*:\d+(?::\d+)?\s*(?:error|unresolved|cannot|failed)|.*\berror\s+TS\d+|.*\berror\[E\d+\]|FAIL(?:ED)?\b|AssertionError\b|SyntaxError\b|TypeError\b|ReferenceError\b|Unresolved reference|Exception in thread\b)/i;

/** Strips volatile numbers/timestamps/temp paths and focuses on actual error lines (not Gradle/Cargo banners). */
export function normalizeErrorFingerprint(text: string): string {
  const raw = String(text || "");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const errorLines = lines.filter((l) => ERROR_LINE_RE.test(l));
  const focused = errorLines.length > 0 ? errorLines.slice(0, 8).join("\n") : raw.slice(-500);
  return focused
    .slice(0, 500)
    .toLowerCase()
    .replace(/\b\d{4}-\d{2}-\d{2}[t ]\d{2}:\d{2}:\d{2}(?:\.\d+)?z?\b/g, "<ts>")
    .replace(/\b\d+ms\b|\b\d+(?:\.\d+)?s\b/g, "<dur>")
    .replace(/:\d+:\d+\b/g, ":<l>:<c>")
    .replace(/\bline\s+\d+\b/g, "line <n>")
    .replace(/\b0x[0-9a-f]+\b/g, "<hex>")
    .replace(/\s+/g, " ")
    .trim();
}

/** True when a result names an error on one of its lines: the lines normalizeErrorFingerprint keeps. */
export function namesAnError(text: string): boolean {
  return String(text || "")
    .split(/\r?\n/)
    .some((l) => ERROR_LINE_RE.test(l.trim()));
}

export function repeatedFailure(
  counts: Map<string, number>,
  name: string,
  rawArgs: string | undefined,
  failed: boolean,
  repairedArgs?: Record<string, unknown>,
): RepeatedFailure {
  if (!failed) return { note: "", stop: false, repeats: 0 };
  const signature = canonicalCallSignature(name, rawArgs, repairedArgs);
  const repeats = (counts.get(signature) ?? 0) + 1;
  counts.set(signature, repeats);
  if (repeats < failureRepeatLimit(name, rawArgs, repairedArgs)) {
    return { note: "", stop: false, repeats };
  }
  return {
    note: `\n\n[Guardian: this exact call has failed ${repeats} times. Change its input or stop and report the failure.]`,
    stop: true,
    repeats,
  };
}

/** The note alone, for a caller that only adds it to the reply. */
export function repeatedFailureNote(
  counts: Map<string, number>,
  name: string,
  rawArgs: string | undefined,
  failed: boolean,
): string {
  return repeatedFailure(counts, name, rawArgs, failed).note;
}

export type StuckKind =
  "repeat_action_obs" | "repeat_action_error" | "monologue" | "ping_pong" | "condensation_loop";

export type StuckVerdict = { stuck: boolean; kind?: StuckKind; reason?: string; warning?: string };

/** 5-class loop/stall detector for local and pooled agent runs. */
export class StuckDetector {
  private readonly history: Array<{ sig: string; outcome: string; failed: boolean }> = [];
  private monologueCount = 0;
  private nonShrinkingCompactions = 0;

  recordAction(
    name: string,
    rawArgs: string | undefined,
    result: string,
    failed: boolean,
    repairedArgs?: Record<string, unknown>,
  ): StuckVerdict {
    this.monologueCount = 0;
    const sig = canonicalCallSignature(name, rawArgs, repairedArgs);
    const outcome = normalizeErrorFingerprint(result);
    this.history.push({ sig, outcome, failed });
    if (this.history.length > 16) this.history.shift();

    // 1 & 2. Repeated identical action+error (3x; 6x for a failing read-only check) or identical action+observation (3x)
    const limit = failed ? failureRepeatLimit(name, rawArgs, repairedArgs) : REPEAT_LIMIT;
    const recent = this.history.slice(-limit);
    if (recent.length === limit && recent.every((h) => h.sig === sig && h.outcome === outcome)) {
      return failed
        ? {
            stuck: true,
            kind: "repeat_action_error",
            reason: `Repeated failing call "${name}" 3 times with the same error.`,
          }
        : {
            stuck: true,
            kind: "repeat_action_obs",
            reason: `Repeated identical call "${name}" 3 times with the same result.`,
          };
    }

    // 1b. The same failing call with the same named error, counted across the window: edits, reads or other results in
    // between do not hide it, and only a success of that same call clears it (#160). An opaque failure such as
    // "(no output)" matches every other opaque failure, so it is left to the checks above.
    if (failed && namesAnError(result)) {
      const count = this.failuresSinceSuccess(sig, outcome);
      if (count >= failureRepeatLimit(name, rawArgs, repairedArgs)) {
        return {
          stuck: true,
          kind: "repeat_action_error",
          reason: `Repeated failing call "${name}" ${count} times with the same error.`,
        };
      }
    }

    // Two identical results in a row: the next identical call stops the run, so the model is told now, while it can
    // still change course. Failing calls have their own counter and warning.
    const last2 = this.history.slice(-2);
    if (
      !failed &&
      last2.length === 2 &&
      last2.every((h) => h.sig === sig && h.outcome === outcome)
    ) {
      return {
        stuck: false,
        warning: `"${name}" returned the same result twice. A third identical call stops the run: change the input or act on what the result says.`,
      };
    }

    // 4. Alternating A-B-A-B ping-pong loop
    const last4 = this.history.slice(-4);
    if (
      last4.length === 4 &&
      last4[0]!.sig === last4[2]!.sig &&
      last4[1]!.sig === last4[3]!.sig &&
      last4[0]!.sig !== last4[1]!.sig &&
      last4[0]!.outcome === last4[2]!.outcome &&
      last4[1]!.outcome === last4[3]!.outcome
    ) {
      return {
        stuck: true,
        kind: "ping_pong",
        reason: `Alternating A-B-A-B ping-pong loop detected between two tool calls.`,
      };
    }
    return { stuck: false };
  }

  /** Failures of this call with this error inside the window, counted back to its last success. */
  private failuresSinceSuccess(sig: string, outcome: string): number {
    let count = 0;
    for (const h of this.history.slice(-FAILURE_WINDOW_STEPS).reverse()) {
      if (h.sig !== sig) continue;
      if (!h.failed) break;
      if (h.outcome === outcome) count += 1;
    }
    return count;
  }

  recordMonologue(limit = 3): StuckVerdict {
    this.monologueCount += 1;
    if (this.monologueCount >= limit) {
      return {
        stuck: true,
        kind: "monologue",
        reason: `Agent produced ${this.monologueCount} consecutive text-only turns without tool progress.`,
      };
    }
    return { stuck: false };
  }

  recordCondensation(beforeChars: number, afterChars: number, targetChars: number): StuckVerdict {
    if (afterChars <= targetChars || afterChars < beforeChars * 0.85) {
      this.nonShrinkingCompactions = 0;
      return { stuck: false };
    }
    this.nonShrinkingCompactions += 1;
    if (this.nonShrinkingCompactions >= 2) {
      return {
        stuck: true,
        kind: "condensation_loop",
        reason: `Context compaction failed to shrink prompt twice in a row (${beforeChars} -> ${afterChars} chars).`,
      };
    }
    return { stuck: false };
  }
}
