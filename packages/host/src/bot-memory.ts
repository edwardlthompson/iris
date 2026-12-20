import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Notes kept on disk for one bot, in characters. The oldest lines go first. */
const STORE_LIMIT = 48_000;
/** Notes a bot reads in its prompt, in characters. */
const PROMPT_LIMIT = 12_000;

function botMemoryDir(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-memory");
}

/**
 * The file that holds one chat bot's notes. The id keeps only letters, digits, `_` and `-`,
 * so a strange id cannot leave the bot-memory folder.
 */
export function botMemoryPath(botId: string): string {
  return join(botMemoryDir(), `${botId.replace(/[^A-Za-z0-9_-]/g, "_")}.md`);
}

/** Persistent per-bot local files workspace (`IRIS_HOME/bot-files/<botId>`) for saving/editing reference files. */
export function botFilesDir(botId: string): string {
  const dir = join(
    process.env.IRIS_HOME || join(homedir(), ".iris"),
    "bot-files",
    botId.replace(/[^A-Za-z0-9_-]/g, "_"),
  );
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** The newest `max` characters of the text, cut at a line break so no note is cut in half. */
function newestLines(text: string, max: number): string {
  if (text.length <= max) return text;
  const tail = text.slice(text.length - max);
  const firstBreak = tail.indexOf("\n");
  return firstBreak === -1 ? tail : tail.slice(firstBreak + 1);
}

/** This bot's own notes, newest last, as far as the prompt reads them. Empty when it has none. */
export function readBotMemory(botId: string): string {
  const file = botMemoryPath(botId);
  if (!existsSync(file)) return "";
  try {
    return newestLines(readFileSync(file, "utf8").trim(), PROMPT_LIMIT);
  } catch {
    return "";
  }
}

/** Saves a note that only this bot reads. Repo memory is not touched. */
export function appendBotMemory(botId: string, note: string): string {
  const clean = String(note || "").trim();
  if (!clean) return "Rejected: memory note cannot be empty.";
  const file = botMemoryPath(botId);
  mkdirSync(botMemoryDir(), { recursive: true });
  const existing = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  const date = new Date().toISOString().slice(0, 10);
  const line = `- [${date}] ${clean.replace(/\r?\n+/g, " ").slice(0, 500)}`;
  const next = existing ? `${existing}\n${line}` : line;
  writeFileSync(file, `${newestLines(next, STORE_LIMIT)}\n`, "utf8");
  return `Saved to this bot's memory: ${clean.slice(0, 140)}`;
}

/**
 * Automatically records each completed bot turn (prompt + key reply/decisions) into the bot's
 * persistent memory file (`~/.iris/bot-memory/<botId>.md`) so it never loses context across restarts or leg switches.
 */
export function recordBotTurnMemory(
  botId: string,
  turn: { prompt: string; reply: string; model?: string; at?: number },
): void {
  const promptClean = String(turn.prompt || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 320);
  const replyClean = String(turn.reply || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 700);
  if (!promptClean && !replyClean) return;
  const stamp = new Date(turn.at ?? Date.now()).toISOString().slice(0, 16).replace("T", " ");
  const modelTag = turn.model ? ` (${turn.model})` : "";
  const entry = `- [${stamp}]${modelTag} Prompt: "${promptClean}" -> Outcome: ${replyClean}`;
  const file = botMemoryPath(botId);
  mkdirSync(botMemoryDir(), { recursive: true });
  const existing = existsSync(file) ? readFileSync(file, "utf8").trim() : "";
  const next = existing ? `${existing}\n${entry}` : entry;
  writeFileSync(file, `${newestLines(next, STORE_LIMIT)}\n`, "utf8");
}

/** Formats recent bot thread history from disk (`bot-threads/<botId>.jsonl`) for injection into any leg's prompt. */
export function formatBotConversationHistory(
  entries: ReadonlyArray<{ role?: string; text?: string; at?: number }>,
  currentPrompt: string,
  maxChars = 16_000,
): string {
  const list = [...entries];
  const last = list[list.length - 1];
  if (
    last &&
    last.role === "user" &&
    String(last.text || "").trim() === String(currentPrompt || "").trim()
  ) {
    list.pop();
  }
  const relevant = list
    .filter((e) => typeof e.text === "string" && e.text.trim().length > 0)
    .slice(-24);
  if (relevant.length === 0) return "";
  const lines = relevant.map((e) => {
    const who =
      e.role === "user"
        ? "User"
        : e.role === "schedule"
          ? "Bot (Scheduled)"
          : e.role === "assistant"
            ? "Assistant"
            : String(e.role || "Event");
    const body = String(e.text || "")
      .trim()
      .slice(0, 2400);
    return `[${who}]\n${body}`;
  });
  const joined = lines.join("\n\n");
  if (joined.length <= maxChars) return joined;
  return newestLines(joined, maxChars);
}

/** The part of a chat bot's system prompt about its notes: what it has saved, and when to save more. */
export function botMemoryPrompt(botId: string): string {
  const notes = readBotMemory(botId);
  const facts = readProfileFacts();
  const factLines = Object.entries(facts)
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");
  const how =
    "Keep a note with save_memory when the user asks you to remember something or states a lasting preference. Only this bot reads its notes.";
  return (
    (factLines ? `\n\nShared user profile:\n${factLines}` : "") +
    (notes ? `\n\nYour notes from earlier conversations:\n${notes}\n\n${how}` : `\n\n${how}`)
  );
}

/** Phase 2: view, edit, and forget per-bot memory lines. */
export function listBotMemoryLines(botId: string): string[] {
  const file = botMemoryPath(botId);
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export function updateBotMemoryLine(botId: string, index: number, text: string): boolean {
  const lines = listBotMemoryLines(botId);
  if (index < 0 || index >= lines.length || !text.trim()) return false;
  lines[index] = text
    .trim()
    .replace(/\r?\n+/g, " ")
    .slice(0, 500);
  mkdirSync(botMemoryDir(), { recursive: true });
  writeFileSync(botMemoryPath(botId), `${lines.join("\n")}\n`, "utf8");
  return true;
}

export function deleteBotMemoryLine(botId: string, index: number): boolean {
  const lines = listBotMemoryLines(botId);
  if (index < 0 || index >= lines.length) return false;
  lines.splice(index, 1);
  mkdirSync(botMemoryDir(), { recursive: true });
  writeFileSync(botMemoryPath(botId), lines.length ? `${lines.join("\n")}\n` : "", "utf8");
  return true;
}

function profileFactsFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "profile-facts.json");
}

export function readProfileFacts(): Record<string, string> {
  const file = profileFactsFile();
  if (!existsSync(file)) return {};
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return raw && typeof raw === "object" && !Array.isArray(raw)
      ? (raw as Record<string, string>)
      : {};
  } catch {
    return {};
  }
}

export function setProfileFact(key: string, value: string): Record<string, string> {
  const cleanKey = key.trim().slice(0, 80);
  if (!cleanKey) throw new Error("Fact key required.");
  const facts = readProfileFacts();
  facts[cleanKey] = value.trim().slice(0, 400);
  writeFileSync(profileFactsFile(), JSON.stringify(facts, null, 2), "utf8");
  return facts;
}

export function deleteProfileFact(key: string): boolean {
  const facts = readProfileFacts();
  if (!(key in facts)) return false;
  delete facts[key];
  writeFileSync(profileFactsFile(), JSON.stringify(facts, null, 2), "utf8");
  return true;
}
