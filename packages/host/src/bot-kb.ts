import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type BotKbChunk = {
  id: string;
  title: string;
  source: string;
  text: string;
  vec: number[];
  at: number;
};

const DIMS = 128;

function kbFile(botId: string): string {
  const dir = join(homedir(), ".iris", "bot-kb");
  mkdirSync(dir, { recursive: true });
  const safe = String(botId || "default").replace(/[^a-zA-Z0-9_-]/g, "_");
  return join(dir, `${safe}.json`);
}

/** Deterministic feature-hashed embedding vector (normalized L2) for local semantic similarity. */
export function embedText(text: string): number[] {
  const vec = new Array<number>(DIMS).fill(0);
  const tokens = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!;
    for (const gram of [tok, i + 1 < tokens.length ? `${tok}_${tokens[i + 1]}` : ""]) {
      if (!gram) continue;
      let h = 2166136261;
      for (let j = 0; j < gram.length; j += 1) {
        h ^= gram.charCodeAt(j);
        h = Math.imul(h, 16777619);
      }
      const idx = Math.abs(h) % DIMS;
      vec[idx] = (vec[idx] ?? 0) + 1;
    }
  }
  const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
  if (norm > 0) {
    for (let i = 0; i < DIMS; i += 1) vec[i] = Number((vec[i]! / norm).toFixed(5));
  }
  return vec;
}

export function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) dot += a[i]! * b[i]!;
  return dot;
}

export function listBotKb(botId: string): Array<Omit<BotKbChunk, "vec">> {
  const file = kbFile(botId);
  if (!existsSync(file)) return [];
  try {
    const rows = JSON.parse(readFileSync(file, "utf8")) as BotKbChunk[];
    if (!Array.isArray(rows)) return [];
    return rows.map((row) => {
      const copy = { ...row } as Partial<BotKbChunk>;
      delete copy.vec;
      return copy as Omit<BotKbChunk, "vec">;
    });
  } catch {
    return [];
  }
}

function readAllChunks(botId: string): BotKbChunk[] {
  const file = kbFile(botId);
  if (!existsSync(file)) return [];
  try {
    const rows = JSON.parse(readFileSync(file, "utf8"));
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export function ingestBotKb(
  botId: string,
  item: { title: string; source?: string; text: string },
): Array<Omit<BotKbChunk, "vec">> {
  const text = String(item.text || "").trim();
  if (!text) return listBotKb(botId);
  const existing = readAllChunks(botId);
  const chunks = text.match(/[\s\S]{1,1200}/g) || [text];
  const now = Date.now();
  for (let i = 0; i < chunks.length; i += 1) {
    const chunkText = chunks[i]!.trim();
    if (!chunkText) continue;
    existing.push({
      id: `${now.toString(36)}-${i}`,
      title: String(item.title || "Note").slice(0, 80),
      source: String(item.source || "manual").slice(0, 120),
      text: chunkText,
      vec: embedText(`${item.title} ${chunkText}`),
      at: now,
    });
  }
  writeFileSync(kbFile(botId), JSON.stringify(existing.slice(-200)), "utf8");
  return listBotKb(botId);
}

export function deleteBotKb(botId: string, id: string): Array<Omit<BotKbChunk, "vec">> {
  const next = readAllChunks(botId).filter((c) => c.id !== id);
  writeFileSync(kbFile(botId), JSON.stringify(next), "utf8");
  return listBotKb(botId);
}

export function queryBotKb(
  botId: string,
  query: string,
  topK = 3,
): Array<{ title: string; source: string; text: string; score: number }> {
  const chunks = readAllChunks(botId);
  if (!chunks.length) return [];
  const qVec = embedText(query);
  return chunks
    .map((c) => ({ title: c.title, source: c.source, text: c.text, score: cosineSim(qVec, c.vec) }))
    .filter((r) => r.score > 0.08)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
}
