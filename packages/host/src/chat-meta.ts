import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonObject, readStateFile } from "./state-file.js";

export type ChatMeta = {
  chatId: string;
  pinned?: boolean;
  archived?: boolean;
  folder?: string;
  tags?: string[];
  updatedAt: number;
};

function metaPath(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "chat-meta.json");
}

function readAll(): Record<string, ChatMeta> {
  // Rule R-02: setChatMeta writes this map back, so an unreadable map is kept aside, never read as empty.
  return readStateFile(metaPath(), {} as Record<string, ChatMeta>, (text) =>
    jsonObject<Record<string, ChatMeta>>(text),
  );
}

export function listChatMetas(): ChatMeta[] {
  return Object.values(readAll()).sort(
    (a, b) => Number(b.pinned ?? false) - Number(a.pinned ?? false) || b.updatedAt - a.updatedAt,
  );
}

export function setChatMeta(
  chatId: string,
  patch: Partial<Omit<ChatMeta, "chatId" | "updatedAt">>,
): ChatMeta {
  const all = readAll();
  const cur = all[chatId] ?? { chatId, updatedAt: Date.now() };
  const next: ChatMeta = {
    ...cur,
    ...(typeof patch.pinned === "boolean" ? { pinned: patch.pinned } : {}),
    ...(typeof patch.archived === "boolean" ? { archived: patch.archived } : {}),
    ...(typeof patch.folder === "string" ? { folder: patch.folder.slice(0, 60) } : {}),
    ...(Array.isArray(patch.tags)
      ? {
          tags: patch.tags
            .map((t) => String(t).trim().slice(0, 32))
            .filter(Boolean)
            .slice(0, 12),
        }
      : {}),
    updatedAt: Date.now(),
  };
  all[chatId] = next;
  writeFileSync(metaPath(), JSON.stringify(all, null, 2), "utf8");
  return next;
}

/** Full-text body search across persisted pool-sessions.json transcripts (A-070). */
export function searchChatBodies(
  query: string,
  limit = 20,
): Array<{ chatId: string; role: string; snippet: string }> {
  const q = String(query || "")
    .trim()
    .toLowerCase();
  if (!q) return [];
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  const file = join(dir, "pool-sessions.json");
  if (!existsSync(file)) return [];
  const hits: Array<{ chatId: string; role: string; snippet: string }> = [];
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<
      string,
      Array<{ role?: string; content?: string }>
    >;
    for (const [chatId, msgs] of Object.entries(raw || {})) {
      if (!Array.isArray(msgs)) continue;
      for (const m of msgs) {
        const text = typeof m?.content === "string" ? m.content : "";
        const idx = text.toLowerCase().indexOf(q);
        if (idx >= 0) {
          hits.push({
            chatId,
            role: String(m.role || "user"),
            snippet: text.slice(Math.max(0, idx - 40), idx + q.length + 80).replace(/\s+/g, " "),
          });
          if (hits.length >= limit) return hits;
        }
      }
    }
  } catch {
    /* ignore unreadable session store */
  }
  return hits;
}
