import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, extname, join } from "node:path";
import { inspectDocumentTool } from "./pool-doc-inspect.js";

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
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-kb");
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

function tokenizeKb(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);
}

/** Hybrid BM25 + L2 cosine vector reranker so exact keywords and semantic phrases both surface (B-002). */
export function queryBotKb(
  botId: string,
  query: string,
  topK = 3,
): Array<{ title: string; source: string; text: string; score: number }> {
  const chunks = readAllChunks(botId);
  if (!chunks.length) return [];
  const qVec = embedText(query);
  const qTokens = tokenizeKb(query);
  const docs = chunks.map((c) => tokenizeKb(`${c.title} ${c.text}`));
  const avgLen = docs.reduce((s, d) => s + d.length, 0) / Math.max(1, docs.length);
  const df = new Map<string, number>();
  for (const d of docs) {
    for (const tok of new Set(d)) df.set(tok, (df.get(tok) ?? 0) + 1);
  }
  const N = chunks.length;
  const k1 = 1.2;
  const b = 0.75;
  return chunks
    .map((c, idx) => {
      const vecScore = cosineSim(qVec, c.vec);
      const d = docs[idx]!;
      let bm25 = 0;
      if (qTokens.length > 0 && d.length > 0) {
        const tf = new Map<string, number>();
        for (const tok of d) tf.set(tok, (tf.get(tok) ?? 0) + 1);
        for (const qt of qTokens) {
          const f = tf.get(qt) ?? 0;
          if (!f) continue;
          const n = df.get(qt) ?? 0;
          const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
          bm25 += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.length) / avgLen)));
        }
      }
      const normBm25 = bm25 / (bm25 + 2.0);
      const score = Number((0.45 * vecScore + 0.55 * normBm25).toFixed(5));
      return { title: c.title, source: c.source, text: c.text, score };
    })
    .filter((r) => r.score > 0.06)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, topK);
}

/** Extract and index PDF, DOCX, XLSX, PPTX, HTML, Markdown, JSON, or text files into a bot KB (B-002). */
export async function ingestBotKbFile(
  botId: string,
  filePath: string,
  title?: string,
): Promise<{ ok: boolean; items?: Array<Omit<BotKbChunk, "vec">>; error?: string }> {
  if (!existsSync(filePath)) return { ok: false, error: `File not found: ${filePath}` };
  const ext = extname(filePath).toLowerCase();
  let extracted = "";
  if ([".pdf", ".docx", ".xlsx", ".pptx"].includes(ext)) {
    extracted = await inspectDocumentTool(basename(filePath), undefined, dirname(filePath));
  } else {
    const raw = readFileSync(filePath, "utf8");
    extracted =
      ext === ".html" || ext === ".htm"
        ? raw
            .replace(/<script[\s\S]*?<\/script>/gi, " ")
            .replace(/<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
        : raw;
  }
  if (!extracted.trim()) return { ok: false, error: "No readable text extracted from file." };
  const items = ingestBotKb(botId, {
    title: title || basename(filePath),
    source: filePath,
    text: extracted.slice(0, 60_000),
  });
  return { ok: true, items };
}

/** Optional dense neural embedding via local Ollama (`nomic-embed-text`) with graceful null fallback (B-002). */
export async function embedTextOllama(
  text: string,
  opts?: { endpoint?: string; model?: string; fetchFn?: typeof fetch },
): Promise<number[] | null> {
  const endpoint = (opts?.endpoint ?? process.env.OLLAMA_URL ?? "http://127.0.0.1:11434").replace(
    /\/+$/,
    "",
  );
  const model = opts?.model ?? process.env.IRIS_EMBED_MODEL ?? "nomic-embed-text";
  const fn = opts?.fetchFn ?? fetch;
  try {
    const res = await fn(`${endpoint}/api/embeddings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, prompt: String(text || "").slice(0, 4000) }),
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { embedding?: number[] };
    if (!Array.isArray(data.embedding) || !data.embedding.length) return null;
    return data.embedding;
  } catch {
    return null;
  }
}

/** Hybrid KB retrieval that upgrades to Ollama dense neural cosine reranking when available (B-002). */
export async function queryBotKbHybridAsync(
  botId: string,
  query: string,
  topK = 3,
  opts?: { endpoint?: string; model?: string; fetchFn?: typeof fetch },
): Promise<{
  mode: "ollama-hybrid" | "hash-bm25";
  hits: Array<{ title: string; source: string; text: string; score: number }>;
}> {
  const qEmb = await embedTextOllama(query, opts);
  const base = queryBotKb(botId, query, Math.max(topK * 3, 8));
  if (!qEmb || !base.length) return { mode: "hash-bm25", hits: base.slice(0, topK) };
  const scored = await Promise.all(
    base.map(async (hit) => {
      const dEmb = await embedTextOllama(`${hit.title} ${hit.text}`, opts);
      const dense = dEmb ? cosineSim(qEmb, dEmb) : 0;
      return { ...hit, score: Number((0.55 * dense + 0.45 * hit.score).toFixed(5)) };
    }),
  );
  return {
    mode: "ollama-hybrid",
    hits: scored.sort((a, b) => b.score - a.score).slice(0, topK),
  };
}
