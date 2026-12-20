// Prompt history, example prompts and a plain prompt improver for the Images tab. Pure except for the storage calls.

export const PROMPT_HISTORY_MAX = 20;
const HISTORY_KEY = "iris.imagePromptHistory";
const DETAIL_WORDS = ["highly detailed", "sharp focus", "natural lighting"];

export const EXAMPLE_PROMPTS = [
  "a lighthouse on a cliff at dusk, waves breaking below",
  "portrait of an old fisherman, soft window light, film grain",
  "a small robot tending a garden of glowing mushrooms",
  "isometric town square in the rain, warm shop windows",
];

/** The newest prompt first. A repeat (ignoring case) moves to the top instead of appearing twice. */
export function addPromptHistory(list, prompt) {
  const text = String(prompt ?? "").trim();
  if (!text) return list;
  const rest = (list || []).filter((p) => p.toLowerCase() !== text.toLowerCase());
  return [text, ...rest].slice(0, PROMPT_HISTORY_MAX);
}

/** Reads the saved history. Missing, broken or non-list data gives an empty list. */
export function loadPromptHistory(storage) {
  try {
    const raw = storage?.getItem(HISTORY_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((p) => typeof p === "string").slice(0, PROMPT_HISTORY_MAX) : [];
  } catch {
    return [];
  }
}

export function savePromptHistory(storage, list) {
  storage?.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, PROMPT_HISTORY_MAX)));
}

/** Adds a few common detail words the prompt does not already contain. Deterministic, so it is easy to undo by editing. */
export function improvePrompt(prompt) {
  const text = String(prompt ?? "").trim();
  if (!text) return "";
  const lower = text.toLowerCase();
  const extra = DETAIL_WORDS.filter((w) => !lower.includes(w));
  return extra.length ? `${text}, ${extra.join(", ")}` : text;
}
