/** One-tap Diff Review & Checkpoint Time-Travel sheet: inspect files, swipe hunks, rewind checkpoints, or commit. */
import { closeSheet, openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function fmtCpTime(at) {
  if (!at) return "";
  try {
    return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function diffReviewHtml({ files = [], totalAdded = 0, totalRemoved = 0, checkpoints = [] } = {}) {
  const rows = files.length
    ? files
        .map(
          (f) =>
            `<div class="uxSplitRow">` +
            `<span class="uxTrunc"><b>${esc(f.status)}</b> ${esc(f.path)} <small>+${f.added}/-${f.removed}</small></span>` +
            `<button type="button" class="opt uxInlineBtn" data-rev="${esc(f.path)}">Revert</button>` +
            `</div>`,
        )
        .join("")
    : `<p class="hint">Working tree is clean — no uncommitted changes.</p>`;

  const deckBtn = files.length
    ? `<button type="button" class="opt uxPrimaryBtn" data-deck>Swipe changes one by one</button>`
    : "";

  const commitBox = files.length
    ? `<label class="uxFieldLabel" for="diffCommitMsg">Commit changes</label>` +
      `<div class="uxInputRow">` +
      `<input id="diffCommitMsg" placeholder="feat: describe your change" aria-label="Commit message">` +
      `<button type="button" class="opt uxInlineBtn" data-commit>Commit</button>` +
      `</div>`
    : "";

  const cpHtml = checkpoints.length
    ? `<div class="uxSectionHead">Checkpoint time-travel</div>` +
      `<div class="setGuide">` +
      checkpoints
        .map(
          (cp) =>
            `<div class="uxSplitRow">` +
            `<span class="uxTrunc"><code>${esc(cp.id)}</code> ${esc(cp.label || "Pre-turn snapshot")} <small>${esc(fmtCpTime(cp.at))}</small></span>` +
            `<button type="button" class="opt uxInlineBtn" data-rewind-cp="${esc(cp.id)}">Rewind</button>` +
            `</div>`,
        )
        .join("") +
      `</div>`
    : "";

  return `<h3>Diff review (+${totalAdded} / -${totalRemoved})</h3><div class="setGuide">${rows}</div>${deckBtn}${commitBox}${cpHtml}${closeButtonHtml()}`;
}

export function showDiffReviewSheet(summary = {}, { onRevert, onCommit, onDeck, onRewind } = {}) {
  openSheet(diffReviewHtml(summary));
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-rev],[data-commit],[data-deck],[data-rewind-cp],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.hasAttribute("data-deck")) return onDeck?.();
    if (t.dataset.rev) return onRevert?.(t.dataset.rev);
    if (t.dataset.rewindCp) {
      closeSheet();
      return onRewind?.(t.dataset.rewindCp);
    }
    if (t.hasAttribute("data-commit")) {
      const msg = document.getElementById("diffCommitMsg")?.value?.trim() || "";
      if (msg) onCommit?.(msg);
    }
  };
}
