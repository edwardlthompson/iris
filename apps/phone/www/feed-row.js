/**
 * Single activity feed row renderer (S87-16).
 * Uses `content-visibility: auto` and wraps cleanly with zero horizontal overflow at 360 px.
 */
import { escHtml as esc } from "./bots-tab-form.js";

export function trustMarkFor(actorKind) {
  if (actorKind === "web") return "[web]";
  if (actorKind === "bot") return "[bot]";
  if (actorKind === "owner") return "[owner]";
  return "[system]";
}

export function renderFeedRowHtml(ev, { muted = false } = {}) {
  const id = esc(ev.hash || String(ev.seq ?? ""));
  const actor = esc(ev.actor || "system");
  const mark = trustMarkFor(ev.actorKind);
  const kind = esc(ev.kind || "event");
  const summary = esc(ev.summary || "");
  const time = Number.isFinite(Number(ev.ts)) ? new Date(Number(ev.ts)).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  return (
    `<article class="feedRow${muted ? " muted" : ""}" data-feed-id="${id}" data-feed-actor="${actor}" data-feed-kind="${kind}">` +
    `<div class="feedRowHead">` +
    `<strong>${actor}</strong> <span class="feedTrust">${mark}</span> <span class="feedKind">${kind}</span>` +
    (time ? `<span class="feedTime">${esc(time)}</span>` : "") +
    `</div>` +
    `<p class="feedSummary">${summary}</p>` +
    `<div class="feedActions">` +
    `<button type="button" class="smBtn" data-feed-act="open-thread" data-id="${id}">Open</button>` +
    `<button type="button" class="smBtn" data-feed-act="mute-actor" data-actor="${actor}">${muted ? "Unmute" : "Mute"}</button>` +
    `</div>` +
    `</article>`
  );
}
