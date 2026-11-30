/**
 * The Live view: the agent's own stream, as it happens. Thinking, tool calls, moves, removals and
 * edits appear in order, newest at the bottom. Files that changed are no longer listed underneath.
 */
import { clock, esc } from "./live-feed-blocks.js";
import {
  advanceAgentReveal,
  agentRevealPending,
  agentStreamCount,
  applyAgentEvents,
  applyStreamHistory,
  paintAgentStream,
} from "./agent-stream.js";

const feed = { lastId: 0 };
let lastData = null;
let lastOpts = {};
/** The frame loop that types streamed text out. Zero when no frame is pending. */
let revealFrame = 0;

/** Paints the stream, and keeps the feed at its end when it was already there, so new text never shoves the reader. */
function paintFeed(feedEl) {
  const nearBottom = feedEl.scrollHeight - feedEl.scrollTop - feedEl.clientHeight < 80;
  paintAgentStream(feedEl);
  if (nearBottom) feedEl.scrollTop = feedEl.scrollHeight;
}

/** Types the streamed text out a frame at a time, while the Live view is on screen and text is still to come. */
function runReveal(feedEl) {
  if (revealFrame) return;
  let last = performance.now();
  const frame = (now) => {
    revealFrame = 0;
    advanceAgentReveal(now - last);
    last = now;
    if (!feedEl.isConnected || feedEl.offsetParent === null) return;
    paintFeed(feedEl);
    if (agentRevealPending()) revealFrame = requestAnimationFrame(frame);
  };
  revealFrame = requestAnimationFrame(frame);
}

/** The id the phone asks the host to continue from (the file-change feed the host still keeps). */
export function liveFeedLastId() {
  return feed.lastId;
}

function agoLabel(ms) {
  if (!ms) return "";
  const sec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (sec < 3) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

function headHtml(data, active) {
  const busy = Boolean(data?.busy);
  const statusPill = busy
    ? `<span class="leBadge live"><i></i>LIVE</span>`
    : `<span class="leBadge idle"><i></i>${data?.updatedAt ? `Settled · ${agoLabel(data.updatedAt)}` : "Idle"}</span>`;
  const openBtn = active
    ? `<button type="button" class="leOpen" data-le-open="${esc(active)}">Open ${esc(active.split("/").pop())}</button>`
    : "";
  return `<div class="leHead">${statusPill}<div class="leSpacer"></div>${openBtn}<span class="fx-stamp">${esc(clock(Date.now()))}</span></div>`;
}

function footHtml(data) {
  const busy = Boolean(data?.busy);
  return busy && data?.activity ? `<div class="fx-think"><span class="fx-pulse"></span><span>${esc(data.activity)}</span></div>` : "";
}

/** Draws the Live view into `el`. The stream itself is painted in place, so the view does not flicker. */
export function renderLiveEditPane(el, data, opts = {}) {
  if (!el) return;
  if (data) lastData = data;
  lastOpts = { ...lastOpts, ...opts };
  const d = data || lastData || {};
  const active = d.activeFile || "";
  if (!el.querySelector(".leFeed")) {
    el.innerHTML = `${headHtml(d, active)}<div class="leFeed" role="log" aria-live="off"></div><div class="leFoot">${footHtml(d)}</div>`;
  } else {
    el.querySelector(".leHead").outerHTML = headHtml(d, active);
    el.querySelector(".leFoot").innerHTML = footHtml(d);
  }
  const feedEl = el.querySelector(".leFeed");
  paintFeed(feedEl);
  if (agentRevealPending()) runReveal(feedEl);
  el.onclick = (ev) => {
    const oBtn = ev.target.closest("[data-le-open]");
    if (oBtn) lastOpts.onOpenFull?.(oBtn.getAttribute("data-le-open"));
  };
  return agentStreamCount();
}

/** Live events from the host, as they happen. Repaints the Live view when it is on screen. */
export function pushAgentEvents(events) {
  if (!applyAgentEvents(events)) return;
  const el = document.getElementById("paneLiveView");
  if (el && el.offsetParent !== null) renderLiveEditPane(el, null);
}

/** A device that joins mid-prompt gets the recent prompts from the host, and can scroll back through them. */
export function showStreamHistory(turns) {
  applyStreamHistory(turns);
  const el = document.getElementById("paneLiveView");
  if (el && el.offsetParent !== null) renderLiveEditPane(el, null);
}
