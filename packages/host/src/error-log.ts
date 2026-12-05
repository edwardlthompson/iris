import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { redactDiagnostic } from "./error-redact.js";

/** One line of the local error log. Every text field is redacted and capped before it is written. */
export type ErrorEntry = {
  ts: string;
  source: "host" | "phone";
  kind: "crash" | "error" | "report";
  message: string;
  stack: string;
  where: string;
  version: string;
  platform: string;
  description: string;
};

const LIMITS = {
  message: 1000,
  stack: 4000,
  where: 120,
  version: 60,
  platform: 120,
  description: 2000,
} as const;
/** The log is trimmed to its newest KEEP_LINES once it grows past TRIM_AT_LINES. */
const KEEP_LINES = 300;
const TRIM_AT_LINES = 500;

function defaultHome(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

/** The local log lives in `errors/` under the Iris home, as the Build Plan's error-reporting row names it. */
export function errorLogFile(home: string = defaultHome()): string {
  return join(home, "errors", "errors.jsonl");
}

function clip(value: unknown, max: number, home: string): string {
  return redactDiagnostic(value, home).slice(0, max);
}

/** Turns a phone's `client_error` payload into a log entry, or null when it carries no message. */
export function phoneErrorEntry(
  payload: unknown,
  home: string = defaultHome(),
  now: Date = new Date(),
): ErrorEntry | null {
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const message = clip(p.message, LIMITS.message, home);
  if (!message.trim()) return null;
  const kind = p.kind === "crash" || p.kind === "report" ? p.kind : "error";
  return {
    ts: now.toISOString(),
    source: "phone",
    kind,
    message,
    stack: clip(p.stack, LIMITS.stack, home),
    where: clip(p.where, LIMITS.where, home),
    version: clip(p.version, LIMITS.version, home),
    platform: clip(p.platform, LIMITS.platform, home),
    description: clip(p.description, LIMITS.description, home),
  };
}

/** The entry for a crash in the host itself. */
export function hostErrorEntry(
  error: unknown,
  where: string,
  home: string = defaultHome(),
  now: Date = new Date(),
): ErrorEntry {
  const err = error instanceof Error ? error : undefined;
  return {
    ts: now.toISOString(),
    source: "host",
    kind: "crash",
    message: clip(err ? err.message : String(error), LIMITS.message, home),
    stack: clip(err?.stack ?? "", LIMITS.stack, home),
    where: clip(where, LIMITS.where, home),
    version: "",
    platform: process.platform,
    description: "",
  };
}

function trimLog(file: string): void {
  const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  if (lines.length <= TRIM_AT_LINES) return;
  writeFileSync(file, `${lines.slice(-KEEP_LINES).join("\n")}\n`, "utf8");
}

/** Appends one entry. Logging must never be the thing that crashes the host, so a write failure returns false. */
export function recordError(entry: ErrorEntry | null, home: string = defaultHome()): boolean {
  if (!entry) return false;
  try {
    mkdirSync(dirname(errorLogFile(home)), { recursive: true });
    const file = errorLogFile(home);
    appendFileSync(file, `${JSON.stringify(entry)}\n`, "utf8");
    trimLog(file);
    return true;
  } catch {
    return false;
  }
}

/** The newest entries first. A damaged line is skipped, not fatal. */
export function readRecentErrors(limit = 20, home: string = defaultHome()): ErrorEntry[] {
  try {
    const lines = readFileSync(errorLogFile(home), "utf8").split("\n").filter(Boolean);
    const out: ErrorEntry[] = [];
    for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
      try {
        const parsed = JSON.parse(lines[i] ?? "") as Partial<ErrorEntry>;
        if (typeof parsed.message === "string") out.push(parsed as ErrorEntry);
      } catch {
        /* a damaged line is skipped */
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Writes an uncaught error or unhandled rejection to the local log, then exits as Node does by default. Node already
 * exits on both, so this only adds the record.
 */
export function installProcessErrorLog(home: string = defaultHome()): void {
  process.on("uncaughtException", (error) => {
    recordError(hostErrorEntry(error, "uncaughtException", home), home);
    console.error(error);
    process.exit(1);
  });
  process.on("unhandledRejection", (reason) => {
    recordError(hostErrorEntry(reason, "unhandledRejection", home), home);
    console.error(reason);
    process.exit(1);
  });
}
