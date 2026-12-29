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

export function feedTabHtml({
  items = [],
  nextCursor = null,
  mute = { actors: [], kinds: [] },
  showMuted = false,
  kindFilter = "all",
  lastReadAt = 0,
} = {}) {
  const sorted = [...items].sort((a, b) => (b.ts || 0) - (a.ts || 0) || (b.seq || 0) - (a.seq || 0));
  const filters = [
    ["all", "All"],
    ["code", "Code"],
    ["bot", "Bots"],
    ["routine", "Routines"],
    ["approval", "Approvals"],
    ["media", "Media"],
  ];
  const filterBar =
    `<div class="feedFilters" role="tablist" aria-label="Filter feed by kind">` +
    filters
      .map(
        ([f, lbl]) =>
          `<button type="button" class="uxFilterPill${kindFilter === f ? " on" : ""}" data-feed-filter="${f}" role="tab" aria-selected="${kindFilter === f}">${lbl}</button>`,
      )
      .join("") +
    `</div>`;
  const visible = sorted.filter((ev) => {
    if (!showMuted && isRowMuted(ev, mute)) return false;
    if (kindFilter !== "all" && !String(ev?.kind || "").toLowerCase().startsWith(kindFilter)) return false;
    return true;
  });
  let placedDivider = false;
  const rows = visible
    .map((ev) => {
      let divider = "";
      if (!placedDivider && lastReadAt > 0 && Number(ev.ts) <= lastReadAt && visible.some((x) => Number(x.ts) > lastReadAt)) {
        placedDivider = true;
        divider = `<div class="feedDivider" role="separator">Earlier activity</div>`;
      }
      return divider + renderFeedRowHtml(ev, { muted: isRowMuted(ev, mute) });
    })
    .join("");
  const empty = `<p class="hint feedEmpty">No activity yet. Completed code, bot, routine, media, and approval events appear here.</p>`;
  const more = nextCursor
    ? `<button type="button" class="opt feedMore" data-feed-more="${String(nextCursor).replace(/"/g, "&quot;")}">Load older</button>`
    : "";
  return (
    `<div class="feedPane">` +
    `<div class="feedHead">` +
    `<h3 class="feedTitle">Feed</h3>` +
    `<label class="uxSwitchLabel feedMuteToggle"><span class="hint">Show muted</span>` +
    `<input type="checkbox" class="uxSwitchInput" role="switch" data-feed-show-muted${showMuted ? " checked" : ""}>` +
    `<span class="uxSwitchTrack" aria-hidden="true"></span></label>` +
    `</div>` +
    filterBar +
    `<div class="feedList" role="feed" aria-label="Activity feed">${rows || empty}</div>` +
    more +
    `</div>`
  );
}

export function bindFeedTab({ root, send, storage = globalThis.localStorage }) {
  let items = [];
  let nextCursor = null;
  let showMuted = false;
  let kindFilter = "all";
  let lastReadAt = 0;
  let mute = loadFeedMute(storage);

  const paint = () => {
    root.innerHTML = feedTabHtml({ items, nextCursor, mute, showMuted, kindFilter, lastReadAt });
  };

  root.addEventListener("click", (ev) => {
    const fBtn = ev.target.closest?.("[data-feed-filter]");
    if (fBtn) {
      kindFilter = fBtn.getAttribute("data-feed-filter") || "all";
      paint();
      return;
    }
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
    open(seenAt = 0) {
      lastReadAt = Math.max(0, Number(seenAt) || 0);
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
