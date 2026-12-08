/** Background Task Manager sheet: inspect and kill persistent background shell sessions and active runs. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showTasksSheet(tasks = [], { onKill, onRefresh } = {}) {
  const rows = tasks.length
    ? tasks
        .map(
          (t) =>
            `<div class="uxSplitRow">` +
            `<span class="uxTrunc"><b>${esc(t.id)}</b> · ${esc(t.command || t.label || "")} <small>${t.running ? "running" : `exit ${t.exitCode ?? "?"}`}</small></span>` +
            `<button type="button" class="opt uxInlineBtn" data-kill-task="${esc(t.id)}">Kill</button>` +
            `</div>`,
        )
        .join("")
    : `<p class="hint">No background shell sessions running.</p>`;
  const body = openSheet(
    `<h3>Background Tasks</h3>` +
      `<div class="setGuide">${rows}</div>` +
      `<button type="button" class="opt" data-refresh-tasks>Refresh</button>` +
      closeButtonHtml(),
  );
  body.querySelector("[data-close]")?.addEventListener("click", closeSheet);
  body.querySelector("[data-refresh-tasks]")?.addEventListener("click", () => onRefresh?.());
  body.querySelectorAll("[data-kill-task]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-kill-task");
      if (id && onKill) onKill(id);
    }),
  );
}
