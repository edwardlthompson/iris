/** One-tap Diff Review sheet: inspect modified files, revert individual files, or commit. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function showDiffReviewSheet({ files = [], totalAdded = 0, totalRemoved = 0 } = {}, { onRevert, onCommit } = {}) {
  const rows = files.length
    ? files
        .map(
          (f) =>
            `<div class="setLine" style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 0">` +
            `<span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap"><b>${esc(f.status)}</b> ${esc(f.path)} <small>+${f.added}/-${f.removed}</small></span>` +
            `<button type="button" class="opt" style="width:auto;padding:4px 10px;margin:0" data-rev="${esc(f.path)}">Revert</button>` +
            `</div>`,
        )
        .join("")
    : `<p class="hint">Working tree is clean — no uncommitted changes.</p>`;
  const commitBox = files.length
    ? `<div style="margin-top:10px;display:flex;gap:6px">` +
      `<input id="diffCommitMsg" placeholder="Commit message (e.g. feat: ...)" style="flex:1;padding:8px;border-radius:8px">` +
      `<button type="button" class="opt" style="width:auto;padding:8px 14px;margin:0" data-commit>Commit</button>` +
      `</div>`
    : "";
  openSheet(
    `<h3>Diff review (+${totalAdded} / -${totalRemoved})</h3><div class="setGuide">${rows}</div>${commitBox}${closeButtonHtml()}`,
  );
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-rev],[data-commit],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.dataset.rev) return onRevert?.(t.dataset.rev);
    if (t.hasAttribute("data-commit")) {
      const msg = document.getElementById("diffCommitMsg")?.value?.trim() || "";
      if (msg) onCommit?.(msg);
    }
  };
}
