/** "Continue here" Session Handoff (P3): source detection, filter pills, and handoff rows for History. */
import { closeButtonHtml } from "./close-button.js";
import { formatChatUsage, getChatUsage, isHighChatUsage } from "./chat-usage.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const HISTORY_FILTERS = [
  { id: "all", label: "All" },
  { id: "claude", label: "Claude" },
  { id: "cursor", label: "Cursor" },
  { id: "antigravity", label: "Antigravity" },
  { id: "codex", label: "Codex" },
];

/** Infer which program owns a local conversation so users can filter and hand off seamlessly. */
export function threadSource(conv) {
  const id = String(conv?.id || "").toLowerCase();
  const proj = String(conv?.project || "").toLowerCase();
  const title = String(conv?.title || "").toLowerCase();
  if (id === "unified") return "iris";
  if (id.startsWith("claude:") || proj.includes("claude")) return "claude";
  if (id.startsWith("ag:") || proj.includes("antigravity") || title.startsWith("antigravity:")) return "antigravity";
  if (id.startsWith("codex:") || proj.includes("codex") || title.startsWith("codex")) return "codex";
  return "cursor";
}

export function sourceLabel(src) {
  if (src === "claude") return "Claude Code";
  if (src === "antigravity") return "Antigravity";
  if (src === "codex") return "Codex";
  if (src === "iris") return "All sources";
  return "Cursor";
}

export function filterHistoryBySource(conversations = [], filter = "all") {
  if (!filter || filter === "all") return conversations || [];
  return (conversations || []).filter((c) => c?.id === "unified" || threadSource(c) === filter);
}

export function historySheetHtml(
  conversations = [],
  activeId = null,
  { loading = false, error = "", repo = "", filter = "all" } = {},
) {
  const title = repo ? `History · ${repo}` : "History";
  const pills = HISTORY_FILTERS.map(
    (f) =>
      `<button type="button" class="uxFilterPill${f.id === filter ? " on" : ""}" data-hist-filter="${f.id}">${esc(f.label)}</button>`,
  ).join("");

  const filtered = filterHistoryBySource(conversations, filter);
  const rows = filtered
    .map((c) => {
      const cur = c.id === activeId || (!activeId && c.id === "unified") ? " cur" : "";
      const src = threadSource(c);
      const u = getChatUsage(c.id);
      const usageTxt = u.turns ? ` · ${formatChatUsage(u)}${isHighChatUsage(u) ? " ⚠ High" : ""}` : "";
      const handoff = src !== "iris" ? `<span class="tag uxContinueTag">Continue →</span>` : "";
      return (
        `<button type="button" class="opt${cur}" data-id="${esc(c.id)}">` +
        `<span class="lbl">${esc(c.title || c.id)}<span class="sub">${esc(sourceLabel(src))}${c.project ? ` · ${esc(c.project)}` : ""}${esc(usageTxt)}</span></span>` +
        handoff +
        `</button>`
      );
    })
    .join("");

  const body = loading
    ? "<p class='hint'>Loading local sessions…</p>"
    : error
      ? `<p class='hint'>${esc(error)}</p>`
      : rows || "<p class='hint'>No matching sessions for this filter.</p>";

  return `<h3>${esc(title)}</h3><div class="uxFilterBar" role="tablist" aria-label="Filter threads by program">${pills}</div>${body}${closeButtonHtml()}`;
}
