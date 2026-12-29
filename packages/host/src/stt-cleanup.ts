/**
 * Stage-3 post-transcription self-correction & polish pass (STT-09, OD-4).
 * Strips fillers (`um`/`uh`), removes accidental repeated words, resolves common spoken
 * self-corrections (`"actually no, ..."`, `"wait, make that ..."`, `"scratch that"`),
 * and uses Venice `JUDGE_MODEL` (or local Ollama) for punctuation & sentence flow.
 * Always returns `raw` alongside `text` so the user can Undo in one tap.
 */
import { loadEncryptedLegKeys } from "./os-keychain.js";
import { JUDGE_MODEL } from "./triggers/judge.js";

const VENICE_URL = "https://api.venice.ai/api/v1/chat/completions";

export type CleanupResult = {
  text: string;
  raw: string;
  changed: boolean;
  method: "none" | "offline" | "llm";
};

const FILLER_RE = /(?:^|\s)(?:um+|uh+|erm+|hmm+)(?=[,.\s]|$)/gi;
const DUP_WORD_RE = /\b([a-z0-9']+)\s+\1\b/gi;
const SCRATCH_ALL_RE = /^.*\b(?:scratch that|never mind|forget that)\b[,.!\s]*/i;
const REPLACE_CLAUSE_RE =
  /([^,.!?]+?)\s*(?:,\s*)?\b(?:actually\s+no|no\s+wait|wait\s+no|i\s+mean|sorry\s+i\s+mean|make\s+that|rather)\b[\s,]+([^,.!?]+)/gi;

export const STT_CLEANUP_PROMPT =
  "Clean up and polish this speech-to-text dictation into clear, natural, well-punctuated sentences. " +
  "Remove filler words (um, uh, erm), fix stutters and repeated words, resolve spoken self-corrections " +
  "(keep only the corrected wording, never both), break run-on dictation into readable sentences with proper " +
  "punctuation and capitalization, and fix obvious transcription homophones from context. " +
  "Never invent new content, change the speaker's intent, or answer the prompt. Return ONLY the cleaned text.";

/** Build the default Stage-3 LLM cleanup caller: Venice JUDGE_MODEL first, then local Ollama. */
export function createDefaultCleanupLlm(
  opts: { apiKey?: string; model?: string; fetchImpl?: typeof fetch } = {},
): (prompt: string, transcript: string) => Promise<string> {
  return async (prompt, transcript) => {
    let storedKey = "";
    try {
      storedKey = loadEncryptedLegKeys().VENICE_API_KEY || "";
    } catch {
      /* ignore */
    }
    const apiKey = (opts.apiKey ?? process.env.VENICE_API_KEY ?? storedKey).trim();
    const fetchImpl = opts.fetchImpl ?? fetch;
    if (apiKey) {
      const res = await fetchImpl(VENICE_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        signal: AbortSignal.timeout(4_500),
        body: JSON.stringify({
          model: opts.model ?? JUDGE_MODEL,
          temperature: 0,
          max_tokens: Math.min(2048, Math.max(128, Math.ceil(transcript.length * 0.6))),
          messages: [
            { role: "system", content: prompt },
            { role: "user", content: transcript },
          ],
        }),
      });
      if (!res.ok) throw new Error(`STT cleanup Venice HTTP ${res.status}`);
      const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const out = String(json.choices?.[0]?.message?.content || "").trim();
      if (out) return out;
    }
    if (process.env.VITEST && !opts.fetchImpl) {
      throw new Error("No LLM configured for STT cleanup in test.");
    }
    const base = (process.env.OLLAMA_HOST || "").trim()
      ? /^https?:\/\//i.test(process.env.OLLAMA_HOST!.trim())
        ? process.env.OLLAMA_HOST!.trim().replace("://0.0.0.0", "://127.0.0.1").replace(/\/+$/, "")
        : `http://${process.env.OLLAMA_HOST!.trim().replace("0.0.0.0", "127.0.0.1").replace(/\/+$/, "")}`
      : "http://127.0.0.1:11434";
    const tags = await fetchImpl(`${base}/api/tags`, { signal: AbortSignal.timeout(800) })
      .then(async (r) =>
        r.ok
          ? (((await r.json()) as { models?: Array<{ name?: string; model?: string }> }).models ??
            [])
          : [],
      )
      .catch(() => []);
    const modelName = tags
      .map((m) => (m.name || m.model || "").trim())
      .find((n) => n && !/(?:embed|rerank|bge)/i.test(n));
    if (!modelName) throw new Error("No Venice key or local Ollama model for STT cleanup.");
    const ollamaRes = await fetchImpl(`${base}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(4_500),
      body: JSON.stringify({
        model: modelName,
        stream: false,
        think: false,
        options: { temperature: 0 },
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: transcript },
        ],
      }),
    });
    if (!ollamaRes.ok) throw new Error(`STT cleanup Ollama HTTP ${ollamaRes.status}`);
    const json = (await ollamaRes.json()) as { message?: { content?: string } };
    const out = String(json.message?.content || "").trim();
    if (!out) throw new Error("Empty Ollama STT cleanup reply.");
    return out;
  };
}

/** Fast deterministic offline cleanup (0 ms, works with no LLM or network). */
export function cleanTranscriptOffline(rawInput: string): string {
  const raw = String(rawInput ?? "").trim();
  if (!raw) return "";
  let s = raw;
  if (SCRATCH_ALL_RE.test(s)) {
    const after = s.replace(SCRATCH_ALL_RE, "").trim();
    if (after) s = after;
  }
  s = s.replace(FILLER_RE, " ");
  s = s.replace(REPLACE_CLAUSE_RE, (_m, before: string, replacement: string) => {
    const words = before.trim().split(/\s+/);
    const replWords = replacement.trim().split(/\s+/);
    // Keep leading context before the final replaced phrase (best-effort without an LLM).
    const drop = Math.min(words.length, Math.max(1, replWords.length));
    const kept = words.slice(0, Math.max(0, words.length - drop)).join(" ");
    return kept ? `${kept} ${replacement.trim()}` : replacement.trim();
  });
  s = s.replace(DUP_WORD_RE, "$1");
  s = s.replace(/\bi\b/g, "I");
  s = s
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^[,.\s]+/, "")
    .trim();
  if (s && /^[a-z]/.test(s)) s = s[0]!.toUpperCase() + s.slice(1);
  return s || raw;
}

/**
 * Run Stage-3 cleanup: uses optional `llmFn` first (with timeout fallback to `cleanTranscriptOffline`).
 * Keeps original `raw` untouched for one-tap Undo.
 */
export async function polishTranscript(
  rawInput: string,
  opts: {
    enabled?: boolean;
    llmFn?: ((prompt: string, transcript: string) => Promise<string>) | null;
    timeoutMs?: number;
  } = {},
): Promise<CleanupResult> {
  const raw = String(rawInput ?? "").trim();
  if (!raw || opts.enabled === false) {
    return { text: raw, raw, changed: false, method: "none" };
  }
  if (opts.llmFn) {
    const timeoutMs = Math.max(300, opts.timeoutMs ?? 4500);
    try {
      const llmText = await Promise.race([
        opts.llmFn(STT_CLEANUP_PROMPT, raw),
        new Promise<string>((_, reject) =>
          setTimeout(() => reject(new Error("stt cleanup timeout")), timeoutMs),
        ),
      ]);
      const cleaned = String(llmText || "").trim();
      if (cleaned) {
        return { text: cleaned, raw, changed: cleaned !== raw, method: "llm" };
      }
    } catch {
      /* fall through to deterministic offline cleanup */
    }
  }
  const offline = cleanTranscriptOffline(raw);
  return { text: offline, raw, changed: offline !== raw, method: "offline" };
}
