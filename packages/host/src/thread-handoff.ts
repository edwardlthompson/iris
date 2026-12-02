import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { repoLockLine } from "./workspace-lock.js";
import { invalidateChatView } from "./chat-view-cache.js";
import { homedir } from "node:os";
import { join } from "node:path";

/** The live chat log keeps this many lines. Older rows move to the archive, not the hot path. */
export const CHAT_LOG_KEEP_LINES = 300;

/** Split log text into the last `keep` non-empty lines and everything older. Pure. */
export function splitChatLog(
  text: string,
  keep = CHAT_LOG_KEEP_LINES,
): { kept: string[]; archived: string[] } {
  const lines = text.split(/\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= keep) return { kept: lines, archived: [] };
  return { kept: lines.slice(-keep), archived: lines.slice(0, lines.length - keep) };
}

function rotateChatLog(): void {
  const file = logFile();
  if (!existsSync(file)) return;
  const { kept, archived } = splitChatLog(readFileSync(file, "utf8"));
  if (!archived.length) return;
  appendFileSync(join(irisDir(), "chat-log.archive.jsonl"), `${archived.join("\n")}\n`);
  writeFileSync(file, `${kept.join("\n")}\n`);
}

type Turn = {
  leg: string;
  role: "user" | "assistant";
  text: string;
  ts?: number | undefined;
  model?: string | undefined;
  effort?: string | undefined;
};

const turns: Turn[] = [];

function irisDir(): string {
  return process.env.IRIS_HOME || join(homedir(), ".iris");
}

function logFile(): string {
  return join(irisDir(), "chat-log.jsonl");
}

function stripPairing(text: string): string {
  return text
    .replace(/pairing code\s*[:*]+\s*\**\d{6}\**\.?/gi, "")
    .replace(/\bcode\s+\**\d{6}\**/gi, "");
}

/** One line, for the short handoff preface and for comparing replies. */
function clean(text: string): string {
  return stripPairing(text).replace(/\s+/g, " ").trim();
}

/**
 * A reply as it is stored and shown: paragraphs, lists and code keep their line breaks.
 * Only the noise goes: carriage returns, trailing spaces, and runs of three or more blank lines.
 */
export function tidyReply(text: string): string {
  return stripPairing(text)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function readLog(): Turn[] {
  try {
    const lines = readFileSync(logFile(), "utf8").trim().split(/\n/).slice(-24);
    return lines.flatMap((line) => {
      try {
        const row = JSON.parse(line) as Turn;
        return row.text ? [row] : [];
      } catch {
        return [];
      }
    });
  } catch {
    return [];
  }
}

function kept(row: Turn): boolean {
  return Boolean(row.text) && !/reply not captured yet/i.test(row.text);
}

/** Last few real turns from this process and the log, so the next program can continue. */
export function handoffPreface(): string {
  const seen = new Set<string>();
  const rows = [...readLog(), ...turns]
    .filter(kept)
    .filter((row) => {
      const key = `${row.leg}|${row.role}|${row.text}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(-2);
  if (!rows.length) return "";
  const lines = rows.map((t) => `${t.leg} ${t.role}: ${clean(t.text).slice(0, 180)}`);
  return `Earlier Iris chat:\n${lines.join("\n")}`;
}

const lockedPrompts = new Set<string>();

/**
 * Lock the user's original prompt into chat-log.jsonl immediately on submit, before the turn runs.
 * Guarantees the original prompt never disappears on turn end, error, stop, or failover.
 */
export function rememberUserPrompt(
  leg: string,
  text: string,
  meta?: { model?: string; effort?: string; startedAt?: number },
): void {
  const saidRaw = tidyReply(text);
  if (!saidRaw) return;
  const promptTs = meta?.startedAt ?? Date.now();
  const lockKey = `${promptTs}|${saidRaw.slice(0, 120)}`;
  if (lockedPrompts.has(lockKey)) return;
  lockedPrompts.add(lockKey);
  if (lockedPrompts.size > 64) {
    const first = lockedPrompts.values().next().value;
    if (first) lockedPrompts.delete(first);
  }
  const said = saidRaw.slice(0, 400);
  const model = meta?.model;
  const effort = meta?.effort;
  turns.push({ leg, role: "user", text: said, ts: promptTs, model, effort });
  if (turns.length > 24) turns.splice(0, turns.length - 24);
  try {
    mkdirSync(irisDir(), { recursive: true });
    appendFileSync(
      logFile(),
      `${JSON.stringify({ leg, role: "user", text: saidRaw.slice(0, 4000), ts: promptTs, model, effort })}\n`,
    );
    rotateChatLog();
  } catch {
    /* in-memory copy still preserves this session */
  }
  invalidateChatView();
}

export function rememberTurn(
  leg: string,
  text: string,
  detail = "",
  meta?: { model?: string; effort?: string; startedAt?: number },
): void {
  const saidRaw = tidyReply(text);
  const replyRaw = clean(detail) === "submitted" ? "" : tidyReply(detail);
  const said = saidRaw.slice(0, 400);
  const reply = replyRaw.slice(0, 400);
  const ts = Date.now();
  // The prompt is stamped when the turn started, so it sorts before the reply it produced.
  const promptTs = meta?.startedAt ?? ts;
  const model = meta?.model;
  const effort = meta?.effort;
  const lockKey = `${promptTs}|${saidRaw.slice(0, 120)}`;
  const alreadyLocked = Boolean(saidRaw && lockedPrompts.has(lockKey));
  if (said && !alreadyLocked)
    turns.push({ leg, role: "user", text: said, ts: promptTs, model, effort });
  if (reply && reply !== "submitted")
    turns.push({ leg, role: "assistant", text: reply, ts, model, effort });
  if (turns.length > 24) turns.splice(0, turns.length - 24);
  try {
    mkdirSync(irisDir(), { recursive: true });
    if (saidRaw && !alreadyLocked) {
      lockedPrompts.add(lockKey);
      appendFileSync(
        logFile(),
        `${JSON.stringify({ leg, role: "user", text: saidRaw.slice(0, 4000), ts: promptTs, model, effort })}\n`,
      );
    }
    if (replyRaw) {
      appendFileSync(
        logFile(),
        `${JSON.stringify({ leg, role: "assistant", text: replyRaw.slice(0, 8000), ts, model, effort })}\n`,
      );
    }
    rotateChatLog();
  } catch {
    /* the in-memory copy still hands off this session */
  }
  invalidateChatView();
}

export function withHandoff(text: string): string {
  const prior = handoffPreface();
  const body = prior ? `${prior}\n\n${text}` : text;
  return `${repoLockLine()}\n\n${body}`;
}
