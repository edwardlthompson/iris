import { readVeniceKey } from "./venice-key.js";

/**
 * The model a bot falls back to. A direct check on the Venice key answered with it (2026-12-04), and it is already the
 * last candidate in the pool, so the fallback uses a model the account is known to be able to use.
 */
export const VENICE_BOT_FALLBACK_MODEL = "openai-gpt-4o-mini-2024-07-18";

export type VeniceDirectReply =
  { ok: true; text: string; model: string } | { ok: false; error: string };

/**
 * Asks Venice directly, not through the LiteLLM pool, so a pool that is out of tokens does not end the reply. Venice
 * has its own balance. The reply has no tools, so it is text only. The key is never part of an error.
 */
export async function askVeniceDirect(opts: {
  prompt: string;
  model?: string;
  apiKey?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}): Promise<VeniceDirectReply> {
  const apiKey = (opts.apiKey ?? readVeniceKey()).trim();
  if (!apiKey) return { ok: false, error: "no Venice key is set" };
  const model = (opts.model ?? VENICE_BOT_FALLBACK_MODEL).replace(/^venice\//, "");
  const fetchImpl = opts.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 120_000);
  try {
    const res = await fetchImpl("https://api.venice.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({ model, messages: [{ role: "user", content: opts.prompt }] }),
    });
    if (!res.ok) {
      const detail = (await res.text().catch(() => ""))
        .split(apiKey)
        .join("***")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 160);
      return { ok: false, error: `Venice HTTP ${res.status}${detail ? `: ${detail}` : ""}` };
    }
    const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    const text = json.choices?.[0]?.message?.content?.trim() ?? "";
    if (!text) return { ok: false, error: "Venice returned an empty reply" };
    return { ok: true, text, model: `venice/${model}` };
  } catch (err) {
    return {
      ok: false,
      error: (err instanceof Error ? err.message : String(err)).split(apiKey).join("***"),
    };
  } finally {
    clearTimeout(timer);
  }
}
