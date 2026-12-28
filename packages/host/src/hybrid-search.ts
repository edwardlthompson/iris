/**
 * Hybrid BM25 + Cosine Vector + Reciprocal Rank Fusion (RRF) search engine (INSP-24).
 * Inspired by `tobi/qmd`, `asg017/sqlite-vec`, and `lancedb/lancedb`.
 * Includes optional local Ollama embeddings endpoint with deterministic vector fallback.
 */

export type HybridDoc = {
  id: string;
  text: string;
  vec?: readonly number[] | undefined;
};

export type HybridHit = {
  id: string;
  score: number;
  bm25Rank?: number | undefined;
  vecRank?: number | undefined;
};

const tokenize = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

function cosine(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    dot += a[i]! * b[i]!;
    na += a[i]! * a[i]!;
    nb += b[i]! * b[i]!;
  }
  return na > 0 && nb > 0 ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

/** BM25 lexical scoring over documents. */
export function rankBm25(
  query: string,
  docs: readonly HybridDoc[],
): Array<{ id: string; score: number }> {
  const qTerms = [...new Set(tokenize(query))];
  if (!qTerms.length || !docs.length) return [];
  const docTokens = docs.map((d) => tokenize(d.text));
  const avgLen = docTokens.reduce((s, t) => s + t.length, 0) / docs.length || 1;
  const df = new Map<string, number>();
  for (const toks of docTokens) {
    for (const term of new Set(toks)) df.set(term, (df.get(term) ?? 0) + 1);
  }
  const k1 = 1.5;
  const b = 0.75;
  const scored: Array<{ id: string; score: number }> = [];
  for (let i = 0; i < docs.length; i += 1) {
    const toks = docTokens[i]!;
    const tf = new Map<string, number>();
    for (const tok of toks) tf.set(tok, (tf.get(tok) ?? 0) + 1);
    let score = 0;
    for (const q of qTerms) {
      const f = tf.get(q) ?? 0;
      if (!f) continue;
      const docFreq = df.get(q) ?? 0;
      const idf = Math.log(1 + (docs.length - docFreq + 0.5) / (docFreq + 0.5));
      score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * toks.length) / avgLen)));
    }
    if (score > 0) scored.push({ id: docs[i]!.id, score });
  }
  return scored.sort((a, b) => b.score - a.score);
}

/** Fuses BM25 lexical ranks and optional cosine vector ranks via Reciprocal Rank Fusion (k=60). */
export function hybridRrfSearch(
  query: string,
  docs: readonly HybridDoc[],
  queryVec?: readonly number[],
  opts?: { limit?: number; rrfK?: number },
): HybridHit[] {
  const k = opts?.rrfK ?? 60;
  const bm25 = rankBm25(query, docs);
  const vecRanked =
    queryVec && queryVec.length
      ? docs
          .filter((d) => d.vec && d.vec.length)
          .map((d) => ({ id: d.id, score: cosine(queryVec, d.vec!) }))
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
      : [];
  const fused = new Map<string, HybridHit>();
  bm25.forEach((h, idx) => {
    const cur = fused.get(h.id) ?? { id: h.id, score: 0 };
    cur.bm25Rank = idx + 1;
    cur.score += 1 / (k + idx + 1);
    fused.set(h.id, cur);
  });
  vecRanked.forEach((h, idx) => {
    const cur = fused.get(h.id) ?? { id: h.id, score: 0 };
    cur.vecRank = idx + 1;
    cur.score += 1 / (k + idx + 1);
    fused.set(h.id, cur);
  });
  return [...fused.values()].sort((a, b) => b.score - a.score).slice(0, opts?.limit ?? 10);
}

/** Requests a real local embedding from Ollama (falls back to null when unavailable). */
export async function fetchLocalEmbedding(
  text: string,
  opts?: { baseUrl?: string; model?: string; fetchFn?: typeof fetch },
): Promise<number[] | null> {
  const base = (opts?.baseUrl ?? "http://127.0.0.1:11434").replace(/\/+$/, "");
  const model = opts?.model ?? "nomic-embed-text";
  const fetchFn = opts?.fetchFn ?? globalThis.fetch;
  try {
    const res = await fetchFn(`${base}/api/embeddings`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, prompt: text }),
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { embedding?: unknown };
    return Array.isArray(data.embedding) ? (data.embedding as number[]) : null;
  } catch {
    return null;
  }
}
