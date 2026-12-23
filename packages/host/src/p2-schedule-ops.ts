import { detectTailscaleMesh } from "./mesh-wol.js";
import { queryRag } from "./rag-store.js";

export interface RetryPolicy {
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  fallbackModels?: string[];
}

/** Execute a scheduled/background model run with exponential backoff on 429/5xx + fallback cascade. */
export async function runWithRetryPolicy<T>(
  primaryModel: string,
  fn: (model: string, signal: AbortSignal) => Promise<T>,
  policy: RetryPolicy = {},
): Promise<T> {
  const models = [primaryModel, ...(policy.fallbackModels || [])];
  const maxRetries = Math.max(0, policy.maxRetries ?? 2);
  const baseMs = Math.max(10, policy.baseDelayMs ?? 150);
  const limitMs = policy.timeoutMs ?? 60_000;
  let lastErr: unknown;
  for (const model of models) {
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      // The limit stops this attempt too: its signal aborts, so a run that outlived its limit cannot
      // keep writing while a retry starts. A plain race stopped only the wait, not the work.
      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          fn(model, controller.signal),
          new Promise<never>((_, rej) => {
            timer = setTimeout(() => {
              const timedOut = new Error(`Timeout after ${limitMs}ms`);
              controller.abort(timedOut);
              rej(timedOut);
            }, limitMs);
          }),
        ]);
      } catch (err) {
        lastErr = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (!/(429|500|502|503|504|rate|timeout)/i.test(msg)) break;
        if (attempt < maxRetries) await new Promise((r) => setTimeout(r, baseMs * 2 ** attempt));
      } finally {
        clearTimeout(timer);
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

/** Decide whether a bot notification is suppressed by quiet hours, honoring high-priority overrides. */
export function shouldSuppressBotNotice(opts: {
  inGlobalQuiet: boolean;
  quietOverride?: "respect" | "bypass_high" | "always_notify";
  priority?: "low" | "normal" | "high";
}): boolean {
  if (!opts.inGlobalQuiet) return false;
  if (opts.quietOverride === "always_notify") return false;
  if (opts.quietOverride === "bypass_high" && opts.priority === "high") return false;
  return true;
}

/** Run up to 4 independent tasks concurrently across different repositories. */
export async function runMultiRepoQueue<T>(
  jobs: Array<{ id: string; repoPath: string; prompt: string }>,
  worker: (job: { id: string; repoPath: string; prompt: string }) => Promise<T>,
  concurrency = 4,
): Promise<Array<{ id: string; ok: boolean; result?: T; error?: string }>> {
  const out: Array<{ id: string; ok: boolean; result?: T; error?: string }> = [];
  let idx = 0;
  const runNext = async () => {
    while (idx < jobs.length) {
      const job = jobs[idx++];
      if (!job) break;
      try {
        out.push({ id: job.id, ok: true, result: await worker(job) });
      } catch (err) {
        out.push({
          id: job.id,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length || 1) }, runNext));
  return out;
}

export type SearchFocus = "web" | "academic" | "finance" | "reddit" | "github" | "local";

/** Rewrite a search query for Perplexity-style Focus Modes or execute local RAG search. */
export function runFocusedSearch(
  query: string,
  focus: SearchFocus,
): { mode: SearchFocus; query: string; localHits?: ReturnType<typeof queryRag> } {
  const q = String(query || "").trim();
  if (focus === "local") return { mode: "local", query: q, localHits: queryRag(q, 6) };
  const filters: Record<Exclude<SearchFocus, "local">, string> = {
    web: q,
    academic: `${q} (site:arxiv.org OR site:scholar.google.com)`,
    finance: `${q} (site:sec.gov OR site:finance.yahoo.com)`,
    reddit: `${q} site:reddit.com`,
    github: `${q} site:github.com`,
  };
  return { mode: focus, query: filters[focus] || q };
}

/** Probe Loopback / Tailscale / TLS connectivity for the Connection Doctor sheet. */
export async function runConnectionDoctor(port = 7842): Promise<{
  loopbackOk: boolean;
  latencyMs: number;
  tailscale: Awaited<ReturnType<typeof detectTailscaleMesh>>;
}> {
  const t0 = Date.now();
  const loopbackOk = await fetch(`http://127.0.0.1:${port}/health`)
    .then((r) => r.ok)
    .catch(() => false);
  const latencyMs = Date.now() - t0;
  const tailscale = await detectTailscaleMesh();
  return { loopbackOk, latencyMs, tailscale };
}
