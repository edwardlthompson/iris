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
  if (repeats < REPEAT_LIMIT) return { note: "", stop: false, repeats };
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
  if (repeats < REPEAT_LIMIT) return { note: "", stop: false, repeats };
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

    // 1 & 2. Repeated identical action+error (3x) or identical action+observation (3x)
    const last3 = this.history.slice(-3);
    if (last3.length === 3 && last3.every((h) => h.sig === sig && h.outcome === outcome)) {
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
