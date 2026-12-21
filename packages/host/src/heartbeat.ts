import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { formatPendingCommitmentsForHeartbeat } from "./triggers/commitments.js";

const DEFAULT_TEMPLATE = [
  "# Iris Heartbeat Checklist",
  "# Add one bullet per proactive check you want Iris to run on its background pulse.",
  "# Lines starting with # are ignored. Leave empty to keep Heartbeat idle.",
  "# Example:",
  "# - Check git status for uncommitted work older than 2 hours",
].join("\n");

function irisDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

/** Read active (non-comment) checklist items from ~/.iris/HEARTBEAT.md. */
export function readHeartbeatChecklist(dir = irisDir()): string[] {
  const file = join(dir, "HEARTBEAT.md");
  if (!existsSync(file)) {
    try {
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, `${DEFAULT_TEMPLATE}\n`, "utf8");
    } catch {
      return [];
    }
    return [];
  }
  const raw = readFileSync(file, "utf8");
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
}

/** Build the proactive heartbeat prompt including pending commitments, or null when idle (C-021, C-022). */
export function buildHeartbeatPrompt(dir = irisDir()): string | null {
  const items = readHeartbeatChecklist(dir);
  const commitments = formatPendingCommitmentsForHeartbeat();
  const all = [...items, ...commitments];
  if (!all.length) return null;
  return [
    "Proactive Heartbeat Check:",
    ...all.map((i) => (i.startsWith("-") ? i : `- ${i}`)),
    "If nothing requires the user's attention, reply with exactly HEARTBEAT_OK. Otherwise summarize only what needs attention.",
  ].join("\n");
}

export function isHeartbeatOk(reply: string): boolean {
  return /^\s*HEARTBEAT_OK\b/i.test(String(reply || ""));
}

/** Start a background .unref() heartbeat timer respecting quiet hours and surfacing errors (C-021). */
export function startHeartbeatLoop(opts: {
  intervalMs?: number;
  isQuiet?: () => boolean;
  runCheck: (prompt: string) => Promise<string>;
  onAlert: (text: string) => void;
  onError?: (err: unknown) => void;
}): () => void {
  const ms = Math.max(60_000, opts.intervalMs ?? 30 * 60_000);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    if (opts.isQuiet?.()) return;
    const prompt = buildHeartbeatPrompt();
    if (!prompt) return;
    busy = true;
    try {
      const reply = await opts.runCheck(prompt);
      if (reply && !isHeartbeatOk(reply)) opts.onAlert(reply);
    } catch (err) {
      opts.onError?.(err);
    } finally {
      busy = false;
    }
  }, ms);
  timer.unref();
  return () => clearInterval(timer);
}
