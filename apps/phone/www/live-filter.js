/**
 * The Live view's filter: which kinds of item each category shows. Pure (no DOM, no storage), so the rules and
 * the panel's markup can be tested in node. The Live view saves the choice per device.
 */
import { esc } from "./live-feed-blocks.js";

export const CATEGORIES = [
  { key: "thinking", label: "Thinking" },
  { key: "actions", label: "Actions" },
  { key: "changes", label: "Code changes" },
  { key: "prompts", label: "Prompts and summaries" },
  { key: "others", label: "Others" },
];

const KEYS = CATEGORIES.map((c) => c.key);

/** The category of one stream item. Every kind belongs to exactly one; a kind not listed is "others". */
export function categoryOf(item) {
  switch (item?.kind) {
    case "thought":
      return item.part === "thinking" ? "thinking" : "prompts";
    case "tool":
    case "result":
      return "actions";
    case "edit":
      return "changes";
    case "prompt":
    case "sent":
    case "end":
      return "prompts";
    default:
      return "others";
  }
}

/** The categories a saved choice shows. Nothing saved, or a value that cannot be read, shows all of them. */
export function readFilter(raw) {
  let saved;
  try {
    saved = JSON.parse(String(raw ?? "null"));
  } catch {
    return [...KEYS];
  }
  if (!Array.isArray(saved)) return [...KEYS];
  return saved.filter((key) => KEYS.includes(key));
}

/** True when at least one category is off. */
export function filterActive(enabled) {
  return enabled.length < KEYS.length;
}

/** The panel's controls: Select all and Select none, then one checkbox per category, checked when it is on. */
export function filterPanelHtml(enabled) {
  const rows = CATEGORIES.map(
    (c) =>
      `<label class="leFilterRow" data-cat="${c.key}">` +
      `<input type="checkbox" data-le-cat="${c.key}"${enabled.includes(c.key) ? " checked" : ""}>` +
      `<span class="leFilterName">${esc(c.label)}</span></label>`,
  ).join("");
  return (
    `<div class="leFilterTop">` +
    `<button type="button" class="leFilterLink" data-le-filter-all>Select all</button>` +
    `<button type="button" class="leFilterLink" data-le-filter-none>Select none</button></div>` +
    rows
  );
}
