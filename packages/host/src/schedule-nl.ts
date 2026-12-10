import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface ParsedSchedule {
  cron: string;
  label: string;
  timezone: string;
  nextRuns: string[];
}

/** Parse natural-language schedule expressions into cron + next 3 run timestamps. */
export function parseNaturalSchedule(
  phrase: string,
  timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  now = new Date(),
): ParsedSchedule {
  const s = String(phrase || "")
    .trim()
    .toLowerCase();
  const timeMatch = /(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/.exec(s);
  let hour = 9;
  let minute = 0;
  if (timeMatch) {
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2] || 0);
    if (timeMatch[3] === "pm" && hour < 12) hour += 12;
    if (timeMatch[3] === "am" && hour === 12) hour = 0;
  }
  let cron = `${minute} ${hour} * * *`;
  let intervalMs = 24 * 3600_000;
  if (/every\s+(\d+)\s*min/.test(s)) {
    const m = Math.max(1, Number(/every\s+(\d+)\s*min/.exec(s)?.[1] || 15));
    cron = `*/${m} * * * *`;
    intervalMs = m * 60_000;
  } else if (/every\s+(\d+)\s*hour/.test(s)) {
    const h = Math.max(1, Number(/every\s+(\d+)\s*hour/.exec(s)?.[1] || 1));
    cron = `0 */${h} * * *`;
    intervalMs = h * 3600_000;
  } else if (/weekday/.test(s)) {
    cron = `${minute} ${hour} * * 1-5`;
  } else if (/monday|mon\b/.test(s)) {
    cron = `${minute} ${hour} * * 1`;
    intervalMs = 7 * 24 * 3600_000;
  }
  const nextRuns: string[] = [];
  let cursor = new Date(now.getTime());
  if (intervalMs >= 24 * 3600_000) {
    cursor.setHours(hour, minute, 0, 0);
    if (cursor <= now) cursor = new Date(cursor.getTime() + intervalMs);
  } else {
    cursor = new Date(cursor.getTime() + intervalMs);
  }
  for (let i = 0; i < 3; i++) {
    nextRuns.push(
      new Date(cursor.getTime() + i * intervalMs).toLocaleString("en-US", { timeZone: timezone }),
    );
  }
  return { cron, label: phrase.trim() || cron, timezone, nextRuns };
}

export interface RunHistoryEntry {
  botId: string;
  at: number;
  summary: string;
  diff?: string | undefined;
}

function historyFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "schedule-history.json");
}

/** Compute a concise day-over-day line diff between two scheduled run summaries. */
export function computeRunDiff(prevText: string, nextText: string): string {
  const prev = new Set(
    prevText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const next = new Set(
    nextText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean),
  );
  const out: string[] = [];
  for (const l of next) if (!prev.has(l)) out.push(`+ ${l}`);
  for (const l of prev) if (!next.has(l)) out.push(`- ${l}`);
  return out.slice(0, 40).join("\n") || "(no changes since previous run)";
}

export function recordRunHistory(botId: string, summary: string): RunHistoryEntry {
  const file = historyFile();
  let all: RunHistoryEntry[] = [];
  if (existsSync(file)) {
    try {
      all = JSON.parse(readFileSync(file, "utf8")) as RunHistoryEntry[];
    } catch {
      all = [];
    }
  }
  const prev = [...all].reverse().find((r) => r.botId === botId);
  const entry: RunHistoryEntry = {
    botId,
    at: Date.now(),
    summary: summary.slice(0, 4000),
    diff: prev ? computeRunDiff(prev.summary, summary) : undefined,
  };
  all.push(entry);
  writeFileSync(file, JSON.stringify(all.slice(-200), null, 2), "utf8");
  return entry;
}

export function listRunHistory(botId?: string): RunHistoryEntry[] {
  const file = historyFile();
  if (!existsSync(file)) return [];
  try {
    const all = JSON.parse(readFileSync(file, "utf8")) as RunHistoryEntry[];
    return (botId ? all.filter((r) => r.botId === botId) : all).slice(-30).reverse();
  } catch {
    return [];
  }
}

/** Evaluate event-driven triggers (file_watch mtime or webhook/RSS change). */
export function checkFileTriggerChanged(
  filePath: string,
  lastMtimeMs = 0,
): { changed: boolean; mtimeMs: number } {
  if (!existsSync(filePath)) return { changed: false, mtimeMs: lastMtimeMs };
  const mtimeMs = statSync(filePath).mtimeMs;
  return { changed: mtimeMs > lastMtimeMs, mtimeMs };
}
