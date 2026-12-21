/**
 * Searchable, tagged, editable user Prompt Template Library (B-042).
 * Persisted in localStorage under iris.promptLibrary.v1.
 */
const KEY = "iris.promptLibrary.v1";

const DEFAULT_PROMPTS = [
  { id: "p-brief", title: "Executive Summary", tags: ["writing"], text: "Summarize the key points in 5 crisp bullets with concrete numbers and open risks." },
  { id: "p-critique", title: "Red-Team Critique", tags: ["review"], text: "Critique this plan for blind spots, edge cases, and failure modes. Rank top 3 risks." },
  { id: "p-table", title: "Compare Options", tags: ["research"], text: "Compare {{option_a}} vs {{option_b}} in a compact table covering cost, speed, pros, and cons." },
];

export function loadPromptLibrary(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return [...DEFAULT_PROMPTS];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [...DEFAULT_PROMPTS];
  } catch {
    return [...DEFAULT_PROMPTS];
  }
}

export function savePromptLibrary(list, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(list.slice(0, 120)));
  } catch {
    /* ignore quota errors */
  }
  return list;
}

export function upsertPromptTemplate(tpl, storage = globalThis.localStorage) {
  const list = loadPromptLibrary(storage);
  const id = tpl.id || `p-${Date.now().toString(36)}`;
  const clean = {
    id,
    title: String(tpl.title || "Untitled").trim().slice(0, 80),
    tags: Array.isArray(tpl.tags)
      ? tpl.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      : String(tpl.tags || "")
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean),
    text: String(tpl.text || "").trim().slice(0, 4000),
  };
  const idx = list.findIndex((p) => p.id === id);
  if (idx >= 0) list[idx] = clean;
  else list.unshift(clean);
  return savePromptLibrary(list, storage);
}

export function deletePromptTemplate(id, storage = globalThis.localStorage) {
  return savePromptLibrary(
    loadPromptLibrary(storage).filter((p) => p.id !== id),
    storage,
  );
}

export function filterPromptLibrary(list, query = "", tag = "") {
  const q = String(query || "").trim().toLowerCase();
  const tg = String(tag || "").trim().toLowerCase();
  return list.filter((p) => {
    if (tg && !(p.tags || []).includes(tg)) return false;
    if (!q) return true;
    return `${p.title} ${p.text} ${(p.tags || []).join(" ")}`.toLowerCase().includes(q);
  });
}
