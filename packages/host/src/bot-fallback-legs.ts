import { CLI_IDLE_TIMEOUT_MS, runCliLegTurn } from "./cli-leg-run.js";
import type { CliLegId } from "./cli-leg-specs.js";
import { isProviderHeld, noteProviderExhausted } from "./bot-provider-holds.js";
import { ensureLlamacppReady } from "./llamacpp-ensure.js";
import { isEmbeddingOnlyModelName, ollamaBaseUrl } from "./local-model-ref.js";
import { resolveDynamicLocalBudget } from "./local-hardware-budget.js";
import { quotaNoticeIn } from "./quota-hold.js";

/**
 * The fallbacks a bot reply takes when the pool cannot answer: the subscriptions' command-line legs first, then the
 * local Ollama model, which needs nothing from the internet. Both answer text only: no tools, and nothing that needs
 * approval is allowed, so a fallback can only reply.
 */

export const OLLAMA_URL = ollamaBaseUrl();
/** The order the subscription legs are tried in when a caller does not name them. Codex is first: it is the coding one. */
const CLI_LEG_ORDER: CliLegId[] = ["codex", "cursor", "grok", "antigravity", "muse"];
const OLLAMA_TIMEOUT_MS = 120_000;

export type FallbackReply =
  { ok: true; text: string; model: string } | { ok: false; error: string };

/**
 * Asks each subscription leg that is ready, in order, for a text reply. A leg whose quota is spent is held until the
 * reset time it gave, and the next one is tried. `cwd` is the bot's own folder.
 */
export async function askCliLegs(opts: {
  prompt: string;
  cwd: string;
  timeoutMs?: number;
  /** The legs to ask, in order. Defaults to all subscription legs. */
  legs?: CliLegId[];
}): Promise<FallbackReply> {
  // Loaded when first needed: the readiness check looks at the computer's installed tools.
  const { cliLegReadiness } = await import("./cli-leg-shared.js");
  const { resolveCliSpec } = await import("./cli-leg-registry.js");
  const notes: string[] = [];
  for (const leg of opts.legs ?? CLI_LEG_ORDER) {
    const hold = `cli:${leg}`;
    if (isProviderHeld(hold)) {
      notes.push(`${leg} is out of quota`);
      continue;
    }
    const spec = await resolveCliSpec(leg, cliLegReadiness).catch(() => null);
    if (!spec) {
      notes.push(`${leg} is not ready`);
      continue;
    }
    try {
      const idle = Math.min(CLI_IDLE_TIMEOUT_MS, opts.timeoutMs ?? CLI_IDLE_TIMEOUT_MS);
      const handle = runCliLegTurn({
        spec,
        level: "ask",
        prompt: opts.prompt,
        cwd: opts.cwd,
        idleTimeoutMs: idle,
        askPhone: async () => false,
      });
      const result = await handle.result;
      const text = result.text.trim();
      const now = Date.now();
      const notice = quotaNoticeIn(text, now);
      if (notice) {
        noteProviderExhausted(hold, now, notice.retryAt);
        notes.push(`${leg} is out of quota`);
        continue;
      }
      if (!text) {
        notes.push(`${leg} gave no reply (${result.stopReason})`);
        continue;
      }
      return { ok: true, text, model: `cli/${leg}` };
    } catch (err) {
      notes.push(`${leg}: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200));
    }
  }
  return { ok: false, error: notes.length ? notes.join("; ") : "no subscription leg is set up" };
}

/** First non-embedding model Ollama has installed, or null when Ollama is not running or has none. */
async function firstOllamaModel(base: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const res = await fetchImpl(`${base}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    return (
      (data.models ?? [])
        .map((m) => (m.name || m.model || "").trim())
        .find((name) => Boolean(name) && !isEmbeddingOnlyModelName(name)) ?? null
    );
  } catch {
    return null;
  }
}

/** Asks a local Ollama chat model via native `/api/chat` with dynamic `num_ctx`/`think`/`keep_alive`. */
export async function askOllamaDirect(opts: {
  prompt: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}): Promise<FallbackReply> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const base = ollamaBaseUrl();
  const model = await firstOllamaModel(base, fetchImpl);
  if (!model) return { ok: false, error: "Ollama is not running or has no model installed" };
  const { budget } = await resolveDynamicLocalBudget(base, model, { fetchImpl }).catch(() => ({
    budget: {
      numCtx: 8_192,
      keepAlive: "5m",
      numPredict: 2_048,
      thinkSupported: false,
      thinkForAct: false,
    },
  }));
  const ctrl = new AbortController();
  const timer = setTimeout(
    () => ctrl.abort(),
    Math.min(opts.timeoutMs ?? OLLAMA_TIMEOUT_MS, OLLAMA_TIMEOUT_MS),
  );
  try {
    const body: Record<string, unknown> = {
      model,
      stream: false,
      keep_alive: budget.keepAlive,
      options: {
        num_ctx: budget.numCtx,
        num_predict: budget.numPredict,
        temperature: 0.2,
      },
      messages: [
        { role: "system", content: "You are Iris. Answer concisely and accurately." },
        { role: "user", content: opts.prompt },
      ],
    };
    if (budget.thinkSupported) body.think = false;
    const res = await fetchImpl(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify(body),
    });
    if (!res.ok) return { ok: false, error: `Ollama HTTP ${res.status}` };
    const json = (await res.json()) as {
      message?: { content?: string; thinking?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = (
      json.message?.content ??
      json.choices?.[0]?.message?.content ??
      json.message?.thinking ??
      ""
    ).trim();
    if (!text) return { ok: false, error: "Ollama returned an empty reply" };
    return { ok: true, text, model: `ollama:${model}` };
  } catch (err) {
    return { ok: false, error: (err instanceof Error ? err.message : String(err)).slice(0, 200) };
  } finally {
    clearTimeout(timer);
  }
}

/** Asks the local supervised llama.cpp server (`Muse Glimmer 1.5`) via OpenAI-compatible `/v1/chat/completions`. */
export async function askLlamacppDirect(opts: {
  prompt: string;
  timeoutMs?: number;
  maxTokens?: number;
  fetchImpl?: typeof fetch;
}): Promise<FallbackReply> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const ready = await ensureLlamacppReady({ fetchFn: fetchImpl });
  if (!ready.ok) return { ok: false, error: ready.reason };
  const ctrl = new AbortController();
  const timer = setTimeout(
    () => ctrl.abort(),
    Math.min(opts.timeoutMs ?? OLLAMA_TIMEOUT_MS, OLLAMA_TIMEOUT_MS),
  );
  try {
    const res = await fetchImpl(`${ready.baseUrl}/v1/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: ready.modelId,
        stream: false,
        max_tokens: opts.maxTokens ?? 1500,
        temperature: 0.2,
        messages: [
          { role: "system", content: "You are Iris. Answer concisely and accurately." },
          { role: "user", content: opts.prompt },
        ],
      }),
    });
    if (!res.ok) return { ok: false, error: `llama.cpp HTTP ${res.status}` };
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
    };
    const msg = json.choices?.[0]?.message;
    const text = (msg?.content?.trim() || msg?.reasoning_content?.trim() || "").trim();
    if (!text) return { ok: false, error: "llama.cpp returned an empty reply" };
    return { ok: true, text, model: `llamacpp:${ready.modelId}` };
  } catch (err) {
    return { ok: false, error: (err instanceof Error ? err.message : String(err)).slice(0, 200) };
  } finally {
    clearTimeout(timer);
  }
}
