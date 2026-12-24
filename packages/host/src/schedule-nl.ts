import { existsSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cronMatchesDate } from "./bots-schedules.js";
import { jsonArray, readStateFile } from "./state-file.js";

export interface ParsedSchedule {
  cron: string;
  label: string;
  timezone: string;
  nextRuns: string[];
  oneShotAt?: string;
}

const WEEKDAYS: Array<[RegExp, number]> = [
  [/\b(sunday|sun)\b/, 0],
  [/\b(monday|mon)\b/, 1],
  [/\b(tuesday|tue|tues)\b/, 2],
  [/\b(wednesday|wed)\b/, 3],
  [/\b(thursday|thu|thur|thurs)\b/, 4],
  [/\b(friday|fri)\b/, 5],
  [/\b(saturday|sat)\b/, 6],
];

/** Parse relative one-shot timers like "in 25 minutes", "in 2 hours", or "in 3 days" (C-009). */
export function parseRelativeTimer(phrase: string, now = new Date()): string | undefined {
  const m =
    /\bin\s+(\d+)\s*(sec|secs|second|seconds|min|mins|minute|minutes|hour|hours|hr|hrs|day|days)\b/i.exec(
      phrase,
    );
  if (!m) return undefined;
  const n = Math.max(1, Number(m[1]));
  const unit = m[2]!.toLowerCase();
  const mult = unit.startsWith("sec")
    ? 1_000
    : unit.startsWith("min")
      ? 60_000
      : unit.startsWith("h")
        ? 3600_000
        : 24 * 3600_000;
  return new Date(now.getTime() + n * mult).toISOString();
}

/** Compute the next `count` exact matching dates honoring cron fields, weekdays, DST, and IANA timezone (C-010). */
export function computeNextCronRuns(
  cron: string,
  timezone: string,
  now = new Date(),
  count = 3,
): string[] {
  const out: string[] = [];
  const startMin = Math.floor(now.getTime() / 60_000) * 60_000 + 60_000;
  // Scan up to 40 days minute-by-minute (bounded fast loop; skips non-matching hours quickly).
  const maxMs = 40 * 24 * 3600_000;
  for (let t = startMin; t <= startMin + maxMs && out.length < count; t += 60_000) {
    const d = new Date(t);
    if (cronMatchesDate(cron, d, timezone)) {
      out.push(d.toLocaleString("en-US", { timeZone: timezone }));
    }
  }
  return out;
}

/** Parse natural-language schedule expressions into cron + accurate next 3 runs (C-009, C-010). */
export function parseNaturalSchedule(
  phrase: string,
  timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  now = new Date(),
): ParsedSchedule {
  const s = String(phrase || "")
    .trim()
    .toLowerCase();
  const oneShotAt = parseRelativeTimer(s, now);
  if (oneShotAt) {
    const dt = new Date(oneShotAt);
    return {
      cron: `${dt.getMinutes()} ${dt.getHours()} ${dt.getDate()} ${dt.getMonth() + 1} *`,
      label: phrase.trim(),
      timezone,
      oneShotAt,
      nextRuns: [dt.toLocaleString("en-US", { timeZone: timezone })],
    };
  }
  const timeMatch = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/.exec(s);
  let hour = 9;
  let minute = 0;
  if (timeMatch && !/every\s+\d+\s*(min|hour)/.test(s)) {
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2] || 0);
    if (timeMatch[3] === "pm" && hour < 12) hour += 12;
    if (timeMatch[3] === "am" && hour === 12) hour = 0;
    hour = Math.min(23, Math.max(0, hour));
    minute = Math.min(59, Math.max(0, minute));
  }
  let cron = `${minute} ${hour} * * *`;
  const minStep = /every\s+(\d+)\s*min/.exec(s);
  const hrStep = /every\s+(\d+)\s*hour/.exec(s);
  if (minStep) {
    cron = `*/${Math.max(1, Number(minStep[1] || 15))} * * * *`;
  } else if (hrStep) {
    cron = `0 */${Math.max(1, Number(hrStep[1] || 1))} * * *`;
  } else if (/\bweekday(s)?\b/.test(s)) {
    cron = `${minute} ${hour} * * 1-5`;
  } else if (/\bweekend(s)?\b/.test(s)) {
    cron = `${minute} ${hour} * * 0,6`;
  } else if (/\blast\s+day\b/.test(s)) {
    cron = `${minute} ${hour} L * *`;
  } else if (/\bmonthly\b/.test(s)) {
    const dom = /\b(\d{1,2})(?:st|nd|rd|th)\b/.exec(s);
    cron = `${minute} ${hour} ${dom ? Math.min(31, Math.max(1, Number(dom[1]))) : 1} * *`;
  } else {
    const days = WEEKDAYS.filter(([re]) => re.test(s)).map(([, d]) => d);
    if (days.length) {
      cron = `${minute} ${hour} * * ${days.join(",")}`;
    }
  }
  return {
    cron,
    label: phrase.trim() || cron,
    timezone,
    nextRuns: computeNextCronRuns(cron, timezone, now, 3),
  };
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
  // Rule R-02: the history is written back with this run added, so an unreadable history is kept aside.
  const all = readStateFile(file, [] as RunHistoryEntry[], (text) =>
    jsonArray<RunHistoryEntry>(text),
  );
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
  const all = readStateFile(historyFile(), [] as RunHistoryEntry[], (text) =>
    jsonArray<RunHistoryEntry>(text),
  );
  return (botId ? all.filter((r) => r.botId === botId) : all).slice(-30).reverse();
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
