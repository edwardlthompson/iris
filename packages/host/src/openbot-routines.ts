/**
 * Clean-room OpenBot parity: routine checklists, Chief-of-Staff schedule defaults,
 * and persistent cross-bot findings log (proactivity with daily look cap).
 * Adapted from CopilotKit/OpenBot (MIT, b267acafb2f9aed9a8c8182c3fdb774f6b28ad63).
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { irisHome } from "./iris-home.js";

export const MOST_ROUTINE_PARTS = 10;
const PART_SHOWN = 80;
const LIST_ITEM_RE = /^(\s*)(?:[-*•+]|\d{1,2}[.)]|[a-z][.)])\s+(\S.*)$/i;
const CLOSED_MARK_RE = /\b(done|completed|blocked|skipped)\b/i;

export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export const CHIEF_OF_STAFF_DEFAULT = {
  briefTime: "08:00",
  briefWeekdays: [1, 2, 3, 4, 5] as readonly IsoWeekday[],
  intervalMinutes: 240,
  maxLooksPerDay: 8,
} as const;

export const CHIEF_OF_STAFF_SCHEDULES = [
  { minutes: 60, label: "Every hour" },
  { minutes: 240, label: "Every 4 hours" },
  { minutes: 720, label: "Twice a day" },
  { minutes: 1440, label: "Once a day" },
] as const;

export function scheduleWords(minutes: number): string {
  const known = CHIEF_OF_STAFF_SCHEDULES.find((s) => s.minutes === minutes);
  if (known) return known.label.toLowerCase();
  if (minutes % 60 === 0) return `every ${minutes / 60} hours`;
  return `every ${minutes} minutes`;
}

function shorten(text: string): string {
  return text.length > PART_SHOWN ? `${text.slice(0, PART_SHOWN - 1)}…` : text;
}

/** Extract outermost list items (2..10 items) from a multi-part routine instruction. */
export function routineParts(instruction: string): string[] {
  const items: { indent: number; text: string }[] = [];
  for (const line of instruction.split(/\r?\n/)) {
    const m = LIST_ITEM_RE.exec(line);
    if (!m) continue;
    items.push({
      indent: (m[1] ?? "").replace(/\t/g, "    ").length,
      text: (m[2] ?? "").replace(/\s+/g, " ").trim(),
    });
  }
  if (items.length < 2) return [];
  const outer = Math.min(...items.map((i) => i.indent));
  const parts = items
    .filter((i) => i.indent === outer && i.text.length > 0)
    .map((i) => shorten(i.text));
  return parts.length >= 2 && parts.length <= MOST_ROUTINE_PARTS ? parts : [];
}

export type ChecklistEvaluation = {
  complete: boolean;
  total: number;
  open: string[];
  nudge: string;
};

/** Verify that a reply closed each routine part as Done, Blocked, or Skipped. */
export function evaluateRoutineChecklist(
  parts: readonly string[],
  reply: string,
): ChecklistEvaluation {
  if (parts.length < 2) return { complete: true, total: parts.length, open: [], nudge: "" };
  const lines = reply.split(/\r?\n/);
  const open: string[] = [];
  parts.forEach((part, idx) => {
    const num = idx + 1;
    const words = part
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4)
      .slice(0, 3);
    const matched = lines.some((line) => {
      if (!CLOSED_MARK_RE.test(line)) return false;
      const lower = line.toLowerCase();
      if (new RegExp(`(?:^|\\s)(?:step\\s*|part\\s*|#)?${num}[.):\\s-]`).test(lower)) return true;
      return words.length > 0 && words.some((w) => lower.includes(w));
    });
    if (!matched) open.push(`${num}. ${part}`);
  });
  return {
    complete: open.length === 0,
    total: parts.length,
    open,
    nudge: open.length
      ? `Unclosed routine parts (${open.length}/${parts.length}): mark each Done, Blocked (reason), or Skipped (reason): ${open.join(" | ")}`
      : "",
  };
}

export type BotFinding = {
  ts: number;
  botId: string;
  botName: string;
  origin: "user" | "schedule" | "chief_of_staff" | "peer" | "routine";
  severity: "info" | "attention" | "error";
  summary: string;
};

function findingsPath(home = irisHome()): string {
  return join(home, "bot-findings.jsonl");
}

export function recordBotFinding(
  entry: Omit<BotFinding, "ts"> & { ts?: number | undefined },
  home = irisHome(),
): BotFinding | null {
  const summary = entry.summary.replace(/\s+/g, " ").trim().slice(0, 240);
  if (!summary) return null;
  const saved: BotFinding = { ...entry, summary, ts: entry.ts ?? Date.now() };
  try {
    const p = findingsPath(home);
    mkdirSync(dirname(p), { recursive: true });
    appendFileSync(p, `${JSON.stringify(saved)}\n`, "utf8");
  } catch {
    return null;
  }
  return saved;
}

export function listBotFindings(
  opts: {
    limit?: number | undefined;
    sinceMs?: number | undefined;
    home?: string | undefined;
  } = {},
): BotFinding[] {
  const p = findingsPath(opts.home);
  if (!existsSync(p)) return [];
  const rows: BotFinding[] = [];
  for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const parsed = JSON.parse(line) as BotFinding;
      if (opts.sinceMs && parsed.ts < opts.sinceMs) continue;
      rows.push(parsed);
    } catch {
      /* skip malformed line */
    }
  }
  return rows.sort((a, b) => b.ts - a.ts).slice(0, Math.max(1, opts.limit ?? 30));
}

export function isChiefOfStaffDue(opts: {
  lastLookAt?: number | undefined;
  now?: number;
  intervalMinutes?: number;
  looksToday?: number;
  maxLooksPerDay?: number;
}): boolean {
  const now = opts.now ?? Date.now();
  const max = opts.maxLooksPerDay ?? CHIEF_OF_STAFF_DEFAULT.maxLooksPerDay;
  if ((opts.looksToday ?? 0) >= max) return false;
  if (!opts.lastLookAt) return true;
  const intervalMs = (opts.intervalMinutes ?? CHIEF_OF_STAFF_DEFAULT.intervalMinutes) * 60_000;
  return now - opts.lastLookAt >= intervalMs;
}

export function formatChiefOfStaffDigest(findings: readonly BotFinding[], maxChars = 1800): string {
  if (!findings.length) return "Chief of Staff digest: no bot findings recorded yet.";
  const header = `Chief of Staff digest (${findings.length} recent finding${findings.length === 1 ? "" : "s"}):`;
  const lines = [header];
  let used = header.length;
  for (const f of findings) {
    const tag = f.severity === "error" ? "[ERR]" : f.severity === "attention" ? "[ATTN]" : "[INFO]";
    const line = `- ${tag} ${f.botName} (${f.origin}): ${f.summary}`;
    if (used + line.length + 1 > maxChars && lines.length > 1) break;
    lines.push(line);
    used += line.length + 1;
  }
  return lines.join("\n");
}
