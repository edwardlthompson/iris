/**
 * The phone's side of the Multi-Model Arena (A-045). The phone sends arena_run with the prompt. The host answers with
 * arena_result: { ok, prompt, a: { model, text }, b: { model, text } } or { ok: false, error }.
 */

const MAX_PROMPT = 4000;

/** The message that asks two models the prompt, or null when the prompt is empty. */
export function arenaRunMessage(prompt) {
  const text = String(prompt ?? "").trim().slice(0, MAX_PROMPT);
  return text ? { type: "arena_run", prompt: text } : null;
}

/** What the arena sheet shows for an arena_result: the two answers, or the reason it did not run. */
export function arenaResultView(msg) {
  if (!msg || msg.type !== "arena_result") return null;
  if (!msg.ok) return { error: String(msg.error || "The arena did not run.").slice(0, 200) };
  const a = msg.a || {};
  const b = msg.b || {};
  return {
    prompt: String(msg.prompt || "").slice(0, MAX_PROMPT),
    a: { model: String(a.model || "Model A"), text: String(a.text || "") },
    b: { model: String(b.model || "Model B"), text: String(b.text || "") },
  };
}
