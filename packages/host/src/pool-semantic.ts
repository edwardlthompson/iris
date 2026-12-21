import { execFile } from "node:child_process";
import { watch } from "node:fs";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { lockedRepo } from "./workspace-lock.js";

const execFileAsync = promisify(execFile);
const CODE_EXT_RE = /\.(?:ts|tsx|mts|js|mjs|cjs|py|rs|go|css|html|json|md)$/i;
const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "where",
  "how",
  "what",
]);

// BM25 constants: term-frequency saturation (K1) and document-length normalisation (B).
const K1 = 1.2;
const B = 0.75;
// A query word in the file path adds one idf unit: a path signal kept apart from the body text.
const PATH_BOOST = 1;

type DocStats = { tf: Map<string, number>; length: number; pathWords: Set<string> };
type RepoIndex = {
  docs: Map<string, string>;
  stats: Map<string, DocStats>;
  avgLength: number;
  dirty: boolean;
  watching: boolean;
};
const indexCache = new Map<string, RepoIndex>();

/** Lowercase words of a text. camelCase and snake_case parts are split out: fetchUserProfile gives fetch, user, profile. */
function wordsOf(text: string): string[] {
  const words: string[] = [];
  for (const run of text.split(/[^A-Za-z0-9]+/)) {
    if (!run) continue;
    const parts = run
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
      .split(" ");
    for (const part of parts) {
      const word = part.toLowerCase();
      if (word.length >= 2) words.push(word);
    }
  }
  return words;
}

function statsOf(rel: string, text: string): DocStats {
  const words = wordsOf(text);
  const tf = new Map<string, number>();
  for (const word of words) tf.set(word, (tf.get(word) ?? 0) + 1);
  return { tf, length: words.length, pathWords: new Set(wordsOf(rel)) };
}

async function getRepoIndex(absRoot: string): Promise<RepoIndex | null> {
  let entry = indexCache.get(absRoot);
  if (entry && !entry.dirty) return entry;

  let files: string[] = [];
  try {
    const { stdout } = await execFileAsync("git", ["ls-files"], {
      cwd: absRoot,
      windowsHide: true,
      timeout: 5_000,
      maxBuffer: 1_000_000,
    });
    files = stdout
      .trim()
      .split(/\r?\n/)
      .filter((f) => CODE_EXT_RE.test(f) && !f.includes("lock"));
  } catch {
    return null;
  }

  const docs = new Map<string, string>();
  for (const rel of files.slice(0, 2000)) {
    try {
      const text = await readFile(join(absRoot, rel), "utf8");
      if (text.length <= 120_000) docs.set(rel, text);
    } catch {
      /* skip unreadable */
    }
  }
  const stats = new Map<string, DocStats>();
  let total = 0;
  for (const [rel, text] of docs) {
    const s = statsOf(rel, text);
    stats.set(rel, s);
    total += s.length;
  }
  const avgLength = docs.size ? Math.max(1, total / docs.size) : 1;

  if (!entry) {
    entry = { docs, stats, avgLength, dirty: false, watching: false };
    indexCache.set(absRoot, entry);
    try {
      watch(absRoot, { recursive: true }, () => {
        const cur = indexCache.get(absRoot);
        if (cur) cur.dirty = true;
      }).unref();
      entry.watching = true;
    } catch {
      /* watch unsupported on some platforms */
    }
  } else {
    Object.assign(entry, { docs, stats, avgLength, dirty: false });
  }
  return entry;
}

/** The first line that names a query word, trimmed for the result list. */
function previewLine(text: string, terms: Set<string>): string {
  for (const line of text.split(/\r?\n/)) {
    if (wordsOf(line).some((w) => terms.has(w))) return line.trim().slice(0, 110);
  }
  return "";
}

/**
 * Local code search over tracked files with fs.watch invalidation. A hybrid lexical ranking, not embeddings:
 * BM25 over camelCase-aware words (idf weights rare words; length normalisation stops long files winning on repeats),
 * plus a path signal when a query word is in the file name.
 */
export async function semanticCodeSearch(
  query: string,
  root = lockedRepo().path,
  limit = 12,
): Promise<string> {
  const terms = [
    ...new Set(wordsOf(String(query || "")).filter((w) => w.length >= 3 && !STOP_WORDS.has(w))),
  ];
  if (!terms.length) return "Rejected: query needs at least one descriptive term.";

  const index = await getRepoIndex(resolve(root));
  if (!index) return "Semantic search unavailable (not a git repo).";

  const n = index.stats.size;
  const idf = new Map<string, number>();
  for (const t of terms) {
    let df = 0;
    for (const s of index.stats.values()) if (s.tf.has(t)) df++;
    idf.set(t, Math.log(1 + (n - df + 0.5) / (df + 0.5)));
  }

  const scored: Array<{ file: string; score: number }> = [];
  for (const [rel, s] of index.stats) {
    let score = 0;
    for (const t of terms) {
      const w = idf.get(t) ?? 0;
      const tf = s.tf.get(t) ?? 0;
      if (tf) {
        score += w * ((tf * (K1 + 1)) / (tf + K1 * (1 - B + B * (s.length / index.avgLength))));
      }
      if (s.pathWords.has(t)) score += w * PATH_BOOST;
    }
    if (score > 0) scored.push({ file: rel, score });
  }
  scored.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  if (!scored.length) return "(no semantic matches found)";

  const termSet = new Set(terms);
  return scored
    .slice(0, limit)
    .map(({ file, score }) => {
      const preview = previewLine(index.docs.get(file) ?? "", termSet);
      return `${file} (score ${score.toFixed(2)})${preview ? ` — ${preview}` : ""}`;
    })
    .join("\n");
}

function cosineSim(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

function trigramVector(text: string): Map<string, number> {
  const norm = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .slice(0, 4000);
  const vec = new Map<string, number>();
  for (let i = 0; i <= norm.length - 3; i++) {
    const g = norm.slice(i, i + 3);
    vec.set(g, (vec.get(g) ?? 0) + 1);
  }
  return vec;
}

function sparseCosine(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (const [k, v] of a) {
    na += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) nb += v * v;
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

/**
 * Hybrid BM25 + neural/vector semantic search (A-014):
 * Uses Ollama embeddings (`IRIS_EMBED_MODEL`, default `nomic-embed-text`) when reachable,
 * otherwise falls back to built-in char-trigram TF cosine vector reranking with zero extra deps.
 */
export async function semanticCodeSearchHybrid(
  query: string,
  root = lockedRepo().path,
  limit = 12,
  opts?: { ollamaUrl?: string; embedModel?: string },
): Promise<string> {
  const lexical = await semanticCodeSearch(query, root, Math.max(limit * 2, 20));
  if (
    !lexical ||
    lexical.startsWith("Rejected:") ||
    lexical.startsWith("Semantic search") ||
    lexical.startsWith("(")
  ) {
    return lexical;
  }
  const base = (opts?.ollamaUrl || process.env.OLLAMA_HOST || "http://127.0.0.1:11434").replace(
    /\/$/,
    "",
  );
  const model = opts?.embedModel || process.env.IRIS_EMBED_MODEL || "nomic-embed-text";
  const lines = lexical.split(/\r?\n/).filter(Boolean);
  const candidates = lines.map((line) => ({
    line,
    file: line.split(" (score ")[0] || "",
    bm25: Number(/\(score ([\d.]+)\)/.exec(line)?.[1] ?? "0"),
  }));
  const index = await getRepoIndex(resolve(root));
  if (!index) return lines.slice(0, limit).join("\n");
  const maxBm25 = Math.max(...candidates.map((c) => c.bm25), 1);
  try {
    const embed = async (input: string): Promise<number[] | null> => {
      const res = await fetch(`${base}/api/embeddings`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model, prompt: input.slice(0, 4000) }),
        signal: AbortSignal.timeout(1500),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { embedding?: number[] };
      return Array.isArray(data.embedding) ? data.embedding : null;
    };
    const qVec = await embed(query);
    if (qVec) {
      const ranked = await Promise.all(
        candidates.slice(0, 16).map(async (c) => {
          const doc = index.docs.get(c.file) ?? "";
          const dVec = await embed(`${c.file}\n${doc.slice(0, 2500)}`);
          const sim = dVec ? Math.max(0, cosineSim(qVec, dVec)) : 0;
          return { ...c, combined: (c.bm25 / maxBm25) * 0.55 + sim * 0.45, sim };
        }),
      );
      ranked.sort((a, b) => b.combined - a.combined);
      return ranked
        .slice(0, limit)
        .map((r) => `${r.line} [vec ${r.sim.toFixed(2)}]`)
        .join("\n");
    }
  } catch {
    /* fall through to built-in trigram vector reranker */
  }
  const qTri = trigramVector(query);
  const ranked = candidates.map((c) => {
    const doc = `${c.file}\n${(index.docs.get(c.file) ?? "").slice(0, 3500)}`;
    const sim = sparseCosine(qTri, trigramVector(doc));
    return { ...c, combined: (c.bm25 / maxBm25) * 0.65 + sim * 0.35, sim };
  });
  ranked.sort((a, b) => b.combined - a.combined);
  return ranked
    .slice(0, limit)
    .map((r) => `${r.line} [tvec ${r.sim.toFixed(2)}]`)
    .join("\n");
}
