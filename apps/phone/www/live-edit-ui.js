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
  resetAgentStream,
  revealQueue,
  setHostBusy,
  setInstantReveal,
  setStreamFilter,
  showAllThoughts,
} from "./agent-stream.js";
import { isFollowing, paintKeepingPlace } from "./follow-scroll.js";
import { bindJumpUnread, createNewLineEl } from "./jump-unread.js";
import {
  CATEGORIES,
  DEFAULT_NOTIFY_CHANNELS,
  filterActive,
  filterPanelHtml,
  notifyChannelPanelHtml,
  readFilter,
  readNotifyChannels,
  serializeFilter,
  serializeNotifyChannels,
} from "./live-filter.js";
import { createNarrator, speechPanelHtml, voicePickHtml } from "./live-speech.js";
import {
  createSpeechQueue,
  deviceVoices,
  loadNativeVoices,
  saveTtsSettings,
  speakText,
  TTS_ON_KEY,
  ttsSettings,
} from "./bot-voice.js";
export { TTS_ON_KEY, readAloudOnForBot } from "./bot-voice.js";
import { isAndroidSpeech, syncNativeBriefingTtsPrefs } from "./native-link.js";
import { resolveDevicePick, speechUrlOk, withNeuralDefaults } from "./tts-voices.js";
import { createRevealGate } from "./reveal-gate.js";
import { revealCpsFor } from "./stream-reveal.js";

const feed = { lastId: 0 };

/**
 * The cursor after a reply: the newest event id the host has issued (feedHead). A head below the cursor
 * means the host restarted, so the cursor goes back to 0. A reply without a head leaves it as it is.
 */
export function nextFeedCursor(current, reply) {
  const head = Number(reply?.feedHead);
  if (!Number.isFinite(head) || head < 0) return current;
  if (head < current) return 0;
  return head;
}
let lastData = null;
let lastOpts = {};
/** The frame loop that types streamed text out. Zero when no frame is pending. */
let revealFrame = 0;
/** The categories the filter shows, read from this device's storage on first use. Null until then. */
let filterOn = null;
/** Whether the filter panel is open. Kept here, so the head redraws with the panel's state. */
let filterOpen = false;
const FILTER_KEY = "iris.liveFilter";
export const NOTIFY_CHANNELS_KEY = "iris.notifyChannels";
let notifyChannels = null;

export function getNotifyChannels() {
  if (!notifyChannels) {
    try {
      notifyChannels = readNotifyChannels(globalThis.localStorage?.getItem(NOTIFY_CHANNELS_KEY));
    } catch {
      notifyChannels = { ...DEFAULT_NOTIFY_CHANNELS };
    }
  }
  return notifyChannels;
}

export function setNotifyChannel(key, on) {
  const next = { ...getNotifyChannels(), [key]: Boolean(on) };
  notifyChannels = next;
  try {
    globalThis.localStorage?.setItem(NOTIFY_CHANNELS_KEY, serializeNotifyChannels(next));
  } catch {
    /* ignore storage errors */
  }
  return next;
}
/** Read aloud is off until it is turned on on this device (News Bot defaults on via readAloudOnForBot). Null until first read. */
let ttsOn = null;
/** Smooth stream (typewriter reveal) is on by default on this device. Null until first read. */
let smoothOn = null;
const SMOOTH_STREAM_KEY = "iris.liveSmoothStream";
/**
 * Keep up with text makes Live view speech keep pace with the text: with the smooth reveal on, each line is paced to the
 * time the text takes to reveal it. Off by default.
 */
let catchUpTts = null;
const CATCH_UP_KEY = "iris.liveTtsCatchUp";
/**
 * Holds a reply's typing until the voice has started its first line, so the words and the voice begin together. Released by
 * the queue's first start, or after a short wait, so the text never waits on a voice that will not start.
 */
const revealGate = createRevealGate({ onOpen: () => repaintLive() });
const speechQueue = createSpeechQueue({
  catchUp: () => catchUpOn(),
  smooth: () => smoothStreamOn(),
  onReady: () => revealGate.open(),
});
/** The narrator turns the stream into spoken lines. Made again when read aloud is turned on. */
let narrator = null;
let voicesWatched = false;
const SLIDERS =
  `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" fill="none" ` +
  `stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/>` +
  `<circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/></svg>`;

/** Paints the stream, and keeps the feed at its end when it was already there, so new text never shoves the reader. */
function paintFeed(feedEl) {
  paintKeepingPlace(feedEl, () => paintAgentStream(feedEl));
}

/**
 * Types the streamed text out a frame at a time, while the Live view is on screen and text is still to come.
 * When the queue drains, the view is drawn once more, so the Show all pill and the caret go.
 */
function runReveal(el) {
  if (revealFrame) return;
  let last = performance.now();
  const frame = (now) => {
    revealFrame = 0;
    // Held while the voice starts a reply's first line: nothing types, and the clock does not run ahead.
    if (!revealGate.held()) advanceAgentReveal(now - last, revealCps());
    last = now;
    const feedEl = el.querySelector(".leFeed");
    if (!feedEl || !feedEl.isConnected || feedEl.offsetParent === null) return;
    paintFeed(feedEl);
    syncJumpToEnd(el);
    if (agentRevealPending()) revealFrame = requestAnimationFrame(frame);
    else renderLiveEditPane(el, null);
  };
  revealFrame = requestAnimationFrame(frame);
}

/** The typing speed: keep-up's pace while read aloud keeps up with the text, else the steady pace. */
function revealCps() {
  return revealCpsFor(speakOn() && catchUpOn());
}

/** Repaints the Live view when it is on screen, e.g. when a held reply's typing may start. */
function repaintLive() {
  const el = document.getElementById("paneLiveView");
  if (el && el.offsetParent !== null) renderLiveEditPane(el, null);
}

/** The id the phone asks the host to continue from (the file-change feed the host still keeps). */
export function liveFeedLastId() {
  return feed.lastId;
}

function agoLabel(ms, now = Date.now()) {
  if (!ms) return "";
  const sec = Math.max(0, Math.round((now - ms) / 1000));
  if (sec < 3) return "just now";
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

function headHtml(data, active, enabled) {
  const busy = Boolean(data?.busy);
  // The header keeps only the state pill. The settled time is the last line of the feed (settledLine).
  const statusPill = busy
    ? `<span class="leBadge live"><i></i>LIVE</span>`
    : revealQueue()
      ? `<span class="leBadge idle"><i></i>Finishing</span>`
      : `<span class="leBadge idle"><i></i>Idle</span>`;
  const openBtn = active
    ? `<button type="button" class="leOpen" data-le-open="${esc(active)}">Open ${esc(active.split("/").pop())}</button>`
    : "";
  const filterBtn =
    `<button type="button" class="leFilterBtn${filterActive(enabled) ? " on" : ""}" aria-label="Filter the Live view" ` +
    `aria-expanded="${filterOpen}" aria-controls="leFilter" data-le-filter-open>${SLIDERS}</button>`;
  return `<div class="leHead">${statusPill}<div class="leSpacer"></div>${filterBtn}${openBtn}<span class="fx-stamp">${esc(clock(Date.now()))}</span></div>`;
}

/** The categories shown. Read once from this device's storage; storage can be blocked, which shows everything. */
function currentFilter() {
  if (!filterOn) {
    let raw = null;
    try {
      raw = localStorage.getItem(FILTER_KEY);
    } catch {
      /* storage unavailable: everything is shown */
    }
    filterOn = readFilter(raw);
    setStreamFilter(filterActive(filterOn) ? filterOn : null);
  }
  return filterOn;
}

/** Whether Live view reveals thoughts and actions smoothly line by line (default on). */
function smoothStreamOn() {
  if (smoothOn === null) {
    try {
      smoothOn = globalThis.localStorage?.getItem(SMOOTH_STREAM_KEY) !== "off";
    } catch {
      smoothOn = true;
    }
    setInstantReveal(!smoothOn);
  }
  return smoothOn;
}

function setSmoothStreamOn(on) {
  smoothOn = Boolean(on);
  setInstantReveal(!smoothOn);
  try {
    globalThis.localStorage?.setItem(SMOOTH_STREAM_KEY, smoothOn ? "on" : "off");
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
}

function catchUpOn() {
  if (catchUpTts === null) {
    try {
      catchUpTts = globalThis.localStorage?.getItem(CATCH_UP_KEY) === "on";
    } catch {
      catchUpTts = false;
    }
  }
  return catchUpTts;
}

function setCatchUpOn(on) {
  catchUpTts = Boolean(on);
  try {
    globalThis.localStorage?.setItem(CATCH_UP_KEY, catchUpTts ? "on" : "off");
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
}

/** Whether the Live view reads aloud. Storage that cannot be read means off. */
function speakOn() {
  if (ttsOn === null) {
    try {
      ttsOn = globalThis.localStorage?.getItem(TTS_ON_KEY) === "on";
    } catch {
      ttsOn = false;
    }
  }
  return ttsOn;
}

/** Turns read aloud on or off on this device. Turning it off stops what is being read at once. */
function setSpeakOn(on) {
  ttsOn = Boolean(on);
  try {
    globalThis.localStorage?.setItem(TTS_ON_KEY, ttsOn ? "on" : "off");
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
  syncNativeBriefingTtsPrefs({ mode: ttsOn ? "on" : "off" });
  narrator = null;
  if (!ttsOn) {
    speechQueue.clear();
    revealGate.open();
  }
}

/** Reads one applied host event aloud, when read aloud is on. Only the kinds the filter shows are spoken. */
function speakEvent(ev) {
  if (!speakOn()) return;
  if (!narrator) narrator = createNarrator((cat) => currentFilter().includes(cat));
  for (const line of narrator.feed(ev)) speechQueue.add(line.text);
  // With the smooth reveal on, a reply's first line holds its typing until the voice has started it.
  if (speechQueue.awaitingFirst() && smoothStreamOn()) revealGate.hold();
}

/** Refills the voice list when the quality or the device voices change, in place, so the panel keeps its state. */
function refreshVoices(el) {
  const pick = el.querySelector("[data-le-tts-pick]");
  if (!pick) return;
  const settings = ttsSettings();
  pick.innerHTML = voicePickHtml(settings.quality, settings, deviceVoices());
}

/** Shows the given categories, remembers the choice on this device, and repaints. */
function setCategories(el, keys) {
  const enabled = CATEGORIES.map((c) => c.key).filter((k) => keys.includes(k));
  filterOn = enabled;
  setStreamFilter(filterActive(enabled) ? enabled : null);
  try {
    localStorage.setItem(FILTER_KEY, serializeFilter(enabled));
  } catch {
    /* storage unavailable: the choice lasts until the page reloads */
  }
  renderLiveEditPane(el, null);
}

function toggleFilterPanel(el) {
  filterOpen = !filterOpen;
  const panel = el.querySelector(".leFilter");
  if (panel) panel.hidden = !filterOpen;
  el.querySelector("[data-le-filter-open]")?.setAttribute("aria-expanded", String(filterOpen));
}

function checkedCategories(el) {
  return [...el.querySelectorAll("[data-le-cat]")]
    .filter((box) => box.checked)
    .map((box) => box.getAttribute("data-le-cat"));
}

/** The filter panel. It stays in the pane, and is shown or hidden by the head's button. */
function panelHtml(enabled) {
  const smooth = smoothStreamOn();
  const speech = speechPanelHtml({
    on: speakOn(),
    catchUp: catchUpOn(),
    settings: ttsSettings(),
    deviceVoices: deviceVoices(),
    native: isAndroidSpeech(),
  });
  const pacing =
    `<details class="leSection"><summary class="leSectionHead">Playback &amp; speech</summary>` +
    `<div class="leSpeech" role="group" aria-label="Stream pacing">` +
    `<label class="leFilterRow uxSwitchLabel"><span class="leFilterName">Smooth stream</span>` +
    `<input type="checkbox" class="uxSwitchInput" role="switch" data-le-smooth${smooth ? " checked" : ""}>` +
    `<span class="uxSwitchTrack" aria-hidden="true"></span></label>` +
    `<p class="leSpeechHint">Reveals thoughts and actions line by line. Turn off for instant output.</p>` +
    `</div>${speech}</details>`;
  const channels = notifyChannelPanelHtml(getNotifyChannels(), { open: false });
  return `<div class="leFilter" id="leFilter" role="group" aria-label="Show in the Live view"${filterOpen ? "" : " hidden"}>${filterPanelHtml(enabled)}${channels}${pacing}</div>`;
}

function footHtml() {
  // The foot is always drawn, so it never comes and goes. While text is still queued behind the typing, a pill in
  // it lets the reader see all of it at once; the foot grows by about 4 px while the pill shows (remote-b.css).
  // Active tool/command status stays under the run-card.
  const queue = revealQueue();
  const label = queue === "typing" ? "Typing the rest" : "Finishing";
  return `<button type="button" class="leShowAll" data-le-show-all${queue ? "" : " hidden"}>${label} · Show all</button>`;
}

/**
 * The settled line at the end of the feed: the time since the run settled. Null while a run is busy or its text is
 * still typing out, and when there is no time to show.
 */
export function settledLine(data, revealing = false, now = Date.now()) {
  if (!data || data.busy || revealing || !data.updatedAt) return null;
  return `Settled · ${agoLabel(data.updatedAt, now)}`;
}

/** Keeps exactly one settled line, as the feed's last child, after each paint. */
function placeSettledLine(feedEl, d) {
  feedEl.querySelector(".leSettled")?.remove();
  const text = settledLine(d, Boolean(revealQueue()));
  if (text) feedEl.insertAdjacentHTML("beforeend", `<div class="leSettled">${esc(text)}</div>`);
}

/** Shows the jump-to-end control only while the reader is above the end of the feed (as the chat does). */
function syncJumpToEnd(el) {
  const feedEl = el.querySelector(".leFeed");
  const btn = el.querySelector("[data-le-end]");
  if (!feedEl || !btn) return;
  btn.hidden = isFollowing(feedEl);
}

let feedSyncUnread = null;
/** Count of `.as` items already seen in the Live view when the page was hidden / before new steps arrived. */
let liveUnreadFrom = -1;

/** Marks the Live view as having unread steps starting after the currently rendered rows (#114). */
export function markLiveUnreadBoundary(el = document.getElementById("paneLiveView")) {
  const feedEl = el?.querySelector?.(".leFeed");
  if (!feedEl) return;
  const rows = feedEl.querySelectorAll(":scope > .as");
  liveUnreadFrom = rows.length;
}

/** Places the shared New line above the first unread `.as` row when returning to new live steps. */
export function applyLiveNewLine(feedEl) {
  if (!feedEl) return;
  feedEl.querySelectorAll(":scope > .chatNewLine").forEach((n) => n.remove());
  if (!(liveUnreadFrom >= 0)) return;
  const rows = feedEl.querySelectorAll(":scope > .as");
  if (rows.length <= liveUnreadFrom) return;
  rows[liveUnreadFrom].before(createNewLineEl());
}

/** Draws the Live view into `el`. The stream itself is painted in place, so the view does not flicker. */
export function renderLiveEditPane(el, data, opts = {}) {
  if (!el) return;
  if (data) {
    lastData = data;
    feed.lastId = nextFeedCursor(feed.lastId, data);
  }
  lastOpts = { ...lastOpts, ...opts };
  const d = data || lastData || {};
  setHostBusy(Boolean(d.busy));
  const active = d.activeFile || "";
  const enabled = currentFilter();
  const prevFeed = el.querySelector(".leFeed");
  const wasFollowing = prevFeed ? isFollowing(prevFeed) : true;
  if (!prevFeed) {
    el.innerHTML = `${headHtml(d, active, enabled)}${panelHtml(enabled)}<div class="leFeed" role="log" aria-live="off"></div><button type="button" class="unreadFab leToUnread" data-le-unread aria-label="Jump to first unread">↑<b class="unreadBadge" hidden></b></button><button type="button" class="leToEnd" data-le-end aria-label="Jump to the end of the Live view" hidden>↓<b class="unreadBadge" hidden></b></button><div class="leFoot">${footHtml(d)}</div>`;
    const newFeed = el.querySelector(".leFeed");
    newFeed.onscroll = () => {
      syncJumpToEnd(el);
      feedSyncUnread?.();
    };
    feedSyncUnread = bindJumpUnread(newFeed, el.querySelector("[data-le-unread]"), ".as", {
      mirror: [el.querySelector("[data-le-end]")],
      onLineSeen: () => {
        liveUnreadFrom = -1;
        lastOpts.onReadMark?.(Date.now());
      },
    });
    if (!voicesWatched) {
      voicesWatched = true;
      globalThis.speechSynthesis?.addEventListener?.("voiceschanged", () => refreshVoices(el));
    }
    // The Android app's voices come from the phone's engine, so the list is filled once they load.
    if (isAndroidSpeech()) loadNativeVoices().then(() => refreshVoices(el));
  } else {
    el.querySelector(".leHead").outerHTML = headHtml(d, active, enabled);
    el.querySelector(".leFoot").innerHTML = footHtml(d);
  }
  const feedEl = el.querySelector(".leFeed");
  let sawEdit = false;
  paintKeepingPlace(feedEl, () => {
    sawEdit = paintAgentStream(feedEl) === true;
    applyLiveNewLine(feedEl);
    placeSettledLine(feedEl, d);
    return sawEdit || wasFollowing;
  });
  if (sawEdit && feedEl) feedEl.scrollTop = feedEl.scrollHeight;
  syncJumpToEnd(el);
  feedSyncUnread?.();
  if ((sawEdit || wasFollowing) && typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      syncJumpToEnd(el);
      feedSyncUnread?.();
    });
  }
  if (agentRevealPending()) runReveal(el);
  el.onclick = (ev) => {
    const oBtn = ev.target.closest("[data-le-open]");
    if (oBtn) lastOpts.onOpenFull?.(oBtn.getAttribute("data-le-open"));
    if (ev.target.closest("[data-le-show-all]")) {
      showAllThoughts();
      renderLiveEditPane(el, null);
    }
    if (ev.target.closest("[data-le-end]")) {
      const f = el.querySelector(".leFeed");
      if (f) f.scrollTop = f.scrollHeight;
      syncJumpToEnd(el);
    }
    if (ev.target.closest("[data-le-filter-open]")) toggleFilterPanel(el);
    if (ev.target.closest("[data-le-filter-all]")) setCategories(el, CATEGORIES.map((c) => c.key));
    if (ev.target.closest("[data-le-filter-none]")) setCategories(el, []);
    if (ev.target.closest("[data-le-voices]")) {
      window.dispatchEvent(new CustomEvent("iris:voices-open"));
    }
    if (ev.target.closest("[data-le-tts-test]")) {
      speechQueue.clear();
      const btn = ev.target.closest("[data-le-tts-test]");
      speakText("This is the voice for the Live view.", {
        onFail: (why) => {
          btn.textContent = why === "no-server"
            ? "No speech server address. Used the device voice."
            : why === "native"
              ? "This phone could not speak. Check its text-to-speech engine in Android settings."
              : "The speech server did not answer. Used the device voice.";
          setTimeout(() => (btn.textContent = "Test voice"), 6000);
        },
      });
    }
  };
  el.onchange = (ev) => {
    const t = ev.target;
    if (t.matches?.("[data-le-cat]")) setCategories(el, checkedCategories(el));
    if (t.matches?.("[data-le-notify]")) {
      const key = t.getAttribute("data-le-notify");
      if (key) setNotifyChannel(key, t.checked);
    }
    if (t.matches?.("[data-le-smooth]")) {
      setSmoothStreamOn(t.checked);
      renderLiveEditPane(el, null);
    }
    if (t.matches?.("[data-le-tts-on]")) {
      setSpeakOn(t.checked);
      // The reading-speed choice is drawn only with read aloud on, so the panel is redrawn to show it at once.
      renderLiveEditPane(el, null);
    }
    if (t.matches?.("[data-le-tts-pace]")) setCatchUpOn(t.value === "keepup");
    if (t.matches?.("[data-le-tts-quality]")) {
      saveTtsSettings(withNeuralDefaults({ ...ttsSettings(), quality: t.value === "neural" ? "neural" : "device" }));
      refreshVoices(el);
    }
    if (t.matches?.("[data-le-tts-channel]")) {
      saveTtsSettings({ ...ttsSettings(), channel: t.value });
    }
    if (t.matches?.("[data-le-tts-lang]")) {
      // A new language starts at its first accent and first voice.
      const settings = ttsSettings();
      const pick = resolveDevicePick(deviceVoices(), {
        ...settings,
        deviceLang: t.value,
        deviceAccent: null,
      });
      saveTtsSettings({ ...settings, ...pick });
      refreshVoices(el);
    }
    if (t.matches?.("[data-le-tts-accent]")) {
      const settings = ttsSettings();
      saveTtsSettings({
        ...settings,
        ...resolveDevicePick(deviceVoices(), { ...settings, deviceAccent: t.value }),
      });
      refreshVoices(el);
    }
    if (t.matches?.("[data-le-tts-voice]")) {
      const settings = ttsSettings();
      saveTtsSettings(
        settings.quality === "neural"
          ? { ...settings, neuralVoice: t.value }
          : {
              ...settings,
              ...resolveDevicePick(deviceVoices(), { ...settings, deviceVoice: t.value }),
            },
      );
    }
    if (t.matches?.("[data-le-tts-url]")) {
      const url = speechUrlOk(t.value) || "";
      saveTtsSettings({ ...ttsSettings(), url });
      refreshVoices(el);
    }
  };
  return agentStreamCount();
}

/** Live events from the host, as they happen. Repaints the Live view when it is on screen. */
export function pushAgentEvents(events) {
  if (!applyAgentEvents(events, speakEvent)) return;
  const el = document.getElementById("paneLiveView");
  if (el && el.offsetParent !== null) renderLiveEditPane(el, null);
}

/** A device that joins mid-prompt gets the recent prompts from the host, and can scroll back through them. */
export function showStreamHistory(turns) {
  applyStreamHistory(turns);
  const el = document.getElementById("paneLiveView");
  if (el && el.offsetParent !== null) renderLiveEditPane(el, null);
}

/** Clears both live stream items and history (used when switching repositories). */
export function clearLiveStream() {
  resetAgentStream();
  const el = document.getElementById("paneLiveView");
  if (el && el.offsetParent !== null) renderLiveEditPane(el, null);
}
