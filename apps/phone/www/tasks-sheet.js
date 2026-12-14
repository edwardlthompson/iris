/** Background Task Manager sheet: inspect and kill persistent background shell sessions and active runs. */
import { openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showTasksSheet(received = [], { onKill, onRefresh } = {}) {
  // The host sends a list of sessions. Anything else (an older host's text) draws as "none" instead of throwing.
  const tasks = Array.isArray(received) ? received : [];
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
  // openSheet returns nothing: the buttons are handled on the sheet itself. Close and Back are handled by the sheet
  // (shell.js), which steps back to the menu this was opened from. The rows sit in tasksList, not setGuide: remote-a.css
  // hides every .setGuide inside a sheet, and this sheet opens from Settings.
  openSheet(
    `<h3>Background Tasks</h3>` +
      `<div class="tasksList">${rows}</div>` +
      `<button type="button" class="opt" data-refresh-tasks>Refresh</button>` +
      closeButtonHtml(),
    { key: "tasks" },
  );
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const kill = ev.target.closest("[data-kill-task]");
    if (kill) {
      const id = kill.getAttribute("data-kill-task");
      if (id && onKill) onKill(id);
      return;
    }
    if (ev.target.closest("[data-refresh-tasks]")) onRefresh?.();
  };
}
