import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type BotThreadEntry = {
  role: "user" | "bot" | "schedule";
  text: string;
  model?: string | undefined;
  why?: string | undefined;
  costUsd?: number | undefined;
  ok?: boolean | undefined;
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

/** Clear a bot's persistent thread. */
export function clearBotThread(botId: string): void {
  try {
    writeFileSync(threadFile(botId), "", "utf8");
  } catch {
    /* ignore */
  }
}
