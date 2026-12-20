/**
 * The Voices sheet: the local read-aloud engines, best first, each with an install or start button and a progress bar
 * while it works. Opened from Settings → Voices and from the Live view's read-aloud panel.
 */
import { esc } from "./live-feed-blocks.js";
import { openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";

function bar(card) {
  if (card.pct === null) return "";
  const tone = card.error ? "#f87171" : "linear-gradient(90deg,#38bdf8,#818cf8)";
  return (
    `<div class="voiceBar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${card.pct}">` +
    `<div class="voiceBarFill" style="width:${card.pct}%;background:${tone}"></div></div>`
  );
}

function cardHtml(card) {
  const buttons = card.actions
    .map(
      (a) =>
        `<button type="button" class="opt uxInlineBtn" data-voice-action="${esc(a.id)}" data-voice-engine="${esc(card.id)}">${esc(a.label)}</button>`,
    )
    .join(" ");
  const detail = card.detail && (card.showProgress || card.pct !== null)
    ? `<div class="voiceDetail${card.error ? " err" : ""}">${esc(card.detail)}</div>`
    : "";
  return (
    `<div class="voiceCard${card.chosen ? " chosen" : ""}" data-voice-card="${esc(card.id)}">` +
    `<div class="voiceHead"><b>${esc(card.label)}</b> <span class="voiceRank">${esc(card.rankLabel)}</span></div>` +
    `<div class="voiceBlurb">${esc(card.blurb)}</div>` +
    `<div class="voiceStatus">${esc(card.status)}</div>` +
    bar(card) +
    detail +
    (buttons ? `<div class="voiceActions">${buttons}</div>` : "") +
    `</div>`
  );
}

/** The sheet's HTML for the cards. The device voice is always there, so the list says so. */
export function voiceEnginesHtml(cards) {
  const body = cards.length
    ? cards.map(cardHtml).join("")
    : `<p class="hint">Loading the voice engines…</p>`;
  return (
    `<h3>Voices</h3>` +
    `<p class="hint">Local voices run on this PC and never send speech off it. The device voice is always there if one of these is not set up.</p>` +
    `<div class="voiceList">${body}</div>` +
    `<p class="hint">Install downloads what is needed on first use. Progress shows here while it works.</p>` +
    `${closeButtonHtml()}`
  );
}

/** Opens the sheet with the cards, and routes each button to onAction(action, engineId). */
export function showVoiceEnginesSheet(cards, { onAction } = {}) {
  openSheet(voiceEnginesHtml(cards), {
    key: "voices",
    redraw: () => showVoiceEnginesSheet(cards, { onAction }),
  });
  const sheet = document.getElementById("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const b = ev.target.closest("[data-voice-action]");
    if (!b) return;
    onAction?.(b.getAttribute("data-voice-action"), b.getAttribute("data-voice-engine"));
  };
}

/** Redraws the cards in an open Voices sheet, so progress moves without closing it. */
export function repaintVoiceEnginesSheet(cards) {
  const list = document.querySelector("#sheet .voiceList");
  if (!list) return false;
  list.innerHTML = cards.length ? cards.map(cardHtml).join("") : `<p class="hint">Loading the voice engines…</p>`;
  return true;
}
