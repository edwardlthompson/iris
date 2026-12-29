import { UI_VERSION } from "./app-version.js";
import { bindJumpUnread } from "./jump-unread.js";
import { fetchUiText, newerLiveOrigin, uiPage } from "./live-ui.js";
import { closeButtonHtml } from "./close-button.js";
import { menuRowHtml, sheetHeadHtml } from "./ui-primitives.js";
import { createSheetLevels } from "./sheet-levels.js";
/** Shell chrome: mode tabs, sheets, composer (no Screen). UI matches cursor-remote-lite. */
/** The UI build shown in the chrome. Always app-version.js's UI_VERSION, so it can't fall behind. */
export const UI_BUILD = UI_VERSION;

const $ = (id) => document.getElementById(id);
const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

const store = {
  get: (k) => {
    try {
      return typeof localStorage !== "undefined" && localStorage?.getItem
        ? localStorage.getItem(`iris.${k}`)
        : null;
    } catch {
      return null;
    }
  },
  set: (k, v) => {
    try {
      if (typeof localStorage === "undefined" || !localStorage?.setItem) return;
      if (v == null) localStorage.removeItem(`iris.${k}`);
      else localStorage.setItem(`iris.${k}`, v);
    } catch {
      /* ignore */
    }
  },
};

let mode = (() => {
  const m = store.get("mode");
  return m === "pane" || m === "files" || m === "bots" || m === "images" || m === "audio" || m === "feed" ? m : "chat";
})();
/** The view that sits beside the chat in dual pane: Files, or Bots for a side chat while the agent codes. */
let side = store.get("side") === "bots" ? "bots" : "files";
/** The single view to go back to when dual pane is toggled off. */
let single =
  store.get("single") === "files" ||
  store.get("single") === "bots" ||
  store.get("single") === "images" ||
  store.get("single") === "audio" ||
  store.get("single") === "feed"
    ? store.get("single")
    : "chat";
/** Whether the user last turned dual pane on for Code. Kept across Bots and Images, so returning to Code restores it. */
let codeDual = store.get("codeDual") === "1";
if (store.get("composer") === "collapsed" && typeof document !== "undefined") {
  document.body?.classList.add("composer-collapsed");
}

function isLandscape() {
  return (
    window.matchMedia("(orientation: landscape)").matches &&
    (typeof window.innerWidth !== "number" || window.innerWidth >= 700)
  );
}

export function applyViews() {
  const chat = $("chatView");
  const pane = $("paneView");
  const livePane = $("paneLiveView");
  const mainEl = document.querySelector("main");
  const bots = $("botsView");
  const images = $("imagesView");
  const audio = $("audioView");
  const feed = $("feedView");
  const triple = mode === "triple" && isLandscape();
  const dual = mode === "pane" || (mode === "triple" && !triple);
  const filesOn = mode === "files" || dual || triple;
  const botsOn = mode === "bots";
  document.body.classList.toggle("tablet-dash", true);
  document.body.classList.toggle("dual-pane", dual);
  document.body.classList.toggle("triple-pane", triple);
  document.body.classList.toggle("dual-bots", false);
  document.body.classList.toggle("files-only", mode === "files");
  document.body.classList.toggle("bots-only", mode === "bots");
  document.body.classList.toggle("images-only", mode === "images");
  document.body.classList.toggle("audio-only", mode === "audio");
  document.body.classList.toggle("feed-only", mode === "feed");
  if (livePane && mainEl && pane) {
    if (triple) {
      if (livePane.parentElement !== mainEl) mainEl.insertBefore(livePane, pane);
      pane.classList.remove("live-mode");
      window.dispatchEvent(new CustomEvent("iris-triple-enter"));
    } else if (livePane.parentElement !== pane) {
      const strip = $("paneTabStrip");
      if (strip && strip.nextSibling) pane.insertBefore(livePane, strip.nextSibling);
      else pane.appendChild(livePane);
    }
  }
  chat?.classList.toggle("active", mode === "chat" || dual || triple);
  pane?.classList.toggle("active", filesOn);
  bots?.classList.toggle("active", botsOn);
  images?.classList.toggle("active", mode === "images");
  audio?.classList.toggle("active", mode === "audio");
  feed?.classList.toggle("active", mode === "feed");
  for (const [id, on] of [
    ["tabChat", mode === "chat" || dual || triple],
    ["tabFiles", filesOn],
    ["tabBots", botsOn],
    ["tabImages", mode === "images"],
    ["tabAudio", mode === "audio"],
    ["tabFeed", mode === "feed"],
  ]) {
    const el = $(id);
    if (!el) continue;
    el.classList.toggle("on", on);
    el.setAttribute("aria-selected", on ? "true" : "false");
  }
  const toggle = $("tabPane");
  if (toggle) {
    toggle.classList.toggle("on", dual || triple);
    toggle.setAttribute("aria-pressed", dual || triple ? "true" : "false");
    const label = triple ? "View: Triple pane" : dual ? "View: Dual pane" : "View: Single pane";
    toggle.setAttribute(
      "aria-label",
      triple
        ? "View: Triple pane. Tap for single pane"
        : dual
          ? isLandscape()
            ? "View: Dual pane. Tap for triple pane"
            : "View: Dual pane. Tap for single pane"
          : "View: Single pane. Tap for dual pane",
    );
    toggle.title = label;
  }
}

const TAB_LABELS = {
  chat: ["tabChat", "chatBadge", "Code"],
  files: ["tabFiles", "filesBadge", "Files"],
  bots: ["tabBots", "botsBadge", "Bots"],
  images: ["tabImages", "imagesBadge", "Media"],
  audio: ["tabAudio", "audioBadge", "Audio"],
  feed: ["tabFeed", "feedBadge", "Feed"],
};

const tabUnreadCounts = new Map();

/** Set a numeric red unread badge on any of the 6 tabs (0 hides, >99 displays "99+"). */
export function setTabUnread(tabId, count) {
  const meta = TAB_LABELS[tabId];
  if (!meta) return;
  const [btnId, badgeId, baseLabel] = meta;
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  tabUnreadCounts.set(tabId, n);
  const badge = $(badgeId);
  if (badge) {
    badge.hidden = n <= 0;
    badge.textContent = n <= 0 ? "" : n > 99 ? "99+" : String(n);
  }
  const btn = $(btnId);
  if (btn) btn.setAttribute("aria-label", n > 0 ? `${baseLabel}, ${n} unread` : baseLabel);
}

export function getTabUnread(tabId) {
  return tabUnreadCounts.get(tabId) || 0;
}

export function setBotsUnread(on) {
  if (typeof on === "number") return setTabUnread("bots", on);
  setTabUnread("bots", on ? Math.max(1, getTabUnread("bots")) : 0);
}

/** Separator position is remembered per device and per orientation (rows in portrait, columns in landscape). */
const SPLIT_MIN = 28;
const SPLIT_MAX = 72;
function splitKey() {
  return `iris.dualSplit.${isLandscape() ? "landscape" : "portrait"}`;
}
function savedSplit() {
  try {
    const n = Number(localStorage.getItem(splitKey()));
    return Number.isFinite(n) && n >= SPLIT_MIN && n <= SPLIT_MAX ? n : null;
  } catch {
    return null;
  }
}
function storeSplit(pct) {
  try {
    localStorage.setItem(splitKey(), String(pct));
  } catch {
    /* storage unavailable: the position lasts for this session only */
  }
}
/** Put the remembered separator back for the current orientation (default when none is saved). */
export function restoreSplit() {
  const pct = savedSplit();
  if (pct === null) document.documentElement.style.removeProperty("--dual-split");
  else document.documentElement.style.setProperty("--dual-split", `${pct}%`);
}

function bindSplit() {
  const split = $("paneSplit");
  const main = document.querySelector("main");
  if (!split || !main || split.dataset.bound) return;
  split.dataset.bound = "1";
  restoreSplit();
  window.addEventListener("resize", restoreSplit);
  split.addEventListener("pointerdown", (ev) => {
    if (ev.button != null && ev.button !== 0) return;
    split.setPointerCapture(ev.pointerId);
    split.classList.add("dragging");
    const move = (e) => {
      const box = main.getBoundingClientRect();
      const land = isLandscape();
      const ratio = land ? (e.clientX - box.left) / box.width : (e.clientY - box.top) / box.height;
      const pct = Math.round(Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, ratio * 100)));
      document.documentElement.style.setProperty("--dual-split", `${pct}%`);
      split.setAttribute("aria-valuenow", String(pct));
      storeSplit(pct);
    };
    const up = (e) => {
      split.classList.remove("dragging");
      split.removeEventListener("pointermove", move);
      split.removeEventListener("pointerup", up);
      try {
        split.releasePointerCapture(e.pointerId);
      } catch {
        /* already released */
      }
    };
    split.addEventListener("pointermove", move);
    split.addEventListener("pointerup", up);
  });
}

function bindToBottom() {
  const list = $("list");
  const btn = $("toBottom");
  if (!list || !btn || btn.dataset.bound) return;
  btn.dataset.bound = "1";
  const roots = [list, document.scrollingElement, document.documentElement].filter(Boolean);
  const away = (el) => el.scrollHeight - el.scrollTop - el.clientHeight > 80;
  const sync = () => {
    btn.classList.toggle("show", roots.some(away));
  };
  for (const el of roots) el.addEventListener("scroll", sync, { passive: true });
  btn.addEventListener("click", () => {
    for (const el of roots) el.scrollTop = el.scrollHeight;
    sync();
  });
  sync();
}

/**
 * Runs a layout change (the composer grows or shrinks, the keyboard opens) and keeps every pane that was at its
 * end at its end, so the newest chat line and live line rise with the text box instead of sliding under it.
 */
export function keepEndWhile(change) {
  const panes = [$("list"), document.querySelector("#paneLiveView .leFeed")].filter(Boolean);
  const atEnd = panes.map((el) => el.scrollHeight - el.scrollTop - el.clientHeight < 80);
  change();
  panes.forEach((el, i) => {
    if (atEnd[i]) el.scrollTop = el.scrollHeight;
  });
}

function bindComposerGrow() {
  const ta = $("text");
  if (!ta || ta.dataset.grow) return;
  ta.dataset.grow = "1";
  const fit = () =>
    keepEndWhile(() => {
      const room = Math.round(window.innerHeight * 0.42);
      if (!ta.value) {
        ta.style.height = "34px";
        return;
      }
      ta.style.height = "0px";
      const next = Math.min(Math.max(ta.scrollHeight, 34), room);
      ta.style.height = `${next}px`;
    });
  ta.addEventListener("input", fit);
  fit();
}

/**
 * Switch the workspace view. "pane" is dual pane: Coding Chat beside Files only.
 */
export function setMode(next, _opts = {}) {
  mode =
    next === "pane" ||
    next === "triple" ||
    next === "files" ||
    next === "bots" ||
    next === "images" ||
    next === "audio" ||
    next === "feed"
      ? next
      : "chat";
  if (mode === "pane" || mode === "triple") side = "files";
  else single = mode;
  store.set("mode", mode);
  store.set("side", side);
  store.set("single", single);
  saveRepoState({ mode, side });
  applyViews();
}

export function getMode() {
  return { mode, side, dual: mode === "pane", triple: mode === "triple" };
}

/** The pane icon: cycles Single -> Dual -> (Triple on landscape) -> Single. */
export function toggleDual() {
  if (mode === "pane") {
    if (isLandscape()) {
      codeDual = "2";
      store.set("codeDual", "2");
      setMode("triple", { side: "files" });
      return;
    }
    codeDual = false;
    store.set("codeDual", "0");
    setMode(single);
    return;
  }
  if (mode === "triple") {
    codeDual = false;
    store.set("codeDual", "0");
    setMode(single);
    return;
  }
  codeDual = true;
  store.set("codeDual", "1");
  setMode("pane", { side: "files" });
}

/** The Code tab: comes back in dual/triple pane if the user last had it on, otherwise the single chat. */
export function openCode() {
  if (store.get("codeDual") === "2" && isLandscape()) setMode("triple", { side: "files" });
  else if (codeDual) setMode("pane", { side: "files" });
  else setMode("chat");
}

/** Make sure the Files view is on screen: keeps dual/triple pane or opens dual pane. */
export function showFiles() {
  if (mode === "files" || mode === "pane" || mode === "triple") return;
  setMode("pane", { side: "files" });
}

/** A side tab (Files or Bots): dual/triple pane is strictly Coding Chat + (Live) + Files, so Bots always opens full screen. */
function pickSide(next) {
  if ((mode === "pane" || mode === "triple") && next === "files") setMode(mode, { side: "files" });
  else setMode(next);
}

export function setComposerCollapsed(collapsed) {
  keepEndWhile(() => document.body.classList.toggle("composer-collapsed", Boolean(collapsed)));
  $("composerToggle")?.setAttribute("aria-expanded", collapsed ? "false" : "true");
  store.set("composer", collapsed ? "collapsed" : "open");
  saveRepoState({ composer: collapsed ? "collapsed" : "open" });
}

function saveRepoState(patch) {
  const key = store.get("repoKey") || "default";
  let all = {};
  try {
    all = JSON.parse(localStorage.getItem("iris.workspace") || "{}") || {};
  } catch {
    all = {};
  }
  all[key] = { ...(all[key] || {}), ...patch };
  localStorage.setItem("iris.workspace", JSON.stringify(all));
}

// The open sheet owns one history entry, kept for as long as any of its menu levels is open. The Android back
// button and desktop back navigation step down one level, the same as its Close button, instead of leaving the app.
let sheetOpen = false;
let entryOnStack = false;
// The menu levels: the one on screen and the ones it was opened from (sheet-levels.js).
const levels = createSheetLevels();
// True while Back draws the level underneath again, so that drawing it does not stack it a second time.
let restoringLevel = false;

/**
 * Open a sheet. `key` names the menu: a sheet opened over a different menu keeps that menu for Back, and a redraw of
 * the same menu replaces it. `redraw` draws this menu again, which is how Back returns to it.
 */
export function openSheet(html, { key = null, redraw = null } = {}) {
  const sheet = $("sheet");
  const shade = $("shade");
  if (!sheet || !shade) return;
  levels.show(
    { key, redraw },
    {
      restoring: restoringLevel,
      snapshot: () => ({ html: sheet.innerHTML, onclick: sheet.onclick }),
    },
  );
  sheet.classList.remove("top", "full");
  sheet.innerHTML = html;
  // Every popup fills the available window and scrolls inside itself.
  sheet.classList.add("full", "open");
  sheet.scrollTop = 0;
  shade.classList.add("open");
  sheetOpen = true;
  if (!entryOnStack) {
    entryOnStack = true;
    try {
      history.pushState({ irisSheet: true }, "");
    } catch {
      /* no history API: the close button still works */
    }
  }
  return sheet;
}

function hideSheet() {
  $("sheet")?.classList.remove("open", "top", "full");
  $("shade")?.classList.remove("open");
}

/** Close the sheet and every menu under it. An action that finishes the menu uses this. */
export function closeSheet() {
  levels.dismiss();
  hideSheet();
  sheetOpen = false;
  if (!entryOnStack) return;
  // The entry is dropped a tick later, so a sheet opened from this one in the same tick keeps it.
  setTimeout(() => {
    if (sheetOpen || !entryOnStack) return;
    entryOnStack = false;
    try {
      history.back();
    } catch {
      /* nothing more to undo */
    }
  }, 0);
}

/**
 * Back, and Close on a menu: step down one level, to the menu the sheet was opened from. At the top level this closes
 * the sheet, which drops its history entry.
 */
export function backSheet() {
  if (!sheetOpen) return;
  const parent = levels.back();
  if (!parent) {
    closeSheet();
    return;
  }
  if (parent.redraw) {
    restoringLevel = true;
    try {
      parent.redraw();
    } finally {
      restoringLevel = false;
    }
    return;
  }
  // A level that gave no redraw: put back the page it drew and the handler it had.
  const sheet = $("sheet");
  if (sheet) {
    sheet.innerHTML = parent.html;
    sheet.onclick = parent.onclick;
    sheet.scrollTop = 0;
  }
}

/** Draws the menu on screen again when it is the one named by `key` (a Settings group, say), so a changed value shows. */
export function redrawMenu(key) {
  const top = levels.current();
  if (top?.key === key && top.redraw) top.redraw();
}

if (typeof window !== "undefined") {
  // Back on Android, or back navigation on the desktop app, pops the sheet's entry: that steps down one level,
  // and at the top level closes the sheet.
  window.addEventListener("popstate", () => {
    // Our own history.back() lands here after its entry is already cleared, so it is ignored.
    if (!entryOnStack) return;
    if (levels.depth() > 0) {
      // The back step took the entry, so keep one for the menu it returns to.
      try {
        history.pushState({ irisSheet: true }, "");
      } catch {
        /* no history API: the menus still step down */
      }
      backSheet();
      return;
    }
    entryOnStack = false;
    sheetOpen = false;
    levels.dismiss();
    hideSheet();
  });

  // Escape steps back on the desktop app: one menu level, or closes the sheet at the top.
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && sheetOpen) backSheet();
  });

  // The Android back button asks the page first (MainActivity). An open sheet steps back and this answers true.
  // With no sheet open it answers false, and the app leaves as it did before.
  window.irisBack = () => {
    if (!sheetOpen) return false;
    backSheet();
    return true;
  };
}

export function setGateOpen(open) {
  $("gate")?.classList.toggle("open", open);
}

/** Header status dot: green when the host is connected, red when it is not. */
export function setConnOk(ok) {
  const dot = $("connDot");
  if (!dot) return;
  dot.classList.toggle("ok", ok);
  dot.classList.toggle("bad", !ok);
  const label = ok ? "Connected" : "Disconnected";
  dot.setAttribute("aria-label", `${label}. Tap for status and menu`);
  dot.title = label;
}

/** Unread turn notices mark the connection dot, which is now the menu button. */
export function setUnread(on) {
  $("connDot")?.classList.toggle("unread", Boolean(on));
}

export function setStatusMsg(text, err = false) {
  const st = $("gateStatus");
  const live = $("msg");
  if (st && $("gate")?.classList.contains("open")) {
    st.textContent = text;
    st.classList.toggle("err", err);
    st.hidden = !text;
  }
  if (live) live.textContent = text;
}

/** The status line with a badge after its text (the Iris co-author logo). The text is set as plain text, never as HTML. */
export function setStatusWithBadge(text, badgeHtml = "", err = false) {
  setStatusMsg(text, err);
  const st = $("gateStatus");
  if (st && badgeHtml && $("gate")?.classList.contains("open")) {
    st.insertAdjacentHTML("beforeend", ` ${badgeHtml}`);
  }
}

/** Host Status & Recovery sheet (#connDot, OD-5): live health and emergency actions only (no legs list, no duplicate Cloud mode). */
function showMainMenu(onUnpair, info, onRestartHost) {
  const connected = !!info?.connected;
  openSheet(
    sheetHeadHtml({
      title: "Connection",
      subtitle: `${connected ? "Connected" : "Disconnected"} · UI ${UI_BUILD}`,
    }) +
      `<div class="uxConnCard statusConn ${connected ? "ok" : ""}"><i></i><span>${connected ? "Host reachable" : "Disconnected"}</span>` +
      `<span class="hint uxConnHost">${esc(info?.host || "No host")}</span></div>` +
      menuRowHtml({ icon: "🔄", label: "Reload session", hint: "Reset live turn state", act: "reload-session", chevron: true }) +
      menuRowHtml({ icon: "🌐", label: "Reload UI", hint: "Clear cache & refresh app", act: "reload", chevron: true }) +
      menuRowHtml({ icon: "🔁", label: "Restart Host", hint: "Respawn background host", act: "restart-host", chevron: true }) +
      menuRowHtml({ icon: "🩺", label: "Connection Doctor", hint: "Diagnose host & network", act: "conn-doctor", chevron: true }) +
      menuRowHtml({ icon: "🐞", label: "Report an error", hint: "Send diagnostics bundle", act: "report", chevron: true }) +
      menuRowHtml({ icon: "⏏️", label: "Disconnect", hint: "Unpair this device", act: "unpair", danger: true }),
  );
  const sheet = $("sheet");
  if (!sheet) return;
  sheet.onclick = (ev) => {
    const t = ev.target.closest("[data-act],[data-close]");
    if (!t) return;
    if (t.hasAttribute("data-close")) closeSheet();
    else if (t.dataset.act === "conn-doctor") {
      closeSheet();
      document.dispatchEvent(new CustomEvent("iris:conn-doctor"));
    } else if (t.dataset.act === "report") {
      closeSheet();
      document.dispatchEvent(new CustomEvent("iris:report-error"));
    } else if (t.dataset.act === "reload-session") {
      closeSheet();
      document.dispatchEvent(new CustomEvent("iris:reload-session"));
    } else if (t.dataset.act === "restart-host") {
      closeSheet();
      onRestartHost?.();
    } else if (t.dataset.act === "reload") {
      void (async () => {
        try {
          if ("caches" in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
          if ("serviceWorker" in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.update().catch(() => {})));
          }
        } catch {}
        if (location.port !== "8787") {
          const origin = await newerLiveOrigin(UI_VERSION, store.get("ws") || "", fetchUiText);
          if (origin) {
            location.replace(`${uiPage(origin)}?_r=${Date.now()}`);
            return;
          }
        }
        const u = new URL(location.href);
        u.searchParams.set("_r", String(Date.now()));
        location.replace(u.toString());
      })();
    } else if (t.dataset.act === "unpair") {
      closeSheet();
      onUnpair?.();
    }
  };
}

export function bindShell({
  onUnpair,
  onRestartHost,
  getConn,
  getOverflow,
  onSettings,
  onBotsTab,
  onImagesTab,
  onAudioTab,
  onFeedTab,
} = {}) {
  const build = $("uiBuild");
  if (build) build.textContent = `UI ${UI_BUILD}`;
  bindSplit();
  bindComposerGrow();
  bindToBottom();
  bindJumpUnread($("list"), $("toUnread"), ".msg", { mirror: [$("toBottom")] });

  $("tabChat")?.addEventListener("click", () => {
    setTabUnread("chat", 0);
    openCode();
  });
  $("tabPane")?.addEventListener("click", toggleDual);
  $("tabFiles")?.addEventListener("click", () => {
    setTabUnread("files", 0);
    pickSide("files");
  });
  $("tabBots")?.addEventListener("click", () => {
    pickSide("bots");
    onBotsTab?.();
  });
  // Images is a single view only. It does not take a side of the dual pane.
  $("tabImages")?.addEventListener("click", () => {
    setTabUnread("images", 0);
    setMode("images");
    onImagesTab?.();
  });
  $("tabAudio")?.addEventListener("click", () => {
    setTabUnread("audio", 0);
    setMode("audio");
    onAudioTab?.();
  });
  $("tabFeed")?.addEventListener("click", () => {
    setTabUnread("feed", 0);
    setMode("feed");
    onFeedTab?.();
  });
  $("shade")?.addEventListener("click", backSheet);
  // Close and Back on any menu step down one level. The click stops here, so the menu's own close handler
  // does not step down a second time.
  $("sheet")?.addEventListener(
    "click",
    (ev) => {
      if (!ev.target.closest("[data-close]")) return;
      ev.stopPropagation();
      backSheet();
    },
    true,
  );
  const overflow = () => getOverflow?.() || { connected: getConn?.() ?? false, host: "", legs: [] };
  $("settingsBtn")?.addEventListener("click", () => onSettings?.());
  $("connDot")?.addEventListener("click", () => {
    setUnread(false);
    showMainMenu(onUnpair, overflow(), onRestartHost);
  });
  $("composerToggle")?.addEventListener("click", () => {
    setComposerCollapsed(!document.body.classList.contains("composer-collapsed"));
  });

  window.addEventListener("orientationchange", applyViews);
  window.matchMedia("(orientation: landscape)").addEventListener("change", applyViews);
  applyViews();

  const vv = window.visualViewport;
  if (vv) {
    // When the keyboard opens, iOS and Android scroll the visual viewport: the app follows its top as well as its height,
    // so the composer and the chat above it stay on screen together.
    const fit = () =>
      keepEndWhile(() => {
        document.body.style.top = `${vv.offsetTop}px`;
        document.body.style.height = `${vv.height}px`;
      });
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    fit();
  }
}

window.addEventListener("resize", () => applyViews());
window.addEventListener("orientationchange", () => applyViews());
globalThis.__IRIS_SHELL__ = { setMode, toggleDual, openCode, showFiles, getMode, applyViews, UI_BUILD };
