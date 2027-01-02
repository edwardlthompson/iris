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
            `<button type="button" class="opt uxInlineBtn" data-hunks-cp="${esc(cp.id)}">Hunks</button>` +
            `<button type="button" class="opt uxInlineBtn" data-rewind-cp="${esc(cp.id)}">Rewind</button>` +
            `</div>`,
        )
        .join("") +
      `</div>`
    : "";

  return `<h3>Diff review (+${totalAdded} / -${totalRemoved})</h3><div class="setGuide">${rows}</div>${deckBtn}${commitBox}${cpHtml}${closeButtonHtml()}`;
}

export function showDiffReviewSheet(summary = {}, { onRevert, onCommit, onDeck, onRewind, onHunks } = {}) {
  openSheet(diffReviewHtml(summary));
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-rev],[data-commit],[data-deck],[data-rewind-cp],[data-hunks-cp],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.hasAttribute("data-deck")) return onDeck?.();
    if (t.dataset.hunksCp) return onHunks?.(t.dataset.hunksCp);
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

/**
 * The hunks of the tracked files that differ from one checkpoint (STR-05). Each Revert takes two taps: the first arms
 * the row, and only the second sends the revert, so nothing is discarded on a single tap.
 */
export function rewindHunksHtml(result = {}) {
  if (!result.ok) {
    return `<h3>Hunks</h3><p class="hint">${esc(result.error || "No hunks to show.")}</p>${closeButtonHtml()}`;
  }
  const cpId = esc(result.checkpoint?.id || "");
  const hunks = Array.isArray(result.hunks) ? result.hunks : [];
  const rows = hunks.length
    ? hunks
        .map(
          (h) =>
            `<div class="uxSplitRow">` +
            `<span class="uxTrunc"><b>${esc(h.path)}</b> hunk ${Number(h.index) || 0} <small>+${Number(h.added) || 0}/-${Number(h.removed) || 0}</small></span>` +
            `<button type="button" class="opt uxInlineBtn" data-hunk-revert data-cp="${cpId}" data-path="${esc(h.path)}" data-index="${Number(h.index) || 0}" data-fingerprint="${esc(h.fingerprint)}">Revert</button>` +
            `</div>`,
        )
        .join("")
    : `<p class="hint">No tracked file differs from this checkpoint.</p>`;
  const more = Number(result.total) > hunks.length ? `<p class="hint">Showing ${hunks.length} of ${Number(result.total)}.</p>` : "";
  return (
    `<h3>Hunks since ${esc(result.checkpoint?.label || "checkpoint")}</h3>` +
    `<div class="setGuide">${rows}</div>${more}${closeButtonHtml()}`
  );
}

/** Shows the hunk list. A second tap on an armed Revert sends { id, path, index } to onRevert. */
export function showRewindHunksSheet(result = {}, { onRevert } = {}) {
  openSheet(rewindHunksHtml(result));
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-hunk-revert],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) return closeSheet();
    if (t.dataset.armed !== "1") {
      t.dataset.armed = "1";
      t.textContent = "Tap again to revert";
      return;
    }
    return onRevert?.({
      id: t.dataset.cp || "",
      path: t.dataset.path || "",
      index: Number(t.dataset.index) || 0,
      fingerprint: t.dataset.fingerprint || "",
    });
  };
}
