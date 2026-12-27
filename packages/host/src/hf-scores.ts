export type HfModelStats = {
  likes?: number | null | undefined;
  downloads?: number | null | undefined;
};

/**
 * Computes a transparent 0-100 Hugging Face community score from downloads and likes (log-scaled).
 * Never substitutes for an AA benchmark score; used only for the HF Score sort chip on the Legs list.
 */
export function computeHfScore(stats: HfModelStats): number | null {
  const likes =
    typeof stats.likes === "number" && Number.isFinite(stats.likes) && stats.likes >= 0
      ? stats.likes
      : null;
  const downloads =
    typeof stats.downloads === "number" && Number.isFinite(stats.downloads) && stats.downloads >= 0
      ? stats.downloads
      : null;
  if (likes === null && downloads === null) return null;
  // 1M downloads ~= 60 pts, 10k likes ~= 40 pts; clamped to [0, 100] with 1 decimal.
  const dlPts = downloads && downloads > 0 ? Math.min(60, Math.log10(downloads + 1) * 10) : 0;
  const likePts = likes && likes > 0 ? Math.min(40, Math.log10(likes + 1) * 10) : 0;
  return Math.round((dlPts + likePts) * 10) / 10;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const cache = new Map<string, { score: number | null; at: number }>();

/**
 * Fetches HF scores for a list of Hugging Face model repo ids (cached 6h, best-effort, never blocks on errors).
 */
export async function fetchHfScores(
  repoIds: readonly string[],
  opts: { fetchFn?: typeof fetch; now?: () => number; timeoutMs?: number } = {},
): Promise<Map<string, number>> {
  const fetchFn = opts.fetchFn ?? fetch;
  const now = (opts.now ?? Date.now)();
  const timeoutMs = opts.timeoutMs ?? 4_000;
  const out = new Map<string, number>();
  const todo: string[] = [];
  for (const raw of repoIds) {
    const id = raw.trim();
    if (!id) continue;
    const key = id.toLowerCase();
    const hit = cache.get(key);
    if (hit && now - hit.at < CACHE_TTL_MS) {
      if (hit.score !== null) out.set(key, hit.score);
    } else if (!todo.includes(id)) {
      todo.push(id);
    }
  }
  const batch = todo.slice(0, 40);
  await Promise.allSettled(
    batch.map(async (id) => {
      const key = id.toLowerCase();
      try {
        const res = await fetchFn(`https://huggingface.co/api/models/${id}`, {
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) {
          cache.set(key, { score: null, at: now });
          return;
        }
        const body = (await res.json()) as { likes?: number; downloads?: number };
        const score = computeHfScore({ likes: body.likes, downloads: body.downloads });
        cache.set(key, { score, at: now });
        if (score !== null) out.set(key, score);
      } catch {
        cache.set(key, { score: null, at: now });
      }
    }),
  );
  return out;
}

export function clearHfScoreCache(): void {
  cache.clear();
}
