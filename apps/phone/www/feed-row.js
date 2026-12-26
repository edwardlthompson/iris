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
    `<article class="feedRow${muted ? " muted" : ""}" data-feed-id="${id}" data-feed-actor="${actor}" data-feed-kind="${kind}" ` +
    `style="content-visibility:auto;contain-intrinsic-size:72px;padding:10px 12px;border-bottom:1px solid var(--border,#2a3140);max-width:100%;overflow-wrap:anywhere;word-break:break-word;box-sizing:border-box">` +
    `<div class="feedRowHead" style="display:flex;gap:6px;flex-wrap:wrap;align-items:baseline;font-size:12px;opacity:.85">` +
    `<strong>${actor}</strong> <span class="feedTrust">${mark}</span> <span class="feedKind">${kind}</span>` +
    (time ? `<span class="feedTime" style="margin-left:auto">${esc(time)}</span>` : "") +
    `</div>` +
    `<p class="feedSummary" style="margin:4px 0 6px;font-size:13px;line-height:1.35">${summary}</p>` +
    `<div class="feedActions" style="display:flex;gap:6px;flex-wrap:wrap">` +
    `<button type="button" class="smBtn" data-feed-act="open-thread" data-id="${id}">Open</button>` +
    `<button type="button" class="smBtn" data-feed-act="mute-actor" data-actor="${actor}">${muted ? "Unmute" : "Mute"}</button>` +
    `</div>` +
    `</article>`
  );
}
