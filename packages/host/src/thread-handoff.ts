import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { repoLockLine } from "./workspace-lock.js";
import { invalidateChatView } from "./chat-view-cache.js";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  appendChatTurn,
  chatMemoryFiles,
  chatMemoryHint,
  type ChatMemoryRow,
} from "./chat-memory.js";
import { jsonObject, readStateFile } from "./state-file.js";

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

function newChatFile(): string {
  return join(irisDir(), "new-chat.json");
}

function repoChatStateFile(): string {
  return join(irisDir(), "repo-chat-state.json");
}

function repoStateKey(repoPath: string): string {
  return repoPath.replace(/\\/g, "/").toLowerCase();
}

export type RepoChatState = { activeChatId?: string | null; since?: number };

/** Every repo's chat state. Rule R-02: saveRepoChatState writes all of them back, so an unreadable file is kept aside. */
function readRepoChatStates(): Record<string, RepoChatState> {
  return readStateFile(repoChatStateFile(), {} as Record<string, RepoChatState>, (text) =>
    jsonObject<Record<string, RepoChatState>>(text),
  );
}

export function readRepoChatState(repoPath: string): RepoChatState | null {
  return readRepoChatStates()[repoStateKey(repoPath)] ?? null;
}

export function saveRepoChatState(repoPath: string, patch: RepoChatState): void {
  mkdirSync(irisDir(), { recursive: true });
  const all = readRepoChatStates();
  const key = repoStateKey(repoPath);
  all[key] = { ...(all[key] || {}), ...patch };
  writeFileSync(repoChatStateFile(), JSON.stringify(all, null, 2));
  invalidateChatView();
}

/**
 * The New chat cutoff (epoch ms), or 0 when none. It is kept on disk, not in memory, so a reload or a
 * host restart does not bring the old chat back into view or into the prompt.
 */
export function readNewChatSince(repoPath?: string): number {
  if (repoPath) {
    const st = readRepoChatState(repoPath);
    if (st && typeof st.since === "number" && Number.isFinite(st.since)) return st.since;
  }
  try {
    const row = JSON.parse(readFileSync(newChatFile(), "utf8")) as { since?: unknown };
    return typeof row.since === "number" && Number.isFinite(row.since) ? row.since : 0;
  } catch {
    return 0;
  }
}

/** Starts a fresh chat at `now`. Turns before this moment are hidden from the view and the prompt. */
export function markNewChat(now = Date.now(), repoPath?: string): void {
  mkdirSync(irisDir(), { recursive: true });
  writeFileSync(newChatFile(), JSON.stringify({ since: now }));
  if (repoPath) saveRepoChatState(repoPath, { activeChatId: null, since: now });
  else invalidateChatView();
}

/**
 * Clears the New chat cutoff, so the full history shows again (an explicit "All sources" pick).
 * The phone's poll also sends the unified id every two seconds, so with no cut set this does nothing: a poll must
 * not drop the cached unified view, or every poll rebuilds it.
 */
export function clearNewChat(): void {
  if (!existsSync(newChatFile())) return;
  rmSync(newChatFile(), { force: true });
  invalidateChatView();
}

function stripPairing(text: string): string {
  return text
    .replace(/pairing code\s*[:*]+\s*\**\d{6}\**\.?/gi, "")
    .replace(/\bcode\s+\**\d{6}\**/gi, "");
}

/**
 * What a turn leaves in the chat record: every text block the turn wrote, in order, so a list written before a tool
 * call is kept. A turn with no text gets a plain marker, never a stop reason, so "end_turn" is not taken for an answer.
 */
export function recordedReply(
  texts: readonly (string | null | undefined)[],
  stopReason = "",
): string {
  const joined = texts
    .map((t) => tidyReply(String(t ?? "")))
    .filter(Boolean)
    .join("\n\n");
  if (joined) return joined;
  // A turn handed to another app has no reply yet. Only its prompt is kept, as before.
  if (stopReason === "submitted") return "";
  return /interrupt|cancel|stop/i.test(stopReason) ? "(stopped before a reply)" : "(no text reply)";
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
    const lines = readFileSync(logFile(), "utf8").trim().split(/\n/).slice(-40);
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

/**
 * The longest reply the models are asked to write, and the most of a reply the record keeps. A reply at or under it
 * is kept whole, so the next turn reads all of it.
 */
export const REPLY_LIMIT_CHARS = 8000;

/**
 * How many recent turns the next model is shown (a turn is a prompt and its reply), and how much of each is kept.
 * The newest reply is kept up to the reply limit, so the next turn reads all of it. An older reply keeps up to 1200
 * characters, enough for a short list, so the list is not cut in the middle.
 */
export const HANDOFF_TURNS = 10;
export const HANDOFF_LATEST_REPLY_CHARS = REPLY_LIMIT_CHARS;
export const HANDOFF_OLDER_REPLY_CHARS = 1200;
export const HANDOFF_OLDER_PROMPT_CHARS = 400;

/**
 * The notes on every prompt Iris sends. The first asks for a reply under the limit, so nothing is cut when it is
 * recorded. The second says the notes are background: a model should act on them, not quote or repeat them.
 */
export function standingNotes(): string {
  return [
    `Iris reply limit: keep each reply under ${REPLY_LIMIT_CHARS.toLocaleString("en-US")} characters in all, counting any text you write between steps. Put the answer first, and do not cut a list short to fit.`,
    "These notes, the repo lock, the activity feed and the earlier chat are background for you. Do not mention them, or other repositories, in your reply unless the user asks.",
  ].join("\n");
}

/** Keep the start and the end of a long text. A reply's question sits at its end, so the end must survive. */
export function clipMiddle(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.3);
  const tail = max - head;
  return `${text.slice(0, head).trimEnd()}\n[…cut…]\n${text.slice(text.length - tail).trimStart()}`;
}

/** The last paragraph of a reply that asks something, so a short answer like "yes" has a target. */
export function openQuestion(reply: string): string {
  const paras = tidyReply(reply)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  for (let i = paras.length - 1; i >= Math.max(0, paras.length - 3); i -= 1) {
    if (/\?/.test(paras[i]!)) return clipMiddle(paras[i]!, 700);
  }
  return "";
}

function mergeRows(rows: Turn[]): Turn[] {
  // The log holds full text and this process holds a shorter copy of the same turn: keep the longer one.
  // Two programs can finish in the same millisecond, so the leg belongs in the key too.
  const byKey = new Map<string, Turn>();
  const order: string[] = [];
  for (const row of rows.filter(kept)) {
    const key = `${row.leg}|${row.role}|${row.ts ?? clean(row.text).slice(0, 80)}`;
    const have = byKey.get(key);
    if (!have) order.push(key);
    if (!have || row.text.length > have.text.length) byKey.set(key, row);
  }
  return order.map((k) => byKey.get(k)!).sort((a, b) => (a.ts ?? 0) - (b.ts ?? 0));
}

/**
 * The recent chat, across every program, so the next model sees what the user is answering.
 * The newest reply is kept nearly whole, with its end intact; older turns are shortened.
 */
/** A stored repo lock line. It is written again on every prompt, so an old copy in history must not repeat it. */
const REPO_LOCK_LINE = /^Iris repository lock:[^\n]*\n*/gm;

/**
 * The chat so far, for a prompt sent to another program. `since` is the New chat cutoff (epoch ms):
 * only turns at or after it are shown, so a New chat starts with no earlier conversation.
 */
export function handoffPreface(chatId?: string, since = 0): string {
  const rows = mergeRows([...readLog(), ...turns]).filter((r) => (r.ts ?? 0) >= since);
  // The prompt being sent now is already logged as the newest user turn. It follows the preface, so drop it here.
  if (rows[rows.length - 1]?.role === "user") rows.pop();
  // HANDOFF_TURNS counts turns. A turn is two rows, a prompt and its reply, so keep twice as many rows.
  const recent = rows.slice(-HANDOFF_TURNS * 2);
  if (!recent.length) return "";
  let latestReply = -1;
  recent.forEach((r, i) => {
    if (r.role === "assistant") latestReply = i;
  });
  const lines = recent.map((t, i) => {
    const who = t.role === "user" ? "User" : `Assistant (${t.leg}${t.model ? `, ${t.model}` : ""})`;
    const limit =
      i === latestReply
        ? HANDOFF_LATEST_REPLY_CHARS
        : t.role === "user"
          ? HANDOFF_OLDER_PROMPT_CHARS
          : HANDOFF_OLDER_REPLY_CHARS;
    const text = tidyReply(t.text).replace(REPO_LOCK_LINE, "").trim();
    return `${who}: ${clipMiddle(text, limit)}`;
  });
  const last = recent[recent.length - 1]!;
  // Point at the chat's files only once they exist, and never after a New chat: the old record would carry
  // the old conversation back in, so the new chat sees only its own turns.
  const memoryHint =
    since === 0 && existsSync(join(irisDir(), chatMemoryFiles(chatId).log))
      ? `${chatMemoryHint(chatId)}\n\n`
      : "";
  const question = last.role === "assistant" ? openQuestion(last.text) : "";
  const awaiting = question
    ? `\n\nThe assistant is waiting for the user's answer to: ${question}`
    : "";
  return (
    "Earlier Iris chat (oldest first, from every program the user has used here). " +
    "The user's new message may be a reply to the latest assistant turn, so read it in that light; " +
    "it does not restate what it answers.\n" +
    `${memoryHint}` +
    `${lines.join("\n\n")}${awaiting}`
  );
}

const lockedPrompts = new Set<string>();

/** The full per-chat record. Best effort: a write failure must not stop the turn. */
function recordChat(chatId: string | undefined, row: ChatMemoryRow): void {
  try {
    appendChatTurn(irisDir(), chatId, row);
  } catch {
    /* the per-chat record is best effort */
  }
}

/** Forget the in-process copy of the chat (the log file is untouched). Used by tests. */
export function forgetChatMemory(): void {
  turns.length = 0;
  lockedPrompts.clear();
}

/**
 * Lock the user's original prompt into chat-log.jsonl immediately on submit, before the turn runs.
 * Guarantees the original prompt never disappears on turn end, error, stop, or failover.
 */
export function rememberUserPrompt(
  leg: string,
  text: string,
  meta?: { model?: string; effort?: string; startedAt?: number; chatId?: string | undefined },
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
  const said = saidRaw.slice(0, 4000);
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
  recordChat(meta?.chatId, { leg, role: "user", text: saidRaw, ts: promptTs, model, effort });
  invalidateChatView();
}

export function rememberTurn(
  leg: string,
  text: string,
  detail = "",
  meta?: {
    model?: string;
    effort?: string;
    startedAt?: number;
    chatId?: string | undefined;
    messageId?: string | null;
  },
): void {
  const saidRaw = tidyReply(text);
  const replyRaw = clean(detail) === "submitted" ? "" : tidyReply(detail);
  const said = saidRaw.slice(0, 4000);
  // A long reply keeps its start and its end, so a question or a closing list at the end survives.
  const reply = clipMiddle(replyRaw, REPLY_LIMIT_CHARS);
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
      const messageId = meta?.messageId ?? undefined;
      appendFileSync(
        logFile(),
        `${JSON.stringify({ leg, role: "assistant", text: clipMiddle(replyRaw, REPLY_LIMIT_CHARS), ts, model, effort, ...(messageId ? { messageId } : {}) })}\n`,
      );
    }
    rotateChatLog();
  } catch {
    /* the in-memory copy still hands off this session */
  }
  if (saidRaw && !alreadyLocked)
    recordChat(meta?.chatId, { leg, role: "user", text: saidRaw, ts: promptTs, model, effort });
  if (replyRaw)
    recordChat(meta?.chatId, {
      leg,
      role: "assistant",
      text: replyRaw,
      ts,
      model,
      effort,
      ...(meta?.messageId ? { messageId: meta.messageId } : {}),
    });
  invalidateChatView();
}

export function withHandoff(text: string, chatId?: string, since = 0): string {
  const prior = handoffPreface(chatId, since);
  const body = prior ? `${prior}\n\n${text}` : text;
  return `${repoLockLine()}\n${standingNotes()}\n\n${body}`;
}
