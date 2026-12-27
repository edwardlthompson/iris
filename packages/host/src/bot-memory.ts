import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonObject, readStateFile } from "./state-file.js";

/** Notes kept on disk for one bot, in characters. The oldest lines go first. */
const STORE_LIMIT = 200_000;
/** Notes a bot reads in its prompt, in characters. */
const PROMPT_LIMIT = 48_000;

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

const DAY_MS = 86_400_000;
const HOT_DAYS = 7;
const WARM_DAYS = 30;
const WARM_LINE_MAX = 280;
const COLD_LINE_MAX = 140;
const FILLER_START =
  /^(?:sure[,!.]?|certainly[,!.]?|of course[,!.]?|happy to help[,!.]?|let me|i(?:'ll| will) now|here(?:'s| is) (?:a|an|the)|hope this helps|please let me know|feel free to)\b/i;
const FACT_SIGNAL =
  /\b(?:decided|decision|pinned|fixed|resolved|prefers?|requires?|always|never|must|stopped|dropped|removed|added|updated|installed|verified|sha256|commit|branch|port|error|failed|passed|usd|gb|mb|ms|tok\/s)\b|[0-9]{2,}|https?:\/\/|`[^`]+`|->|=>|[A-Z]{2,}-[0-9]+/i;

export type MemoryDecayTier = "hot" | "warm" | "cold";

/** Classifies a memory entry timestamp into hot (<7d), warm (7-30d), or cold (>30d). */
export function memoryDecayTier(timestampMs: number | null, now = Date.now()): MemoryDecayTier {
  if (timestampMs === null || !Number.isFinite(timestampMs)) return "warm";
  const ageDays = Math.max(0, (now - timestampMs) / DAY_MS);
  if (ageDays < HOT_DAYS) return "hot";
  if (ageDays <= WARM_DAYS) return "warm";
  return "cold";
}

function parseLineTimestamp(line: string): number | null {
  const m = /^- \[(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}))?\]/.exec(line);
  if (!m?.[1]) return null;
  const iso = m[2] ? `${m[1]}T${m[2]}:00Z` : `${m[1]}T00:00:00Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Extractive fact compression (ai-memory MIT pattern, S93-10 / brief S92-10):
 * drops filler prose and retains fact-bearing sentences (numbers, decisions, paths, IDs).
 */
export function extractKeyFacts(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxChars) return clean;
  const sentences = clean
    .split(/(?<=[.!?])\s+|\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const scored = sentences.map((sentence, idx) => {
    let score = 0;
    if (FILLER_START.test(sentence)) score -= 3;
    const isFact = FACT_SIGNAL.test(sentence) || /\d/.test(sentence);
    if (FACT_SIGNAL.test(sentence)) score += 4;
    if (/\d/.test(sentence)) score += 2;
    if (isFact && sentence.length <= 160) score += 1;
    return { sentence, idx, score, isFact };
  });
  const candidates = scored.some((x) => x.isFact) ? scored.filter((x) => x.isFact) : scored;
  const kept = [...candidates]
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .reduce<typeof scored>((acc, item) => {
      const used = acc.reduce((sum, x) => sum + x.sentence.length + 1, 0);
      if (used + item.sentence.length <= maxChars || acc.length === 0) acc.push(item);
      return acc;
    }, [])
    .sort((a, b) => a.idx - b.idx)
    .map((x) => x.sentence)
    .join(" ");
  if (kept.length <= maxChars) return kept;
  return `${kept.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}

function compressMemoryLine(line: string, targetBodyChars: number): string {
  const prefixMatch = /^(- \[[^\]]+\](?:\s*\([^)]+\))?\s*)/.exec(line);
  const prefix = prefixMatch?.[1] ?? "";
  const body = line.slice(prefix.length);
  if (body.length <= targetBodyChars) return line;
  return `${prefix}${extractKeyFacts(body, targetBodyChars)}`;
}

/**
 * Applies per-tier decay and extractive compression so old notes compress instead of disappearing,
 * recent (hot) notes survive whole, and the final prompt memory never exceeds `maxChars`.
 */
export function compressMemoryByDecay(
  text: string,
  maxChars = PROMPT_LIMIT,
  now = Date.now(),
): string {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return "";
  const entries = lines.map((line) => ({
    line,
    tier: memoryDecayTier(parseLineTimestamp(line), now),
  }));
  const joinAll = () => entries.map((e) => e.line).join("\n");
  if (joinAll().length <= maxChars) return joinAll();

  for (const entry of entries) {
    if (entry.tier === "cold") entry.line = compressMemoryLine(entry.line, COLD_LINE_MAX);
  }
  if (joinAll().length <= maxChars) return joinAll();

  for (const entry of entries) {
    if (entry.tier === "warm") entry.line = compressMemoryLine(entry.line, WARM_LINE_MAX);
  }
  if (joinAll().length <= maxChars) return joinAll();

  for (const entry of entries) {
    if (entry.tier === "cold") entry.line = compressMemoryLine(entry.line, 80);
  }
  const out = joinAll();
  return out.length <= maxChars ? out : newestLines(out, maxChars);
}

/** This bot's own notes, newest last, compressed by age tier so the prompt stays under its cap. */
export function readBotMemory(botId: string, opts?: { maxChars?: number; now?: number }): string {
  const file = botMemoryPath(botId);
  if (!existsSync(file)) return "";
  try {
    return compressMemoryByDecay(
      readFileSync(file, "utf8").trim(),
      opts?.maxChars ?? PROMPT_LIMIT,
      opts?.now ?? Date.now(),
    );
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
    .slice(0, 2_000);
  const rawReply = String(turn.reply || "")
    .replace(/\s+/g, " ")
    .trim();
  const replyClean = rawReply.length <= 6_000 ? rawReply : extractKeyFacts(rawReply, 6_000);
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
  maxChars = 48_000,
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
      .slice(0, 12_000);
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
  // Rule R-02: an unreadable file is kept aside, never treated as empty and written over by the next fact.
  return readStateFile<Record<string, string>>(profileFactsFile(), {}, jsonObject);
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
