import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { BotActivityItem } from "./bot-run-types.js";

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

export function readBotThread(botId: string, limit = 60): BotThreadEntry[] {
  const file = threadFile(botId);
  if (!existsSync(file)) return [];
  try {
    const lines = readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean);
    return lines
      .slice(-limit)
      .map((l) => {
        try {
          return JSON.parse(l) as BotThreadEntry;
        } catch {
          return null;
        }
      })
      .filter((x): x is BotThreadEntry => x !== null);
  } catch {
    return [];
  }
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
