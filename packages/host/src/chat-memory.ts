import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** The summary file stays under this many characters, however long the chat grows. */
export const CHAT_SUMMARY_CHARS = 2000;
/** One turn is kept in full up to this many characters. A longer turn is cut in the middle, with a marker. */
export const CHAT_TURN_CHARS = 200_000;
/** How many of the latest requests the summary lists. */
const SUMMARY_RECENT = 6;

export interface ChatMemoryRow {
  leg: string;
  role: "user" | "assistant";
  text: string;
  ts: number;
  model?: string | undefined;
  effort?: string | undefined;
  /** The agent's id for the reply's last message. Set only on replies a chat can branch from. */
  messageId?: string | undefined;
}

export interface ChatMemoryState {
  turns: number;
  firstRequest: string;
  recentRequests: string[];
  latestReply: string;
}

const EMPTY_STATE: ChatMemoryState = {
  turns: 0,
  firstRequest: "",
  recentRequests: [],
  latestReply: "",
};

/** A folder name under chats/, made from a chat id. Anything odd becomes "_", so an id cannot leave that folder. */
export function chatFolderName(chatId: string | undefined): string {
  const safe = String(chatId ?? "")
    .replace(/[^A-Za-z0-9_-]/g, "_")
    .slice(0, 80);
  return safe || "default";
}

/**
 * The two files, relative to the Iris home folder. Relative on purpose: the handoff prompt can reach a cloud model,
 * and an absolute path would carry the user's account name with it.
 */
export function chatMemoryFiles(chatId: string | undefined): { log: string; summary: string } {
  const dir = `chats/${chatFolderName(chatId)}`;
  return { log: `${dir}/turns.jsonl`, summary: `${dir}/summary.md` };
}

/** The sentence the handoff prompt carries, so the next model knows where the full record is. */
export function chatMemoryHint(chatId: string | undefined): string {
  const { log, summary } = chatMemoryFiles(chatId);
  return (
    `The full record of this chat is in the Iris home folder: ${log} (every turn, oldest first) ` +
    `and ${summary} (a short summary). Read the summary first; open the log for an earlier turn.`
  );
}

/** Removes pairing codes, API keys and bearer tokens before text is written to disk. */
export function scrubChatText(text: string): string {
  return text
    .replace(/pairing code\s*[:*]+\s*\**\d{6}\**\.?/gi, "")
    .replace(/\bcode\s+\**\d{6}\**/gi, "")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]{12,}/gi, "Bearer [secret removed]")
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{8,}/g, "[secret removed]")
    .replace(/\bgh[pousr]_[A-Za-z0-9]{20,}|\bgithub_pat_[A-Za-z0-9_]{20,}/g, "[secret removed]")
    .replace(/\bAIza[0-9A-Za-z_-]{20,}/g, "[secret removed]")
    .replace(/\bxox[abposr]-[A-Za-z0-9-]{10,}/g, "[secret removed]")
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, "[secret removed]");
}

/**
 * Status copy the host writes for phones and notifications ("Reply ready", "Image ready"), not something anyone said.
 * It is not a chat turn, so it stays out of the log.
 */
const NOTICE_ONLY =
  /^(?:reply ready|reply not captured yet|submitted(?: to claude code \(cloud\))?|stopped:?\s.*|image ready|scheduled run finished)\.?$/i;

export function isNoticeOnly(text: string): boolean {
  return NOTICE_ONLY.test(String(text ?? "").trim());
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;
}

/** The summary as the state now reads. Pure. */
export function nextChatState(state: ChatMemoryState, row: ChatMemoryRow): ChatMemoryState {
  const turns = state.turns + 1;
  const one = oneLine(row.text);
  if (row.role === "user") {
    return {
      turns,
      firstRequest: state.firstRequest || clip(one, 300),
      recentRequests: [...state.recentRequests, clip(one, 160)].slice(-SUMMARY_RECENT),
      latestReply: state.latestReply,
    };
  }
  return { ...state, turns, latestReply: clip(one, 400) };
}

/** The short summary file, under its character cap. Pure. */
export function renderChatSummary(state: ChatMemoryState): string {
  const lines = [
    "# Chat summary",
    "Written automatically from the full log (turns.jsonl) in this folder. Read the log for any earlier turn.",
    "",
    `Turns so far: ${state.turns}`,
    `First request: ${state.firstRequest || "(none yet)"}`,
    "Latest requests:",
    ...(state.recentRequests.length ? state.recentRequests.map((r) => `- ${r}`) : ["- (none yet)"]),
    `Latest reply: ${state.latestReply || "(none yet)"}`,
  ];
  const text = `${lines.join("\n")}\n`;
  if (text.length <= CHAT_SUMMARY_CHARS) return text;
  const cut = text.slice(0, CHAT_SUMMARY_CHARS);
  return `${cut.slice(0, cut.lastIndexOf("\n") + 1)}`;
}

/**
 * The running state of each chat folder. It is rebuilt from the log the first time a folder is used in this
 * process, so the folder keeps only its two files.
 */
const states = new Map<string, ChatMemoryState>();

function stateFor(dir: string): ChatMemoryState {
  const have = states.get(dir);
  if (have) return have;
  let state = EMPTY_STATE;
  try {
    for (const line of readFileSync(join(dir, "turns.jsonl"), "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        state = nextChatState(state, JSON.parse(line) as ChatMemoryRow);
      } catch {
        /* a line that does not parse is skipped */
      }
    }
  } catch {
    /* no log yet */
  }
  states.set(dir, state);
  return state;
}

/**
 * Appends one turn to the chat's full log and rewrites its summary. Notice-only copy is skipped.
 * Secrets and pairing codes are removed before anything is written. Returns false when nothing was written.
 */
export function appendChatTurn(
  home: string,
  chatId: string | undefined,
  row: ChatMemoryRow,
): boolean {
  if (isNoticeOnly(row.text)) return false;
  const scrubbed = scrubChatText(row.text);
  const text =
    scrubbed.length > CHAT_TURN_CHARS ? `${scrubbed.slice(0, CHAT_TURN_CHARS)}\n[…cut…]` : scrubbed;
  if (!text.trim()) return false;
  const dir = join(home, "chats", chatFolderName(chatId));
  mkdirSync(dir, { recursive: true });
  const stored: ChatMemoryRow = { ...row, text };
  // Read the state before the append, so this turn is not counted twice when the state is first built.
  const before = stateFor(dir);
  appendFileSync(join(dir, "turns.jsonl"), `${JSON.stringify(stored)}\n`);
  const next = nextChatState(before, stored);
  states.set(dir, next);
  writeFileSync(join(dir, "summary.md"), renderChatSummary(next));
  return true;
}
