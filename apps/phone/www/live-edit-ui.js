/** Dual-pane Live Feed: a scrolling terminal of agent steps and edit blocks, newest at the bottom. */
import { buildBanner, buildEventBlock, buildStreamLine, clock, esc } from "./live-feed-blocks.js";

const KEEP = 400;
const feed = { events: [], lastId: 0, sig: "" };

/** The id the phone asks the host to continue from. */
export function liveFeedLastId() {
  return feed.lastId;
}

function absorb(data) {
  if (Number(data?.feedHead) < feed.lastId) {
    // The host restarted and its ids began again. Start the feed over.
    feed.events = [];
    feed.lastId = 0;
    feed.sig = "";
  }
  for (const ev of data?.events || []) {
    if (ev.id > feed.lastId) {
      feed.events.push(ev);
      feed.lastId = ev.id;
    }
  }
  if (feed.events.length > KEEP) feed.events.splice(0, feed.events.length - KEEP);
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

function opsHtml(ops) {
  return ops
    .map((op) => {
      const head = String(op.summary || "").split("\n")[0];
      const who = op.program ? `${op.program} · ` : "";
      return buildStreamLine(`${who}${head}`, op.time || "", "op");
    })
    .join("");
}

export function renderLiveEditPane(el, data, { onOpenFull } = {}) {
  if (!el) return;
  absorb(data);
  const busy = Boolean(data?.busy);
  const ops = data?.ops || [];
  const active = data?.activeFile || "";
  const sig = JSON.stringify([busy, data?.activity || "", active, feed.lastId, ops.length, ops.at(-1)?.summary || ""]);
  if (sig === feed.sig && el.querySelector(".leFeed")) return;
  feed.sig = sig;

  const statusPill = busy
    ? `<span class="leBadge live"><i></i>LIVE FEED</span>`
    : `<span class="leBadge idle"><i></i>${data?.updatedAt ? `Settled · ${agoLabel(data.updatedAt)}` : "Idle"}</span>`;
  const openBtn = active
    ? `<button type="button" class="leOpen" data-le-open="${esc(active)}">Open ${esc(active.split("/").pop())}</button>`
    : "";

  const thinkingHtml =
    busy && data?.activity
      ? `<div class="fx-think"><span class="fx-pulse"></span><span>${esc(data.activity)}</span></div>`
      : "";
  const cursor = busy ? `<div class="fx-caret">▌</div>` : "";
  const empty = !feed.events.length && !ops.length;

  const feedEl = el.querySelector(".leFeed");
  const nearBottom = !feedEl || feedEl.scrollHeight - feedEl.scrollTop - feedEl.clientHeight < 80;
  const prevTop = feedEl?.scrollTop ?? 0;

  el.innerHTML =
    `<div class="leHead">${statusPill}<div class="leSpacer"></div>${openBtn}</div>` +
    `<div class="leFeed" role="log" aria-live="off">` +
    `${buildBanner(busy)}${opsHtml(ops)}${feed.events.map(buildEventBlock).join("")}${thinkingHtml}${cursor}` +
    `${empty ? `<div class="leEmpty">Waiting for the first keystroke from the agent…</div>` : ""}` +
    `<div class="fx-stamp">synced ${esc(clock(Date.now()))}</div>` +
    `</div>`;

  const nextFeed = el.querySelector(".leFeed");
  if (nextFeed) nextFeed.scrollTop = nearBottom ? nextFeed.scrollHeight : prevTop;

  el.onclick = (ev) => {
    const oBtn = ev.target.closest("[data-le-open]");
    if (oBtn) onOpenFull?.(oBtn.getAttribute("data-le-open"));
  };
}
