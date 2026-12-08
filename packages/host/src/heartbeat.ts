import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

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

/** Build the proactive heartbeat prompt, or null when no active items exist. */
export function buildHeartbeatPrompt(dir = irisDir()): string | null {
  const items = readHeartbeatChecklist(dir);
  if (!items.length) return null;
  return [
    "Proactive Heartbeat Check:",
    ...items.map((i) => (i.startsWith("-") ? i : `- ${i}`)),
    "If nothing requires the user's attention, reply with exactly HEARTBEAT_OK. Otherwise summarize only what needs attention.",
  ].join("\n");
}

export function isHeartbeatOk(reply: string): boolean {
  return /^\s*HEARTBEAT_OK\b/i.test(String(reply || ""));
}

/** Start a background .unref() heartbeat timer that alerts only when action is needed. */
export function startHeartbeatLoop(opts: {
  intervalMs?: number;
  runCheck: (prompt: string) => Promise<string>;
  onAlert: (text: string) => void;
}): () => void {
  const ms = Math.max(60_000, opts.intervalMs ?? 30 * 60_000);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    const prompt = buildHeartbeatPrompt();
    if (!prompt) return;
    busy = true;
    try {
      const reply = await opts.runCheck(prompt);
      if (reply && !isHeartbeatOk(reply)) opts.onAlert(reply);
    } catch {
      /* quiet background pulse */
    } finally {
      busy = false;
    }
  }, ms);
  timer.unref();
  return () => clearInterval(timer);
}
