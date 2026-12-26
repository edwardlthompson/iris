/**
 * Sixth workspace tab: unified Activity Feed (S87-16).
 * Newest first, per-device mute (`iris.feedMute` beside `iris.liveFilter`), cursor paging, 360 px safe.
 */
import { renderFeedRowHtml } from "./feed-row.js";

export const FEED_MUTE_KEY = "iris.feedMute";

export function loadFeedMute(storage = globalThis.localStorage) {
  try {
    const raw = JSON.parse(storage?.getItem?.(FEED_MUTE_KEY) || "{}");
    return {
      actors: Array.isArray(raw?.actors) ? raw.actors.map(String) : [],
      kinds: Array.isArray(raw?.kinds) ? raw.kinds.map(String) : [],
    };
  } catch {
    return { actors: [], kinds: [] };
  }
}

export function saveFeedMute(prefs, storage = globalThis.localStorage) {
  try {
    storage?.setItem?.(FEED_MUTE_KEY, JSON.stringify({ actors: prefs.actors || [], kinds: prefs.kinds || [] }));
  } catch {
    /* ignore storage quota errors */
  }
}

export function isRowMuted(ev, mute) {
  const actor = String(ev?.actor || "").toLowerCase();
  const kind = String(ev?.kind || "").toLowerCase();
  return (
    (mute?.actors || []).some((a) => a.toLowerCase() === actor) ||
    (mute?.kinds || []).some((k) => k.toLowerCase() === kind)
  );
}

export function feedTabHtml({ items = [], nextCursor = null, mute = { actors: [], kinds: [] }, showMuted = false } = {}) {
  const sorted = [...items].sort((a, b) => (b.ts || 0) - (a.ts || 0) || (b.seq || 0) - (a.seq || 0));
  const rows = sorted
    .filter((ev) => showMuted || !isRowMuted(ev, mute))
    .map((ev) => renderFeedRowHtml(ev, { muted: isRowMuted(ev, mute) }))
    .join("");
  const empty = `<p class="hint" style="padding:16px">No activity yet. Completed code, bot, routine, media, and approval events appear here.</p>`;
  const more = nextCursor
    ? `<button type="button" class="opt" data-feed-more="${String(nextCursor).replace(/"/g, "&quot;")}" style="margin:12px">Load older</button>`
    : "";
  return (
    `<div class="feedPane" style="max-width:100%;overflow-x:hidden;box-sizing:border-box">` +
    `<div class="feedHead" style="display:flex;gap:8px;align-items:center;padding:8px 12px;border-bottom:1px solid var(--border,#2a3140)">` +
    `<h3 style="margin:0;font-size:15px">Feed</h3>` +
    `<label style="margin-left:auto;font-size:12px"><input type="checkbox" data-feed-show-muted${showMuted ? " checked" : ""}> Show muted</label>` +
    `</div>` +
    `<div class="feedList" role="feed" aria-label="Activity feed">${rows || empty}</div>` +
    more +
    `</div>`
  );
}

export function bindFeedTab({ root, send, storage = globalThis.localStorage }) {
  let items = [];
  let nextCursor = null;
  let showMuted = false;
  let mute = loadFeedMute(storage);

  const paint = () => {
    root.innerHTML = feedTabHtml({ items, nextCursor, mute, showMuted });
  };

  root.addEventListener("click", (ev) => {
    const moreBtn = ev.target.closest?.("[data-feed-more]");
    if (moreBtn) {
      send?.({ type: "feed_page", cursor: moreBtn.getAttribute("data-feed-more") });
      return;
    }
    const actBtn = ev.target.closest?.("[data-feed-act]");
    if (!actBtn) return;
    const act = actBtn.getAttribute("data-feed-act");
    if (act === "mute-actor") {
      const actor = actBtn.getAttribute("data-actor") || "";
      const has = mute.actors.includes(actor);
      mute = {
        ...mute,
        actors: has ? mute.actors.filter((a) => a !== actor) : [...mute.actors, actor],
      };
      saveFeedMute(mute, storage);
      paint();
    } else if (act === "open-thread") {
      send?.({ type: "feed_action", action: "open-thread", id: actBtn.getAttribute("data-id") });
    }
  });

  root.addEventListener("change", (ev) => {
    if (ev.target?.matches?.("[data-feed-show-muted]")) {
      showMuted = Boolean(ev.target.checked);
      paint();
    }
  });

  return {
    open() {
      send?.({ type: "feed_page" });
      paint();
    },
    setPage(page, append = false) {
      items = append ? [...items, ...(page?.items || [])] : [...(page?.items || [])];
      nextCursor = page?.nextCursor ?? null;
      paint();
    },
  };
}
