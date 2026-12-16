/** Bot/Chat UX helpers: follow-up chips and global thread search. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const FOLLOW_UP_CHIPS = [
  { label: "Simplify", prompt: "Simplify that explanation into concise bullet points." },
  { label: "Deeper", prompt: "Go deeper into the edge cases, trade-offs, and implementation details." },
  { label: "Verify", prompt: "Double-check every claim and verify against the actual files/tests." },
  { label: "Turn into Schedule", prompt: "/schedule daily check based on the above" },
];

export function followUpChipsHtml() {
  return `<div class="followUpRow">${FOLLOW_UP_CHIPS.map(
    (c) => `<button type="button" class="followChip" data-followup="${esc(c.prompt)}">${esc(c.label)}</button>`,
  ).join("")}</div>`;
}

export function showGlobalSearchSheet(threads = [], onSelect) {
  const renderResults = (q) => {
    const needle = String(q || "").trim().toLowerCase();
    const hits = threads
      .filter((t) => {
        if (!needle) return true;
        const hay = `${t.title || ""} ${t.name || ""} ${t.snippet || ""} ${t.searchText || ""} ${(t.messages || []).map((m) => m.text || m.t || "").join(" ")}`.toLowerCase();
        return hay.includes(needle);
      })
      .slice(0, 20);
    return hits.length
      ? hits
          .map(
            (t) =>
              `<button type="button" class="opt" data-pick-thread="${esc(t.id)}">${esc(t.title || t.name || t.id)}${t.snippet ? `<br><span class="hint">${esc(t.snippet)}</span>` : ""}</button>`,
          )
          .join("")
      : `<p class="hint">No matching threads.</p>`;
  };
  openSheet(
    `<h3>Search All Threads</h3>` +
      `<input id="globalSearchIn" class="uxInput" placeholder="Search code chats & bots…" aria-label="Search threads">` +
      `<div id="globalSearchList" class="setGuide" style="margin-top:8px">${renderResults("")}</div>` +
      closeButtonHtml(),
    { key: "search", redraw: () => showGlobalSearchSheet(threads, onSelect) },
  );
  // openSheet returns nothing, so the search box and list are read from the sheet it just drew.
  const body = document.getElementById("sheet");
  const input = body?.querySelector("#globalSearchIn");
  const list = body?.querySelector("#globalSearchList");
  const bindPicks = () =>
    list?.querySelectorAll("[data-pick-thread]").forEach((b) =>
      b.addEventListener("click", () => {
        const id = b.getAttribute("data-pick-thread");
        closeSheet();
        if (id && onSelect) onSelect(id);
      }),
    );
  bindPicks();
  input?.addEventListener("input", () => {
    if (list) list.innerHTML = renderResults(input.value);
    bindPicks();
  });
}
