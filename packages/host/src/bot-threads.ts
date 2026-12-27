import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { emitProducerEvent } from "./feed/feed-producers.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";
import type { BotActivityItem } from "./bot-run-types.js";
import { readStateFile } from "./state-file.js";

/** A document a bot made. The file stays on this host until the user saves it from the phone. */
export type BotAttachment = { id: string; filename: string; mime: string; bytes: number };

/** One model a turn tried: whether it answered, and if not, how the proxy refused it. */
export type BotAttempt = {
  /** The model asked, without the pool prefix. */
  model: string;
  ok: boolean;
  /** The HTTP status the proxy answered with, when it refused the call. */
  httpStatus?: number | undefined;
  /** Why the attempt failed: the proxy's error text when it refused, else the error message. Redacted and cut short. */
  detail?: string | undefined;
  /** Milliseconds this attempt took. */
  ms: number;
};

/** How a bot reply was reached. Kept with its thread entry, so a slow or failed reply can be read back. */
export type BotTiming = {
  /** Milliseconds from the start of the turn to the first token streamed. Unset when no token streamed. */
  firstTokenMs?: number | undefined;
  /** Milliseconds from the start of the turn to its end. */
  totalMs: number;
  /** Requests sent to the proxy across every attempt, retries included. */
  modelCalls: number;
  /** Tool steps the answer ran. */
  toolSteps: number;
  /** The model the router picked, without the pool prefix. */
  picked: string;
  /** The model that answered, without the pool prefix. Unset when nothing answered. */
  answered?: string | undefined;
  /** Every model tried, in order. Its length is the number of candidates tried. */
  attempts: BotAttempt[];
};

export type BotThreadEntry = {
  role: "user" | "bot" | "schedule" | "peer";
  text: string;
  /** For a peer message: the name of the bot that answered. */
  from?: string | undefined;
  /** For a peer message: the question that was asked. */
  question?: string | undefined;
  model?: string | undefined;
  why?: string | undefined;
  costUsd?: number | undefined;
  ok?: boolean | undefined;
  attachments?: BotAttachment[] | undefined;
  /** How the reply was reached. Set on a bot's reply, and on a failed turn. */
  timing?: BotTiming | undefined;
  /** The model's reasoning for a bot's reply, shown collapsed under it. */
  thinking?: string | undefined;
  /** The turn's feed lines (route note, sent text, sessions, turn complete), shown above the reply. */
  activity?: BotActivityItem[] | undefined;
  /** User thumbs feedback on a bot reply. */
  vote?: "up" | "down" | undefined;
  at: number;
};

function threadFile(botId: string): string {
  const safe = String(botId || "default")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 64);
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-threads");
  mkdirSync(dir, { recursive: true });
  return join(dir, `${safe}.jsonl`);
}

/** Append one user message, bot reply, or scheduled briefing into a bot's persistent thread. */
export function appendBotThread(
  botId: string,
  entry: Omit<BotThreadEntry, "at"> & { at?: number },
): BotThreadEntry {
  const full: BotThreadEntry = { ...entry, at: entry.at ?? Date.now() };
  try {
    appendFileSync(threadFile(botId), `${JSON.stringify(full)}\n`, "utf8");
  } catch {
    /* ignore */
  }
  if (full.role === "bot" || full.role === "schedule") {
    emitProducerEvent("bot.turn_end", {
      actor: botId,
      refs: [botId],
      summary: full.text || `${full.role} turn finished`,
    });
  }
  return full;
}

/** Read the last `limit` messages from a bot's persistent thread. */
/**
 * The line a bot's thread shows the moment its scheduled run is pressed, so the owner sees the run started before it
 * finishes. A scheduled run only writes its reply at the end.
 */
export function noteScheduleRunStarted(
  botId: string,
  scheduleName: string,
  at = Date.now(),
): BotThreadEntry {
  const name = scheduleName.trim().slice(0, 120) || "Scheduled task";
  return appendBotThread(botId, { role: "schedule", text: `Running ${name} now…`, at });
}

/** The thread's lines, read through readStateFile (R-02). A missing file has no lines. */
function threadLines(file: string): string[] {
  return readStateFile(file, [] as string[], (text) => text.split(/\r?\n/).filter(Boolean));
}

/** One thread line as an entry, or null when the line does not parse. */
function parseThreadLine(line: string): BotThreadEntry | null {
  try {
    return JSON.parse(line) as BotThreadEntry;
  } catch {
    return null;
  }
}

export function readBotThread(botId: string, limit = 60): BotThreadEntry[] {
  return threadLines(threadFile(botId))
    .slice(-limit)
    .map(parseThreadLine)
    .filter((x): x is BotThreadEntry => x !== null);
}

/**
 * Formats recent bot conversation turns (including scheduled briefings) so stateless CLI legs
 * (like Claude Code) and post-schedule follow-ups never suffer cross-leg amnesia.
 */
export function formatRecentBotThread(
  botId: string,
  maxEntries = 20,
  maxChars = 48_000,
  excludeTrailingUserText?: string,
): string {
  const raw = readBotThread(botId, Math.max(maxEntries + 8, 28));
  const filtered = raw.filter((e) => {
    if (e.role !== "user" && e.role !== "bot" && e.role !== "schedule") return false;
    if (e.ok === false) return false;
    const text = String(e.text ?? "").trim();
    if (!text) return false;
    if (e.role === "schedule" && /^Running .+ now…$/.test(text)) return false;
    return true;
  });
  const norm = (s: string) => s.replace(/\s+/g, " ").trim();
  if (excludeTrailingUserText && filtered.length) {
    const last = filtered[filtered.length - 1]!;
    if (last.role === "user" && norm(last.text) === norm(excludeTrailingUserText)) {
      filtered.pop();
    }
  }
  const tail = filtered.slice(-maxEntries);
  if (!tail.length) return "";
  const lines: string[] = [];
  let used = 0;
  for (let i = tail.length - 1; i >= 0; i -= 1) {
    const e = tail[i]!;
    const label =
      e.role === "user" ? "Owner" : e.role === "schedule" ? "Bot (scheduled briefing)" : "Bot";
    const clipped = String(e.text ?? "")
      .trim()
      .slice(0, 16_000);
    const line = `${label}: ${clipped}`;
    if (lines.length > 0 && used + line.length + 1 > maxChars) break;
    lines.push(line);
    used += line.length + 1;
  }
  lines.reverse();
  return `[Recent conversation — continue seamlessly from this context; do NOT ignore prior questions or proposals]\n${lines.join("\n\n")}`;
}

/** Aggregated run and spend counts for one bot. */
export type BotUsageSummary = {
  runs: number;
  runs24h: number;
  costUsd: number;
  cost24hUsd: number;
  lastAt: number | null;
};

/** Summarize total and 24-hour runs and spend from a bot's persistent thread. */
export function summarizeBotUsage(botId: string, nowMs = Date.now()): BotUsageSummary {
  const entries = readBotThread(botId, 500);
  const cutoff = nowMs - 86_400_000;
  let runs = 0;
  let runs24h = 0;
  let costUsd = 0;
  let cost24hUsd = 0;
  let lastAt: number | null = null;
  for (const e of entries) {
    if (e.role !== "bot" && e.role !== "schedule") continue;
    runs += 1;
    const c = typeof e.costUsd === "number" && Number.isFinite(e.costUsd) ? e.costUsd : 0;
    costUsd += c;
    if (typeof e.at === "number" && Number.isFinite(e.at)) {
      if (lastAt === null || e.at > lastAt) lastAt = e.at;
      if (e.at >= cutoff) {
        runs24h += 1;
        cost24hUsd += c;
      }
    }
  }
  return { runs, runs24h, costUsd, cost24hUsd, lastAt };
}

/** Clear a bot's persistent thread. */
export function clearBotThread(botId: string): void {
  try {
    writeFileSync(threadFile(botId), "", "utf8");
  } catch {
    /* ignore */
  }
}

/** Set or clear a thumbs up/down vote on a bot thread entry by index (within the last 1000 entries). */
export function setBotThreadVote(
  botId: string,
  idx: number,
  vote: "up" | "down" | null,
): BotThreadEntry[] {
  const file = threadFile(botId);
  try {
    const raw = threadLines(file);
    const start = Math.max(0, raw.length - 1000);
    // Rule R-02: a line that does not parse is written back byte for byte; only the voted entry's line changes.
    const rows = raw.slice(start).map((line) => ({ line, entry: parseThreadLine(line) }));
    const parsed = rows.filter(
      (r): r is { line: string; entry: BotThreadEntry } => r.entry !== null,
    );
    if (idx < 0 || idx >= parsed.length) return parsed.map((r) => r.entry);
    const target = parsed[idx]!;
    const entry = { ...target.entry };
    if (vote === "up" || vote === "down") entry.vote = vote;
    else delete entry.vote;
    target.entry = entry;
    target.line = JSON.stringify(entry);
    const nextLines = [...raw.slice(0, start), ...rows.map((r) => r.line)];
    writeFileSync(file, nextLines.length ? `${nextLines.join("\n")}\n` : "", "utf8");
    return parsed.map((r) => r.entry);
  } catch {
    return readBotThread(botId, 1000);
  }
}

export type BotThreadSearchHit = {
  id: string;
  botId: string;
  title: string;
  project: string;
  snippet: string;
  ts: number;
};

/**
 * Search across all saved bot threads for matching bot names, folders, or message text.
 * Returns one hit per matching bot (with the most recent matching snippet).
 */
export function searchBotThreads(
  bots: Array<{ id: string; name: string; folder?: string }>,
  query: string,
  maxHits = 30,
): BotThreadSearchHit[] {
  const q = String(query ?? "")
    .trim()
    .toLowerCase();
  const hits: BotThreadSearchHit[] = [];
  for (const bot of bots) {
    const entries = readBotThread(bot.id, 500);
    const metaMatch =
      !q || bot.name.toLowerCase().includes(q) || (bot.folder ?? "").toLowerCase().includes(q);
    let matchedEntry: BotThreadEntry | undefined;
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const e = entries[i]!;
      if (
        q &&
        String(e.text ?? "")
          .toLowerCase()
          .includes(q)
      ) {
        matchedEntry = e;
        break;
      }
    }
    if (!metaMatch && !matchedEntry) continue;
    const sample = matchedEntry ?? entries[entries.length - 1];
    const rawText = String(sample?.text ?? "")
      .replace(/\s+/g, " ")
      .trim();
    const snippet = rawText.length > 120 ? `${rawText.slice(0, 117)}...` : rawText;
    hits.push({
      id: `bot:${bot.id}`,
      botId: bot.id,
      title: `🤖 ${bot.name}`,
      project: bot.folder || "Bot",
      snippet,
      ts: sample?.at ?? 0,
    });
    if (hits.length >= maxHits) break;
  }
  return hits;
}

export interface BotSubThreadMeta {
  id: string;
  botId: string;
  title: string;
  archived?: boolean;
  starred?: boolean;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
}

function subThreadsIndexFile(botId: string): string {
  const safe = String(botId || "default")
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 64);
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-threads");
  mkdirSync(dir, { recursive: true });
  return join(dir, `${safe}.index.json`);
}

function subThreadKey(botId: string, threadId: string): string {
  return `${botId}__${String(threadId)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 32)}`;
}

/** List named sub-threads for a bot (archive/star/tag metadata) (B-036). */
export function listBotSubThreads(botId: string): BotSubThreadMeta[] {
  const rows = safeReadJson<unknown>(subThreadsIndexFile(botId), []);
  return Array.isArray(rows) ? (rows as BotSubThreadMeta[]) : [];
}

export function createBotSubThread(botId: string, title = "New Thread"): BotSubThreadMeta {
  const list = listBotSubThreads(botId);
  const now = Date.now();
  const meta: BotSubThreadMeta = {
    id: `t-${now.toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
    botId,
    title: String(title || "New Thread")
      .trim()
      .slice(0, 80),
    createdAt: now,
    updatedAt: now,
  };
  list.unshift(meta);
  atomicWriteJson(subThreadsIndexFile(botId), list);
  return meta;
}

export function updateBotSubThreadMeta(
  botId: string,
  threadId: string,
  patch: Partial<Pick<BotSubThreadMeta, "title" | "archived" | "starred" | "tags">>,
): BotSubThreadMeta[] {
  const list = listBotSubThreads(botId).map((t) =>
    t.id === threadId ? { ...t, ...patch, updatedAt: Date.now() } : t,
  );
  atomicWriteJson(subThreadsIndexFile(botId), list);
  return list;
}

export function deleteBotSubThread(botId: string, threadId: string): BotSubThreadMeta[] {
  const list = listBotSubThreads(botId).filter((t) => t.id !== threadId);
  atomicWriteJson(subThreadsIndexFile(botId), list);
  clearBotThread(subThreadKey(botId, threadId));
  return list;
}

export function appendSubThreadEntry(
  botId: string,
  threadId: string,
  entry: Omit<BotThreadEntry, "at"> & { at?: number },
): BotThreadEntry {
  const list = listBotSubThreads(botId).map((t) =>
    t.id === threadId ? { ...t, updatedAt: Date.now() } : t,
  );
  atomicWriteJson(subThreadsIndexFile(botId), list);
  return appendBotThread(subThreadKey(botId, threadId), entry);
}

export function readSubThread(botId: string, threadId: string, limit = 60): BotThreadEntry[] {
  return readBotThread(subThreadKey(botId, threadId), limit);
}
