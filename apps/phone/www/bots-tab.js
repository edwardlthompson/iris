/**
 * 4th tab: Bots & Schedules (multi-model assistants + automated tasks).
 * Desktop: 2-column split-pane. Mobile (<=720px): full-screen Master-Detail
 * with 1-thumb bot switcher pills, compact header + overflow sheet, and Voice Call overlay.
 */
import { exportFileName } from "./export-file-name.js";
import { speakText, stopSpeaking, toggleBotMic } from "./bot-voice.js";
import { createMicMeterController, micMeterHtml } from "./mic-meter.js";
import { createSttStabilizer } from "./stt-stabilizer.js";
import { joinDictation } from "./voice.js";
import { dayLabel, daySeparatorHtml } from "./run-time.js";
import { bindJumpUnread } from "./jump-unread.js";
import {
  botReadKey,
  botSeenView,
  loadReadState,
  markThreadRead,
  mergeReadStates,
  saveReadState,
} from "./read-state.js";
import {
  BOT_TEMPLATES,
  COMMUNITY_BOT_GALLERY,
  botCapRemainingLabel,
  botSaveBundle,
  cronLabel,
  decodeBotShareLink,
  encodeBotShareLink,
  escHtml as esc,
  parseMonthlyCapInput,
  readJobDescription,
  readRepoAccess,
  readSkillChoices,
  renderBotForm,
  renderBotGalleryHtml,
  repoScopeForSave,
  routineInputFromForm,
  routinesPanelHtml,
} from "./bots-tab-form.js";
import {
  extractTemplateVars,
  deriveExportTitle,
  fillTemplateVars,
  firstUnseenIndex,
  formatBotThreadMarkdown,
  hydrateRichMedia,
  liveHtml,
  liveLabel,
  messageHtml,
  precedingUserPrompt,
  unseenDividerHtml,
} from "./bots-thread-html.js";
import { hydrateOpenUIIslands } from "./openui-island.js";
import { createKitchenController } from "./bots-kitchen.js";
import { kitchenPanelHtml } from "./kitchen-panel.js";
import { ledgerPanelHtml } from "./ledger-panel.js";
import { digestPanelHtml } from "./digest-panel.js";
import { closeSheet, openSheet } from "./shell.js";
import { openImagePreview } from "./image-preview.js";
import { readPhoto } from "./photo-shrink.js";
import { createVoiceOverlay } from "./bots-voice-overlay.js";
import { botsDensitySwitchHtml, densityStorage, readBotsDensity, saveBotsDensity } from "./bots-density.js";
import { botsBackStep } from "./back-nav.js";
import { botTierRowsHtml } from "./bots-tier-checklist.js";
import { bindLongPressCopy, copyText } from "./message-copy.js";
import { syncSchedulePicker } from "./schedule-picker.js";
import { composerKeyAction } from "./composer-keys.js";
import { cleanDisabledTiers, toggleTier } from "./routing-tiers-model.js";
import {
  dragWidth,
  FILES_WIDTH,
  FILES_WIDTH_KEY,
  normalizeRailTab,
  RAIL_TABS,
  RAIL_WIDTH,
  RAIL_WIDTH_KEY,
  railTabForBot,
  readPaneWidth,
  savePaneWidth,
} from "./bots-layout-model.js";
import {
  BOT_SORT_OPTIONS,
  defaultNewBotBundle,
  formatBotUsage,
  hasBotUnread,
  isDefaultBotName,
  isHighBotUsage,
  sortBotsList,
  summarizeBotThreadUsage,
  topicNameFromPrompt,
} from "./bots-usage.js";

export { BOT_TEMPLATES, SCHEDULE_PRESETS } from "./bots-tab-form.js";

/**
 * What a "Share to chat" tap sends: the text selected inside that reply, if the reader selected some,
 * otherwise the whole reply.
 */
export function sharedText(full, selection, msgEl) {
  const picked = selection && !selection.isCollapsed ? String(selection.toString() || "").trim() : "";
  if (picked && msgEl && selection.anchorNode && msgEl.contains(selection.anchorNode)) return picked;
  return String(full || "").trim();
}

/** Adds shared text to the coding chat draft, below anything already typed. */
export function appendToDraft(current, text) {
  const add = String(text || "").trim();
  if (!add) return String(current || "");
  const base = String(current || "").replace(/\s+$/, "");
  return base ? `${base}\n\n${add}` : add;
}

export function createBotsTab(rootEl, actions) {
  let bots = (() => {
    try {
      const cached = JSON.parse(localStorage.getItem("iris.botsCache") || "[]");
      return Array.isArray(cached) ? cached : [];
    } catch {
      return [];
    }
  })();
  let schedules = [];
  /** Routines as the host last sent them, and the Routines panel's state. */
  let routines = [];
  let routinesOpen = false;
  let routineEditing = null;
  let routinesLoaded = false;
  let ledgerOpen = false;
  let ledgerRows = [];
  let ledgerAudit = null;
  let digestOpen = false;
  let digestLoading = false;
  let digestText = "";
  let digestItems = [];
  let kitchenOpen = false;
  let kitchenSub = "grocery";
  let kitchenState = null;
  let kitchenStatus = "";
  const isChefBot = (bot) => Boolean(bot && (bot.id === "chefbot1" || /\bchef\b/i.test(String(bot.name || ""))));
  const steerPending = new Map();
  let ladderModels = [];
  let availableSkills = [];
  // The local checkouts a repo bot can be pinned to, from the host's repo list.
  let repoNames = [];
  let selectedId = null;
  let editing = null;
  let voiceMode = false;
  let micListening = false;
  let botMicBase = "";
  let botMicStab = null;
  const docImageUrls = new Map();
  const docImagePending = new Set();
  let mobileView = "list"; // "list" | "detail"
  let moreOpen = false;
  /** Comfortable or Compact, as saved on this device. Compact is the default. */
  let density = readBotsDensity(densityStorage());
  /** Which rail tab is showing: Chat bots or Schedule bots. */
  let railTab = normalizeRailTab(densityStorage()?.getItem("iris.botsRailTab"));
  /** The Bots settings cog in the rail: density, Routines and Import live behind it. */
  let railMenuOpen = false;
  /** Column widths in CSS pixels, kept on this device and clamped to their bounds. */
  let railWidth = readPaneWidth(densityStorage(), RAIL_WIDTH_KEY, RAIL_WIDTH);
  let filesWidth = readPaneWidth(densityStorage(), FILES_WIDTH_KEY, FILES_WIDTH);
  /** The routing tiers Auto may not use, shared with the coding chat. Shown in each bot's settings. */
  let disabledTiers = [];
  let dragState = null;
  const busyBots = new Set();
  const threads = new Map();
  const filesByBot = new Map();
  let filesDrawerOpen = false;
  let tempMode = false;
  const prevSeenByBot = new Map();
  /** The reply each bot is writing now, shown in its thread until it is saved. */
  const liveByBot = new Map();
  /** Pictures picked for the next message to this bot. They go with the next send, and are then cleared. */
  let pendingPictures = [];
  let pendingFiles = [];
  let sourcesOnlyMode = false;
  let deepResearchMode = false;
  // The composer's extras tray on a phone (the ＋ button). Kept across renders, so a re-render does not close it.
  let extrasOpen = false;
  const EXTRAS_ITEMS = new Set(["mic", "photo", "attachFile", "toggleSourcesOnly", "toggleDeepResearch"]);
  let pendingSelectNew = false;
  let sortBy = (() => {
    try {
      return localStorage.getItem("iris.botsSort") || "recent";
    } catch {
      return "recent";
    }
  })();
  let unreadOnly = false;
  let readStateMap = loadReadState();
  let lastSeenMap = botSeenView(readStateMap);
  let touchStartX = 0;
  let touchStartY = 0;

  const persistSeen = () => {
    saveReadState(readStateMap);
    lastSeenMap = botSeenView(readStateMap);
  };
  const markSeen = (botId, ts = Date.now()) => {
    if (!botId) return;
    const key = botReadKey(botId);
    const next = markThreadRead(readStateMap, key, ts);
    if (next !== readStateMap) {
      readStateMap = next;
      persistSeen();
      actions.onReadMark?.(key, readStateMap[key]);
    }
  };
  const usageFor = (b) => summarizeBotThreadUsage(threads.get(b.id), b.usage);
  const maybeAutoNameBot = (botId, promptText) => {
    const bot = bots.find((b) => b.id === botId);
    if (!bot || !isDefaultBotName(bot.name)) return;
    const title = topicNameFromPrompt(promptText, bots, bot.id);
    if (!title) return;
    bot.name = title;
    const s = schedFor(bot.id);
    actions.onSaveBotWithSchedule(
      botSaveBundle({
        id: bot.id,
        form: {
          name: title,
          systemPrompt: bot.systemPrompt,
          mode: bot.mode === "repo" ? "repo" : "chat",
          model: bot.model,
          approval: bot.approval || "ask",
          replyTier: bot.replyTier || "auto",
          webSearch: bot.webSearch !== false,
          searchFocus: bot.searchFocus || "web",
          folder: bot.folder || "",
          pinned: Boolean(bot.pinned),
        },
        sched: s,
        cron: s?.cron || "",
        taskPrompt: s?.prompt || title,
        notifyOn: s?.notifyOn || "always",
      }),
    );
  };

  const schedFor = (botId) => schedules.find((s) => s.botId === botId) || null;
  const sendCurrentBotPrompt = (text, opts) => {
    if (!text || !selectedId) return;
    maybeAutoNameBot(selectedId, text);
    const frame = opts?.imageDataUrl;
    if (frame && typeof frame === "string" && frame.includes(",")) {
      const b64 = frame.split(",")[1];
      actions.onRunBot(selectedId, text, [{ data: b64, name: "camera.jpg", type: "image/jpeg" }]);
      return;
    }
    actions.onRunBot(selectedId, text);
  };
  const voiceOverlay = createVoiceOverlay(rootEl, {
    onSend: sendCurrentBotPrompt,
    onEngineLoad: () => actions.onVoiceLiveLoad?.(),
    onEngineChange: (mode) => actions.onVoiceLiveSet?.(mode),
  });
  createKitchenController(rootEl, {
    speak: (t) => speakText(t),
    onSaveRecipe: (recipe) => {
      actions.onKitchenMsg?.({
        type: "kitchen_recipe_save",
        title: recipe.title,
        servings: recipe.servings,
        budgetUsd: recipe.budgetUsd,
        storeSummary: recipe.storeSummary,
        steps: recipe.steps,
      });
      kitchenStatus = `Saved "${recipe.title}" to Cookbook ✓`;
      if (kitchenOpen) render();
    },
    onTimerAlert: (info) => actions.onKitchenMsg?.({ type: "kitchen_timer_alert", ...info }),
  });
  rootEl.addEventListener("click", (ev) => {
    const t = ev.target;
    const kpTab = t?.closest?.("[data-kp-tab]");
    if (kpTab) {
      kitchenSub = kpTab.dataset.kpTab || "grocery";
      kitchenStatus = "";
      render();
      return;
    }
    const kpToggle = t?.closest?.("[data-kp-toggle]");
    if (kpToggle) {
      const who = rootEl.querySelector("#kpWhoIn")?.value?.trim() || "";
      actions.onKitchenMsg?.({ type: "kitchen_grocery_toggle", id: kpToggle.dataset.kpToggle, paidBy: who || undefined });
      return;
    }
    const kpGdel = t?.closest?.("[data-kp-gdel]");
    if (kpGdel) {
      actions.onKitchenMsg?.({ type: "kitchen_grocery_remove", id: kpGdel.dataset.kpGdel });
      return;
    }
    const kpPdel = t?.closest?.("[data-kp-pdel]");
    if (kpPdel) {
      actions.onKitchenMsg?.({ type: "kitchen_pantry_remove", id: kpPdel.dataset.kpPdel });
      return;
    }
    const kpRdel = t?.closest?.("[data-kp-rdel]");
    if (kpRdel) {
      actions.onKitchenMsg?.({ type: "kitchen_recipe_delete", id: kpRdel.dataset.kpRdel });
      return;
    }
    const kpCook = t?.closest?.("[data-kp-cook]");
    if (kpCook) {
      const r = (kitchenState?.cookbook || []).find((x) => x.id === kpCook.dataset.kpCook);
      if (r && selectedId) {
        const list = [...(threads.get(selectedId) || [])];
        list.push({ role: "bot", text: "```iris-recipe\n" + JSON.stringify(r, null, 2) + "\n```", ok: true, ts: Date.now() });
        threads.set(selectedId, list);
        kitchenOpen = false;
        render();
      }
      return;
    }
    const kpAct = t?.closest?.("[data-kp-act]");
    if (!kpAct) return;
    const act = kpAct.dataset.kpAct;
    if (act === "close") {
      kitchenOpen = false;
      render();
    } else if (act === "setBudget") {
      const v = Number(rootEl.querySelector("#kpBudgetIn")?.value);
      if (Number.isFinite(v) && v >= 10) actions.onKitchenMsg?.({ type: "kitchen_budget_set", budgetUsd: v });
    } else if (act === "addGrocery") {
      const name = rootEl.querySelector("#kpGName")?.value?.trim();
      const store = rootEl.querySelector("#kpGStore")?.value || "Pueblo";
      const priceRaw = rootEl.querySelector("#kpGPrice")?.value;
      const estPriceUsd = priceRaw !== "" && Number.isFinite(Number(priceRaw)) ? Number(priceRaw) : null;
      if (name) actions.onKitchenMsg?.({ type: "kitchen_grocery_add", name, store, estPriceUsd });
    } else if (act === "clearChecked") {
      actions.onKitchenMsg?.({ type: "kitchen_grocery_clear" });
    } else if (act === "syncHa") {
      kitchenStatus = "Sending open items to Home Assistant…";
      render();
      actions.onKitchenMsg?.({ type: "kitchen_ha_sync" });
    } else if (act === "ingestPrices") {
      const store = rootEl.querySelector("#kpPStore")?.value || "Pueblo";
      const text = rootEl.querySelector("#kpPText")?.value || "";
      if (text.trim()) actions.onKitchenMsg?.({ type: "kitchen_price_ingest", store, text });
    } else if (act === "lookupBarcode") {
      const barcode = rootEl.querySelector("#kpBarcode")?.value?.trim();
      if (barcode) {
        kitchenStatus = "Looking up barcode on Open Food Facts…";
        render();
        actions.onKitchenMsg?.({ type: "kitchen_barcode_lookup", barcode });
      }
    } else if (act === "addPantry") {
      const name = rootEl.querySelector("#kpPantryName")?.value?.trim();
      const qty = rootEl.querySelector("#kpPantryQty")?.value?.trim() || "1";
      const expiresAt = rootEl.querySelector("#kpPantryExp")?.value || undefined;
      if (name) actions.onKitchenMsg?.({ type: "kitchen_pantry_add", name, qty, expiresAt });
    } else if (act === "importUrl") {
      const url = rootEl.querySelector("#kpUrlIn")?.value?.trim();
      if (url) {
        kitchenStatus = "Importing recipe…";
        render();
        actions.onKitchenMsg?.({ type: "kitchen_recipe_import_url", url });
      }
    }
  });

  /**
   * The cog's menu for the open bot. It holds what used to sit in the header: call, auto-read, files, export and
   * delete, plus the bot settings form. `info` is the one-line summary of model, schedule and usage.
   */
  function renderMoreSheet(bot, sched, info) {
    if (!moreOpen) return "";
    return (
      `<div class="botsMoreBackdrop" data-bt="closeMore">` +
      `<div class="botsMoreSheet" role="menu">` +
      `<div class="botsSheetHandle" aria-hidden="true"></div>` +
      `<div class="botsMoreHead"><div class="botsMoreHeadText"><div class="botsMoreTitle">${esc(bot.name)}</div>` +
      `<div class="botsMoreInfo">${esc(info)}</div></div>` +
      `<button type="button" class="uxHeadBtn" data-bt="closeMore" aria-label="Close">✕</button></div>` +
      `<button type="button" class="botsMoreItem" data-bt="edit">⚙ Bot settings</button>` +
      `<button type="button" class="botsMoreItem" data-bt="call">🎙 Call</button>` +
      `<button type="button" class="botsMoreItem" data-bt="voice">🔊 Auto-read replies: ${voiceMode ? "on" : "off"}</button>` +
      `<button type="button" class="botsMoreItem" data-bt="toggleTemp">🕵 Temporary chat: ${tempMode ? "on" : "off"}</button>` +
      `<button type="button" class="botsMoreItem" data-bt="togglePin">${bot.pinned ? "📌 Unpin bot" : "📌 Pin bot"}</button>` +
      `<button type="button" class="botsMoreItem" data-bt="botMemory">🧠 Bot memory</button>` +
      `<button type="button" class="botsMoreItem" data-bt="botSecrets">🔐 Bot secrets</button>` +
      `<button type="button" class="botsMoreItem" data-bt="botKb">📚 Knowledge base</button>` +
      `<button type="button" class="botsMoreItem" data-bt="audioOverview">🎧 Audio overview</button>` +
      `<button type="button" class="botsMoreItem" data-bt="openGroups">👥 Groups &amp; Rooms</button>` +
      `<button type="button" class="botsMoreItem" data-bt="openPages">📓 Living pages</button>` +
      `<button type="button" class="botsMoreItem" data-bt="openPrompts">💡 Prompt library</button>` +
      `<button type="button" class="botsMoreItem" data-bt="openSkills">🧰 Skill manager</button>` +
      `<button type="button" class="botsMoreItem" data-bt="openMeeting">📝 Meeting notes</button>` +
      `<button type="button" class="botsMoreItem" data-bt="toggleWakeWord">🗣 Wake word ("Hey Iris")</button>` +
      `<button type="button" class="botsMoreItem" data-bt="toggleFiles">📁 Local files</button>` +
      (sched ? `<button type="button" class="botsMoreItem" data-bt="runNow">▶ Run scheduled task now</button>` : "") +
      `<button type="button" class="botsMoreItem" data-bt="exportThread">📝 Export thread (.md)</button>` +
      `<button type="button" class="botsMoreItem" data-bt="exportThreadHtml">🖨 Export thread (.html / PDF)</button>` +
      `<button type="button" class="botsMoreItem" data-bt="shareLink">🔗 Share bot link</button>` +
      `<button type="button" class="botsMoreItem" data-bt="export">⤓ Export bot JSON</button>` +
      `<button type="button" class="botsMoreItem danger" data-bt="del">🗑 Delete bot</button>` +
      `<button type="button" class="botsMoreItem" data-bt="closeMore">Cancel</button>` +
      `</div></div>`
    );
  }

  function renderMain() {
    if (editing) return renderBotForm(editing, ladderModels, availableSkills, disabledTiers, repoNames);
    if (ledgerOpen) return ledgerPanelHtml({ rows: ledgerRows, audit: ledgerAudit });
    if (digestOpen) return digestPanelHtml({ digest: digestText, items: digestItems, loading: digestLoading });
    if (routinesOpen) return routinesPanelHtml({ routines, bots, editing: routineEditing, loading: !routinesLoaded });
    const bot = bots.find((b) => b.id === selectedId) || bots[0] || null;
    if (!bot) {
      return `<div class="botsThread"><p class="hint">Tap <b>+</b> next to <b>Chatbots</b> or <b>Scheduled Bots</b> to start immediately with auto-routing.</p></div>`;
    }
    selectedId = bot.id;
    const sched = schedFor(bot.id);
    const entries = threads.get(bot.id) || [];
    const botUsage = summarizeBotThreadUsage(entries, bot.usage);
    const highUsage = isHighBotUsage(botUsage);
    const modelInfo = ladderModels.find((m) => m.modelId === bot.model);
    const modelLabel = modelInfo ? `${modelInfo.name} (${modelInfo.score})` : bot.model || "Auto (best benchmark)";
    const lastBotIdx = entries.reduce((acc, e, idx) => (e.role === "bot" && e.ok !== false ? idx : acc), -1);
    const unseenAt = firstUnseenIndex(entries, prevSeenByBot.get(bot.id) || 0);
    const msgs = entries.length
      ? entries
          .map(
            (e, idx) =>
              (idx === 0 || dayLabel(e.ts ?? e.at) !== dayLabel(entries[idx - 1]?.ts ?? entries[idx - 1]?.at)
                ? daySeparatorHtml(e.ts ?? e.at)
                : "") +
              (idx === unseenAt ? unseenDividerHtml() : "") +
              messageHtml(e, idx, bot, docImageUrls, { isLatestBot: idx === lastBotIdx }),
          )
          .join("")
      : `<p class="hint">Send a message below or tap <b>🎙 Call</b> for hands-free voice chat with <b>${esc(bot.name)}</b>.</p>`;
    // The reply being written takes the place of the "is thinking" line.
    const live = liveByBot.get(bot.id);
    let thinking = "";
    if (live) thinking = liveHtml(live, bot, Date.now());
    else if (busyBots.has(bot.id)) thinking = `<div class="botThinking">● ${esc(bot.name)} is thinking…</div>`;
    const info = [modelLabel, sched ? `⏰ ${cronLabel(sched.cron)}` : "", formatBotUsage(botUsage)]
      .filter(Boolean)
      .join(" · ");
    return (
      `<div class="botsHead">` +
      `<button type="button" class="botsBtn botsBackBtn" data-bt="back" aria-label="Back to bots">←</button>` +
      `<div class="botsHeadMeta"><h3>${esc(bot.name)}${tempMode ? ` <small class="botsTempTag">🕵 Temporary</small>` : ""}</h3></div>` +
      `<div class="botsHeadAct">` +
      (isChefBot(bot)
        ? `<button type="button" class="botsBtn${kitchenOpen ? " on" : ""}" data-bt="toggleKitchen" title="Open shared grocery list, PR prices, pantry &amp; cookbook" aria-label="Shared Kitchen">🧺 Kitchen</button>`
        : "") +
      `<button type="button" class="botsBtn botsMoreBtn${highUsage ? " high" : ""}" data-bt="more"` +
      ` title="Bot settings and actions" aria-label="Bot settings and actions">⚙</button>` +
      `</div></div>` +
      (isChefBot(bot) && kitchenOpen ? kitchenPanelHtml(kitchenState, kitchenSub, kitchenStatus) : "") +
      `<div class="botsThread" id="botsThreadBody">${msgs}${thinking}</div>` +
      `<button type="button" class="unreadFab botToUnread" id="botToUnread" aria-label="Jump to first unread">↑<b class="unreadBadge" hidden></b></button>` +
      `<div class="botsPhotoStrip" id="botsPhotoStrip">${pictureStripHtml()}</div>` +
      `<form class="botsComposer" id="botsCompForm">` +
      `<textarea id="botsCompInput" rows="1" enterkeyhint="enter" placeholder="Message ${esc(bot.name)}…" autocomplete="off"></textarea>` +
      micMeterHtml("botsMicMeter") +
      `<div id="botsSttStatus" class="uxSttStatus" role="status" hidden></div>` +
      `<div class="botsComposerActions">` +
      `<button type="button" class="botsModePill botsExtrasBtn" data-bt="extras" aria-expanded="${extrasOpen ? "true" : "false"}" aria-controls="botsExtras" title="More: dictate, photo, file, sources, deep research" aria-label="More options">＋</button>` +
      `<div class="botsExtras${extrasOpen ? " open" : ""}" id="botsExtras">` +
      `<button type="button" class="botsModePill${micListening ? " on live" : ""}" data-bt="mic" aria-pressed="${micListening ? "true" : "false"}" title="Voice dictation" aria-label="Voice dictation">🎙 ${micListening ? "Listening…" : "Dictate"}</button>` +
      `<button type="button" class="botsModePill" data-bt="photo" title="Add picture" aria-label="Add picture">📷 Photo</button>` +
      `<button type="button" class="botsModePill" data-bt="attachFile" title="Attach PDF, CSV, XLSX, or text file" aria-label="Attach file">📎 File</button>` +
      `<button type="button" class="botsModePill${sourcesOnlyMode ? " on" : ""}" data-bt="toggleSourcesOnly" aria-pressed="${sourcesOnlyMode ? "true" : "false"}" title="Source binder: answer only from attached files & links">📚 Sources</button>` +
      `<button type="button" class="botsModePill${deepResearchMode ? " on" : ""}" data-bt="toggleDeepResearch" aria-pressed="${deepResearchMode ? "true" : "false"}" title="Deep research: multi-step plan & cross-checks">🔬 Deep</button>` +
      `</div>` +
      (busyBots.has(bot.id)
        ? `<button type="button" class="botsModePill" id="botsSteerBtn" data-bt="steer" title="Queue steering note for this running turn" aria-label="Steer running turn">Steer${steerPending.get(bot.id) ? ` (${steerPending.get(bot.id)})` : ""}</button>` +
          `<button type="button" class="botsStopBtn" id="botsStopBtn" data-bt="stop" aria-label="Stop reply">Stop</button>`
        : "") +
      `<button type="submit" class="botsPrimaryBtn">Send</button>` +
      `</div>` +
      `</form>` +
      `<input type="file" id="botsImgFile" accept="image/*" hidden>` +
      `<input type="file" id="botsDocFile" accept=".pdf,.csv,.xlsx,.xls,.txt,.md,.json,text/*,application/pdf" hidden>` +
      renderMoreSheet(bot, sched, info)
    );
  }

  /** The pictures and files picked for the next message, each with a button to take it back out. */
  function pictureStripHtml() {
    const pics = pendingPictures
      .map(
        (p, i) =>
          `<figure><img src="${esc(p.url)}" alt=""><button type="button" data-bt="dropPhoto" data-idx="${i}" aria-label="Remove picture">×</button></figure>`,
      )
      .join("");
    const docs = pendingFiles
      .map(
        (f, i) =>
          `<span class="botFileChip" style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:12px;border:1px solid var(--border,#334);font-size:12px">📄 ${esc(f.name)}<button type="button" data-bt="dropFile" data-idx="${i}" aria-label="Remove file" style="background:none;border:none;color:inherit;cursor:pointer">×</button></span>`,
      )
      .join("");
    return pics + docs;
  }

  async function addDocFile(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      const name = file.name || "attachment.txt";
      const mime = file.type || "application/octet-stream";
      const isText = /^text\/|json|csv|markdown/i.test(mime) || /\.(txt|md|csv|json|log)$/i.test(name);
      if (isText) {
        const text = await file.text();
        pendingFiles.push({ name, mime, text: text.slice(0, 120000) });
      } else {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let bin = "";
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        pendingFiles.push({ name, mime, dataBase64: btoa(bin) });
      }
      paintPictures();
    } catch {
      actions.onNotice("Couldn't read that file.", true);
    }
  }

  /** Redraws the strip in place, so a picture added or taken back shows at once. */
  /**
   * Shows or hides the extras tray in place, so a draft in the text box is kept. The tray only shows on a phone; a wide
   * screen shows the same pills in the row, where the class does nothing.
   */
  function syncExtras() {
    rootEl.querySelector("#botsExtras")?.classList.toggle("open", extrasOpen);
    rootEl.querySelector(".botsExtrasBtn")?.setAttribute("aria-expanded", extrasOpen ? "true" : "false");
  }

  function paintPictures() {
    const strip = rootEl.querySelector("#botsPhotoStrip");
    if (strip) strip.innerHTML = pictureStripHtml();
  }

  /**
   * Sizes the text box to what is typed: one line to start, then it grows upward to 42% of the screen and scrolls. If the
   * thread was at its newest line, it stays there while the box grows and the thread gets shorter.
   */
  function fitBotsComposer(ta) {
    if (!ta) return;
    const thread = rootEl.querySelector("#botsThreadBody");
    const atEnd = thread ? thread.scrollHeight - thread.scrollTop - thread.clientHeight < 80 : false;
    ta.style.height = "0px";
    const room = Math.round(window.innerHeight * 0.42);
    ta.style.height = `${Math.min(Math.max(ta.scrollHeight, 34), room)}px`;
    if (atEnd && thread) thread.scrollTop = thread.scrollHeight;
  }

  /** Shrinks a picture the file picker returned, and adds it to the next message. */
  async function addPicture(input) {
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    try {
      pendingPictures.push(await readPhoto(file));
      paintPictures();
    } catch {
      actions.onNotice("Couldn't read that photo.", true);
    }
  }

  /** Puts the reply being written into the open thread in place, so a draft in the composer survives each update. */
  function paintLive() {
    const body = rootEl.querySelector("#botsThreadBody");
    const bot = bots.find((b) => b.id === selectedId);
    const live = liveByBot.get(selectedId);
    if (!body || !bot || !live) return;
    body.querySelector(".botThinking")?.remove();
    const shown = body.querySelector(".botMsg.live");
    // The reader's choice to open or shut the reasoning survives each repaint of the live reply.
    const keepOpen = shown?.querySelector("details.botThink")?.open ?? true;
    const html = liveHtml(live, bot, Date.now());
    if (shown) shown.outerHTML = html;
    else body.insertAdjacentHTML("beforeend", html);
    const details = body.querySelector(".botMsg.live details.botThink");
    if (details) details.open = keepOpen;
    const reasoning = body.querySelector(".botMsg.live .botThinkText");
    if (reasoning) reasoning.scrollTop = reasoning.scrollHeight;
    body.scrollTop = body.scrollHeight;
  }

  // Structured ```iris-form card submission sends validated JSON right back to the active bot (B-045).
  rootEl.addEventListener("submit", (ev) => {
    const form = ev.target?.closest?.("form.irisFormCard");
    if (!form) return;
    ev.preventDefault();
    if (!selectedId || busyBots.has(selectedId)) return;
    const data = {};
    for (const el of form.querySelectorAll("input,select,textarea")) {
      const name = el.getAttribute("name");
      if (!name) continue;
      data[name] = el.type === "checkbox" ? Boolean(el.checked) : el.value;
    }
    const title = form.getAttribute("data-form-title") || "Form";
    actions.onRunBot?.(selectedId, `Submitted ${title}:\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``);
  });

  // The elapsed time on the reply being written moves once a second, without repainting the thread.
  const liveTickTimer = setInterval(() => {
    const live = liveByBot.get(selectedId);
    const status = rootEl.querySelector(".botMsg.live .botLiveStatus");
    if (live && status) status.textContent = liveLabel(live, Date.now());
  }, 1000);

  function renderFilesCol() {
    if (editing || routinesOpen || !selectedId) return "";
    const files = filesByBot.get(selectedId) || [];
    const rows = files.length
      ? files
          .map((f, idx) => {
            const kb = f.bytes < 1024 ? `${f.bytes} B` : f.bytes < 1048576 ? `${(f.bytes / 1024).toFixed(1)} KB` : `${(f.bytes / 1048576).toFixed(1)} MB`;
            const badge = String(f.ext || "file").toUpperCase();
            const tag = f.kind === "document" ? "Doc" : "File";
            return (
              `<button type="button" class="botFileRow" data-bt="openFile" data-idx="${idx}">` +
              `<span class="botFileExt">${esc(badge)}</span>` +
              `<span class="botFileMeta"><span class="botFileName">${esc(f.name)}</span>` +
              `<span class="botFileSub">${esc(tag)} · ${esc(kb)}</span></span>` +
              `</button>`
            );
          })
          .join("")
      : `<p class="hint" style="margin:6px 0">No local files yet. Ask the bot to save data or create a document.</p>`;
    return (
      `<aside class="botsFilesCol${filesDrawerOpen ? " open" : ""}" aria-label="Bot local files">` +
      `<div class="botsFilesHead"><h4>Local Files (${files.length})</h4>` +
      `<div style="display:flex;gap:4px"><button type="button" class="botsBtn" data-bt="refreshFiles" title="Refresh">↻</button>` +
      `<button type="button" class="botsBtn botsFilesCloseBtn" data-bt="toggleFiles" aria-label="Close files">✕</button></div></div>` +
      `<div class="botsFilesList">${rows}</div>` +
      `</aside>`
    );
  }

  function renderCard(b) {
    const s = schedFor(b.id);
    const u = usageFor(b);
    const high = isHighBotUsage(u);
    const unread = hasBotUnread(b, u, lastSeenMap, selectedId);
    const h = b.health;
    const pct = h && h.runs > 0 ? Math.round((h.successRate ?? 1) * 100) : null;
    const healthTag =
      pct !== null
        ? `<span class="botHealthTag${pct < 80 ? " warn" : ""}" title="${h.runs} runs · ${h.streak || 0} streak · $${(h.avgCostUsd || 0).toFixed(3)}/run">${pct}% ok</span>`
        : "";
    return (
      `<div class="botCard${b.id === selectedId && !editing && !routinesOpen ? " on" : ""}${high ? " highUsage" : ""}${unread ? " unread" : ""}" data-bt="pick" data-id="${esc(b.id)}">` +
      `<div class="botCardTop">` +
      `<div class="bcName">${unread ? `<span class="botUnreadDot" title="Unread messages"></span>` : ""}${b.pinned ? "📌 " : ""}${esc(b.name)}</div>` +
      `<button type="button" class="botGearBtn" data-bt="editId" data-id="${esc(b.id)}" title="Bot settings" aria-label="Settings for ${esc(b.name)}">⚙</button>` +
      `</div>` +
      `<div class="bcMeta">` +
      (b.folder ? `<span class="botHealthTag">${esc(b.folder)}</span>` : "") +
      (s ? `<span>⏰ ${esc(cronLabel(s.cron))}</span>` : "") +
      `<span class="botUsageTag${high ? " high" : ""}">${high ? "⚠ " : ""}${esc(formatBotUsage(u))}</span>` +
      (botCapRemainingLabel(b, b.monthSpendUsd ?? u.costUsd)
        ? `<span class="botCapTag" data-bt-cap>${esc(botCapRemainingLabel(b, b.monthSpendUsd ?? u.costUsd))}</span>`
        : "") +
      healthTag +
      `</div></div>`
    );
  }

  /** The rail: its header with the settings cog, the Chat / Schedule tabs, and the list for the tab showing. */
  function renderRail() {
    const unreadCount = bots.filter((b) => hasBotUnread(b, usageFor(b), lastSeenMap, selectedId)).length;
    const sortOpts = BOT_SORT_OPTIONS.map(
      (o) => `<option value="${o.value}"${sortBy === o.value ? " selected" : ""}>${esc(o.label)}</option>`,
    ).join("");
    const visible = unreadOnly
      ? bots.filter((b) => hasBotUnread(b, usageFor(b), lastSeenMap, selectedId))
      : bots;
    const chatbots = visible.filter((b) => railTabForBot(Boolean(schedFor(b.id))) === "chat");
    const schedBots = visible.filter((b) => railTabForBot(Boolean(schedFor(b.id))) === "schedule");
    const onChat = railTab === "chat";
    const shown = sortBotsList(onChat ? chatbots : schedBots, { sortBy, getUsage: usageFor });
    const emptyText = onChat
      ? unreadOnly ? "No unread chatbots." : "No chatbots yet — tap <b>+</b> to start one."
      : unreadOnly ? "No unread scheduled bots." : "No scheduled bots yet — tap <b>+</b> to create one.";
    const hasFolders = shown.some((b) => Boolean(String(b.folder || "").trim()));
    let cards = `<p class="hint" style="margin:4px 0 6px">${emptyText}</p>`;
    if (shown.length) {
      if (!hasFolders) {
        cards = shown.map(renderCard).join("");
      } else {
        const groups = new Map();
        for (const b of shown) {
          const key = String(b.folder || "").trim() || "General";
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push(b);
        }
        cards = Array.from(groups.entries())
          .map(
            ([folder, list]) =>
              `<div class="botsProjectGroup" data-project="${esc(folder)}">` +
              `<div class="botsProjectHead hint" style="margin:8px 0 4px;font-weight:600">📁 ${esc(folder)} (${list.length})</div>` +
              list.map(renderCard).join("") +
              `</div>`,
          )
          .join("");
      }
    }
    const counts = { chat: chatbots.length, schedule: schedBots.length };
    const tabs = RAIL_TABS.map(
      (t) =>
        `<button type="button" role="tab" class="botsRailTab${railTab === t.id ? " on" : ""}" aria-selected="${railTab === t.id}"` +
        ` data-bt="railTab" data-tab="${t.id}">${t.label}<span class="botsRailCount">${counts[t.id]}</span></button>`,
    ).join("");
    const menu = railMenuOpen
      ? `<div class="botsRailBackdrop" data-bt="closeRailMenu">` +
        `<div class="botsRailSheet" role="dialog" aria-label="Bots settings">` +
        `<div class="uxSheetHead">` +
        `<span class="uxHeadSpacer" aria-hidden="true"></span>` +
        `<div class="uxSheetTitleWrap"><h3 class="uxSheetTitle">🤖 Bots Menu</h3>` +
        `<div class="uxSheetSub">Display, tools &amp; automation</div></div>` +
        `<button type="button" class="uxHeadBtn" data-bt="closeRailMenu" aria-label="Close">✕</button>` +
        `</div>` +
        `<div class="uxGroupHead">Display</div>` +
        `<div class="bfCard"><div class="botsRailMenuLabel">↕️ List &amp; chat density</div>${botsDensitySwitchHtml(density)}</div>` +
        `<div class="uxGroupHead">Manage</div>` +
        `<div class="botsRailList">` +
        `<button type="button" class="opt setRow uxMenuRow botsRailCard" data-bt="gallery"><span class="uxMenuIcon" aria-hidden="true">🏛️</span><span class="uxMenuMain"><span class="lbl">Bot gallery</span><span class="uxMenuHint">Browse &amp; install curated bot presets</span></span><span class="uxMenuChev" aria-hidden="true">›</span></button>` +
        `<button type="button" class="opt setRow uxMenuRow botsRailCard" data-bt="routines"><span class="uxMenuIcon" aria-hidden="true">⏰</span><span class="uxMenuMain"><span class="lbl">Routines</span><span class="uxMenuHint">Schedules, page watches &amp; GitHub triggers</span></span><span class="uxMenuChev" aria-hidden="true">›</span></button>` +
        `<button type="button" class="opt setRow uxMenuRow botsRailCard" data-bt="ledger"><span class="uxMenuIcon" aria-hidden="true">📋</span><span class="uxMenuMain"><span class="lbl">Team ledger</span><span class="uxMenuHint">Active PM assignments &amp; worker audit</span></span><span class="uxMenuChev" aria-hidden="true">›</span></button>` +
        `<button type="button" class="opt setRow uxMenuRow botsRailCard" data-bt="digest"><span class="uxMenuIcon" aria-hidden="true">📰</span><span class="uxMenuMain"><span class="lbl">Chief of Staff digest</span><span class="uxMenuHint">Cross-bot summary &amp; top priorities</span></span><span class="uxMenuChev" aria-hidden="true">›</span></button>` +
        `<button type="button" class="opt setRow uxMenuRow botsRailCard" data-bt="import"><span class="uxMenuIcon" aria-hidden="true">📥</span><span class="uxMenuMain"><span class="lbl">Import bot</span><span class="uxMenuHint">Load a bot JSON or share link</span></span><span class="uxMenuChev" aria-hidden="true">›</span></button>` +
        `</div></div></div>`
      : "";
    return (
      `<aside class="botsRail" aria-label="Bots list">` +
      `<div class="botsRailHead"><h3>Bots</h3>` +
      `<div style="display:flex;align-items:center;gap:4px">` +
      `<button type="button" class="botsBtn" data-bt="searchThreads" aria-label="Search bot threads" title="Search all threads & bots">🔍</button>` +
      `<div class="botsRailMenuWrap">` +
      `<button type="button" class="botsBtn botsRailGear${railMenuOpen ? " on" : ""}" data-bt="railMenu"` +
      ` aria-expanded="${railMenuOpen}" aria-label="Bots settings" title="Bots settings">⚙</button>${menu}</div></div></div>` +
      `<div class="botsRailTabs" role="tablist" aria-label="Bot types">${tabs}</div>` +
      `<div class="botsControls">` +
      `<select id="botsSortSel" class="botsSortSel" aria-label="Sort bots">${sortOpts}</select>` +
      `<button type="button" class="botsUnreadBtn${unreadOnly ? " on" : ""}" data-bt="toggleUnread" title="Filter by unread messages">Unread${unreadCount ? ` (${unreadCount})` : ""}</button>` +
      `</div>` +
      `<div class="botsSecHead"><span>${onChat ? "Chatbots" : "Scheduled Bots"}</span>` +
      `<button type="button" class="botsPlusBtn" data-bt="${onChat ? "newChat" : "newSched"}"` +
      ` title="${onChat ? "New chatbot (auto-routing)" : "New scheduled bot (auto-routing)"}"` +
      ` aria-label="${onChat ? "New chatbot" : "New scheduled bot"}">+</button></div>` +
      `<div class="botsList">${cards}</div>` +
      `</aside>`
    );
  }

  /** Redraws only the rail, so a tab, the cog menu or the density switch does not disturb the open bot or its draft. */
  function paintRail() {
    const old = rootEl.querySelector(".botsRail");
    if (old) old.outerHTML = renderRail();
    else render();
  }

  /** Sets the two column widths on the view, where the CSS reads them. */
  function applyWidths() {
    rootEl.style.setProperty("--botsRailW", `${railWidth}px`);
    rootEl.style.setProperty("--botsFilesW", `${filesWidth}px`);
  }

  /** Puts the rail on the tab the open bot belongs to, so the bot is in view. */
  function showTabFor(botId) {
    railTab = railTabForBot(Boolean(schedFor(botId)));
    try {
      localStorage.setItem("iris.botsRailTab", railTab);
    } catch {
      /* ignore */
    }
  }

  function render() {
    rootEl.classList.toggle("mobile-detail", mobileView === "detail");
    rootEl.classList.toggle("mobile-list", mobileView !== "detail");
    rootEl.dataset.density = density;
    applyWidths();
    const rail = renderRail();
    const handle = (which) =>
      `<div class="botsResize" data-resize="${which}" role="separator" aria-orientation="vertical"` +
      ` aria-label="${which === "rail" ? "Resize the bot list" : "Resize local files"}" title="Drag to resize"></div>`;
    const existingOverlay = rootEl.querySelector(".botsVoiceOverlay");
    const files = renderFilesCol();
    rootEl.innerHTML =
      `${rail}${handle("rail")}<section class="botsMain">${renderMain()}</section>` +
      (files ? `${handle("files")}${files}` : "");
    hydrateRichMedia(rootEl);
    hydrateOpenUIIslands(rootEl, {
      onAction: (verb, payload) => actions.onOpenUIAction?.(verb, payload),
    });
    for (const msgEl of rootEl.querySelectorAll(".botMsg[data-idx]")) {
      bindLongPressCopy(msgEl, {
        getText: () => (threads.get(selectedId) || [])[Number(msgEl.dataset.idx)]?.text || "",
        onCopied: (ok) => {
          const btn = msgEl.querySelector('[data-bt="copy"]');
          if (!btn || !ok) return;
          btn.textContent = "✓";
          setTimeout(() => {
            if (btn.isConnected) btn.textContent = "📋";
          }, 2500);
        },
      });
    }
    if (existingOverlay) rootEl.appendChild(existingOverlay);
    const threadEl = rootEl.querySelector("#botsThreadBody");
    const unreadBtn = rootEl.querySelector("#botToUnread");
    if (threadEl) {
      threadEl.scrollTop = threadEl.scrollHeight;
      if (unreadBtn) {
        bindJumpUnread(threadEl, unreadBtn, ".botMsg", {
          onLineSeen: () => {
            if (selectedId) markSeen(selectedId, Date.now());
          },
        });
      }
    }
  }

  rootEl.addEventListener("touchstart", (ev) => {
    const t = ev.touches?.[0];
    if (!t) return;
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  }, { passive: true });

  rootEl.addEventListener("touchend", (ev) => {
    if (mobileView !== "detail" || voiceOverlay.isOpen()) return;
    const t = ev.changedTouches?.[0];
    if (!t) return;
    const dx = t.clientX - touchStartX;
    const dy = Math.abs(t.clientY - touchStartY);
    if (touchStartX < 42 && dx > 72 && dy < 55) {
      editing = null;
      moreOpen = false;
      mobileView = "list";
      render();
    }
  }, { passive: true });

  rootEl.addEventListener("change", (ev) => {
    if (ev.target.id === "botsSortSel") {
      sortBy = ev.target.value || "recent";
      try {
        localStorage.setItem("iris.botsSort", sortBy);
      } catch {
        /* ignore */
      }
      paintRail();
      return;
    }
    if (ev.target.id === "btSkillsAll") {
      const on = ev.target.checked;
      const chips = [...rootEl.querySelectorAll("[data-bt-skill]")];
      chips.forEach((x) => {
        x.checked = on;
      });
      const count = rootEl.querySelector("#btSkillsCount");
      if (count) count.textContent = `${on ? chips.length : 0} / ${chips.length}`;
      return;
    }
    if (ev.target.hasAttribute?.("data-bt-skill")) {
      // One chip changed by hand: the switch reads on only when every chip is on.
      const chips = [...rootEl.querySelectorAll("[data-bt-skill]")];
      const checkedCount = chips.filter((x) => x.checked).length;
      const all = rootEl.querySelector("#btSkillsAll");
      if (all) all.checked = chips.length > 0 && checkedCount === chips.length;
      const count = rootEl.querySelector("#btSkillsCount");
      if (count) count.textContent = `${checkedCount} / ${chips.length}`;
      return;
    }
    if (ev.target.hasAttribute?.("data-bt-repo")) {
      const boxes = [...rootEl.querySelectorAll("[data-bt-repo]")];
      const checkedCount = boxes.filter((x) => x.checked).length;
      const count = rootEl.querySelector("#btRepoCount");
      if (count) count.textContent = `${checkedCount === boxes.length ? "All" : checkedCount} / ${boxes.length}`;
      return;
    }
    if (ev.target.id === "btMode") {
      syncRepoPickWrap(rootEl);
      return;
    }
    if (ev.target.id === "btPreset") {
      const wrap = rootEl.querySelector("#btCustomWrap");
      if (wrap) wrap.hidden = ev.target.value !== "__custom__";
      const picker = rootEl.querySelector("#btPicker");
      if (picker) {
        picker.hidden = ev.target.value !== "__picker__";
        syncSchedulePicker(picker);
      }
    }
    if (ev.target.id === "rtKind") {
      for (const block of rootEl.querySelectorAll("[data-rt-kind]")) {
        block.hidden = block.dataset.rtKind !== ev.target.value;
      }
    }
    if (ev.target.id === "rtCron") {
      const wrap = rootEl.querySelector("#rtCustomWrap");
      if (wrap) wrap.hidden = ev.target.value !== "__custom__";
      const picker = rootEl.querySelector("#rtPicker");
      if (picker) {
        picker.hidden = ev.target.value !== "__picker__";
        syncSchedulePicker(picker);
      }
    }
    const pickerRoot = ev.target.closest?.("[data-sp-root]");
    if (pickerRoot) syncSchedulePicker(pickerRoot);
    if (ev.target.id === "botsImgFile") addPicture(ev.target);
    if (ev.target.id === "botsDocFile") void addDocFile(ev.target);
  });

  rootEl.addEventListener("submit", (ev) => {
    if (ev.target.id === "routineForm") {
      ev.preventDefault();
      const parsed = routineInputFromForm(Object.fromEntries(new FormData(ev.target)));
      if (parsed.error) {
        actions.onNotice(parsed.error, true);
        return;
      }
      actions.onSaveRoutine(parsed.routine);
      routineEditing = null;
      render();
      return;
    }
    if (ev.target.id !== "botsCompForm") return;
    ev.preventDefault();
    const inp = rootEl.querySelector("#botsCompInput");
    const text = inp?.value.trim();
    if ((!text && !pendingPictures.length && !pendingFiles.length) || !selectedId) return;
    inp.value = "";
    fitBotsComposer(inp);
    const images = pendingPictures.map(({ data, name, type }) => ({ data, name, type }));
    const files = pendingFiles.slice();
    pendingPictures = [];
    pendingFiles = [];
    paintPictures();
    if (text) maybeAutoNameBot(selectedId, text);
    markSeen(selectedId, Date.now());
    const vars = extractTemplateVars(text);
    if (vars.length) {
      const fields = vars
        .map(
          (v) =>
            `<label style="display:block;margin:8px 0">${esc(v)}<input type="text" data-tpl-var="${esc(v)}" placeholder="Value for ${esc(v)}" style="width:100%;margin-top:4px;padding:6px 8px"></label>`,
        )
        .join("");
      openSheet(
        `<h3>Fill template variables</h3>${fields}` +
          `<div style="display:flex;gap:8px;margin-top:10px">` +
          `<button type="button" class="opt" data-tpl-go="1">Send</button>` +
          `<button type="button" class="opt" data-tpl-cancel="1">Cancel</button></div>`,
      );
      const sheet = document.getElementById("sheet");
      const onTpl = (tev) => {
        const b = tev.target.closest?.("[data-tpl-go],[data-tpl-cancel]");
        if (!b) return;
        sheet?.removeEventListener("click", onTpl);
        if (b.getAttribute("data-tpl-go")) {
          const vals = {};
          for (const inp2 of sheet.querySelectorAll("[data-tpl-var]")) {
            vals[inp2.getAttribute("data-tpl-var")] = inp2.value;
          }
          closeSheet();
          actions.onRunBot(selectedId, fillTemplateVars(text, vals), images, undefined, tempMode, {
            files,
            sourcesOnly: sourcesOnlyMode,
            deepResearch: deepResearchMode,
          });
        } else {
          closeSheet();
        }
      };
      sheet?.addEventListener("click", onTpl);
      return;
    }
    actions.onRunBot(selectedId, text || "Analyse the attached files.", images, undefined, tempMode, {
      files,
      sourcesOnly: sourcesOnlyMode,
      deepResearch: deepResearchMode,
    });
  });

  // Enter sends. Shift+Enter starts a new line, and so does Enter on a touch screen, where Send is the button.
  rootEl.addEventListener("keydown", (ev) => {
    if (ev.target.id !== "botsCompInput") return;
    const touch = window.matchMedia?.("(pointer: coarse)").matches === true;
    if (composerKeyAction(ev, { touch }) !== "send") return;
    ev.preventDefault();
    ev.target.form?.requestSubmit();
  });

  rootEl.addEventListener("input", (ev) => {
    if (ev.target.id === "botsCompInput") fitBotsComposer(ev.target);
  });

  rootEl.addEventListener("click", (ev) => {
    const link = ev.target.closest("a.botLink");
    if (link && link.href && typeof window.__TAURI_INTERNALS__?.invoke === "function") {
      ev.preventDefault();
      window.__TAURI_INTERNALS__
        .invoke("open_chat_url", { url: link.href })
        .catch(() => actions.onNotice?.("Could not open link.", true));
      return;
    }
    const ledgerBtn = ev.target.closest?.("[data-ledger-act]");
    if (ledgerBtn) {
      const lAct = ledgerBtn.getAttribute("data-ledger-act");
      const lId = ledgerBtn.getAttribute("data-id");
      if (lAct && lId) actions.onLedgerAction?.(lAct, lId);
      return;
    }
    const el = ev.target.closest("[data-bt]");
    // A tap outside the Bots settings menu closes it.
    if (railMenuOpen && !ev.target.closest(".botsRailSheet") && !ev.target.closest(".botsRailGear")) {
      railMenuOpen = false;
      paintRail();
      if (!el || el.dataset.bt === "railMenu" || el.dataset.bt === "closeRailMenu") return;
    }
    if (!el) return;
    const act = el.dataset.bt;
    // The ＋ button opens and closes the extras tray. Using one of its items closes it, before the item acts.
    if (act === "extras") {
      extrasOpen = !extrasOpen;
      syncExtras();
      return;
    }
    if (EXTRAS_ITEMS.has(act)) {
      extrasOpen = false;
      syncExtras();
    }
    // Opening a bot, a template or the bot form leaves the Routines panel.
    if (["pick", "new", "newChat", "newSched", "tpl", "edit", "editId"].includes(act)) routinesOpen = false;
    if (act === "repoAll" || act === "repoNone") {
      // Select all / Select none over the repo checkboxes of the open bot form.
      const boxes = [...rootEl.querySelectorAll("[data-bt-repo]")];
      boxes.forEach((x) => {
        x.checked = act === "repoAll";
      });
      const count = rootEl.querySelector("#btRepoCount");
      if (count) count.textContent = `${act === "repoAll" ? "All" : 0} / ${boxes.length}`;
      return;
    }
    if (act === "closeRailMenu") {
      railMenuOpen = false;
      paintRail();
      return;
    }
    if (act === "railMenu") {
      railMenuOpen = !railMenuOpen;
      paintRail();
    } else if (act === "railTab") {
      railTab = normalizeRailTab(el.dataset.tab);
      try {
        localStorage.setItem("iris.botsRailTab", railTab);
      } catch {
        /* ignore */
      }
      paintRail();
    } else if (act === "tier") {
      const next = toggleTier(disabledTiers, el.dataset.tier);
      if (next.join() !== disabledTiers.join()) {
        disabledTiers = next;
        actions.onTiers?.(next);
        paintTiers();
      }
    } else if (act === "back") {
      moreOpen = false;
      mobileView = "list";
      render();
    } else if (act === "more") {
      moreOpen = true;
      render();
    } else if (act === "closeMore") {
      if (ev.target === el || el.tagName === "BUTTON") {
        moreOpen = false;
        render();
      }
    } else if (act === "toggleUnread") {
      unreadOnly = !unreadOnly;
      render();
    } else if (act === "pick") {
      editing = null;
      moreOpen = false;
      selectedId = el.dataset.id;
      showTabFor(selectedId);
      if (!prevSeenByBot.has(selectedId)) prevSeenByBot.set(selectedId, Number(lastSeenMap[selectedId] || 0));
      markSeen(selectedId, Date.now());
      mobileView = "detail";
      actions.onSelectBot(selectedId);
      render();
    } else if (act === "newChat" || act === "newSched") {
      moreOpen = false;
      editing = null;
      railTab = act === "newSched" ? "schedule" : "chat";
      pendingSelectNew = true;
      mobileView = "detail";
      actions.onSaveBotWithSchedule(defaultNewBotBundle(act === "newSched" ? "schedule" : "chat", bots));
      render();
    } else if (act === "new") {
      moreOpen = false;
      editing = { isNew: true, bot: { name: "", systemPrompt: "", mode: "chat", model: "" }, sched: null };
      mobileView = "detail";
      render();
    } else if (act === "editId") {
      const bot = bots.find((b) => b.id === el.dataset.id);
      if (!bot) return;
      selectedId = bot.id;
      moreOpen = false;
      editing = { isNew: false, bot: { ...bot }, sched: schedFor(bot.id) ? { ...schedFor(bot.id) } : null };
      mobileView = "detail";
      render();
    } else if (act === "tpl") {
      const t = BOT_TEMPLATES[Number(el.dataset.i)];
      if (!t) return;
      moreOpen = false;
      editing = {
        isNew: true,
        bot: { name: t.name, systemPrompt: t.systemPrompt, mode: t.mode, model: "" },
        sched: t.cron ? { cron: t.cron, prompt: t.prompt, notifyOn: "always" } : null,
      };
      mobileView = "detail";
      render();
    } else if (act === "edit") {
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      moreOpen = false;
      editing = { isNew: false, bot: { ...bot }, sched: schedFor(bot.id) ? { ...schedFor(bot.id) } : null };
      mobileView = "detail";
      render();
    } else if (act === "raiseCap") {
      const bot = bots.find((b) => b.id === (el.dataset.id || selectedId));
      if (!bot) return;
      selectedId = bot.id;
      moreOpen = false;
      editing = { isNew: false, bot: { ...bot }, sched: schedFor(bot.id) ? { ...schedFor(bot.id) } : null };
      mobileView = "detail";
      render();
      rootEl.querySelector("#btMonthlyCap")?.focus?.();
    } else if (act === "ledger") {
      editing = null;
      routinesOpen = false;
      digestOpen = false;
      railMenuOpen = false;
      ledgerOpen = true;
      mobileView = "detail";
      actions.onLedgerList?.();
      render();
    } else if (act === "closeLedger") {
      ledgerOpen = false;
      render();
    } else if (act === "digest") {
      editing = null;
      routinesOpen = false;
      ledgerOpen = false;
      railMenuOpen = false;
      digestOpen = true;
      digestLoading = true;
      mobileView = "detail";
      actions.onDigestLoad?.();
      render();
    } else if (act === "refreshDigest") {
      digestLoading = true;
      actions.onDigestLoad?.();
      render();
    } else if (act === "closeDigest") {
      digestOpen = false;
      render();
    } else if (act === "steer") {
      const inp = rootEl.querySelector("#botsCompInput");
      const text = inp?.value.trim();
      if (!text || !selectedId) {
        actions.onNotice?.("Type a steering note first.", true);
        return;
      }
      inp.value = "";
      fitBotsComposer(inp);
      actions.onSteerBot?.(selectedId, text);
    } else if (act === "routines") {
      editing = null;
      railMenuOpen = false;
      routinesOpen = true;
      routineEditing = null;
      mobileView = "detail";
      render();
    } else if (act === "routinesBack") {
      routinesOpen = false;
      routineEditing = null;
      mobileView = "list";
      render();
    } else if (act === "routineNew") {
      routineEditing = null;
      render();
    } else if (act === "routineEdit") {
      routineEditing = routines.find((r) => r.id === el.dataset.id) || null;
      render();
    } else if (act === "routineRun") {
      actions.onRunRoutine(el.dataset.id);
    } else if (act === "routineDel") {
      if (routineEditing?.id === el.dataset.id) routineEditing = null;
      actions.onDeleteRoutine(el.dataset.id);
      render();
    } else if (act === "connectors") {
      actions.onMcpInspect?.();
    } else if (act === "projectChecks") {
      actions.onProjectChecks?.();
    } else if (act === "cancel") {
      editing = null;
      if (!bots.length) mobileView = "list";
      render();
    } else if (act === "save") {
      const name = rootEl.querySelector("#btName")?.value.trim();
      const systemPrompt = rootEl.querySelector("#btSys")?.value.trim();
      if (!name || !systemPrompt) {
        actions.onNotice?.("Give the bot a name and instructions before you save.", true);
        return;
      }
      const model = rootEl.querySelector("#btModel")?.value || undefined;
      const mode = rootEl.querySelector("#btMode")?.value === "repo" ? "repo" : "chat";
      const preset = rootEl.querySelector("#btPreset")?.value || "";
      const cron =
        preset === "__custom__"
          ? rootEl.querySelector("#btCron")?.value.trim()
          : preset === "__picker__"
            ? rootEl.querySelector("#btPickedCron")?.value.trim()
            : preset;
      const taskPrompt = rootEl.querySelector("#btTask")?.value.trim() || `Run ${name}`;
      const rawNotify = rootEl.querySelector("#btNotify")?.value;
      const notifyOn = rawNotify === "error" || rawNotify === "change" ? rawNotify : "always";
      const approval = rootEl.querySelector("#btApproval")?.value || "ask";
      const replyTier = rootEl.querySelector("#btTier")?.value || "balanced";
      const webSearch = rootEl.querySelector("#btWeb")?.value !== "off";
      const searchFocus = rootEl.querySelector("#btSearchFocus")?.value || "web";
      const folder = rootEl.querySelector("#btFolder")?.value.trim() || "";
      const profile = rootEl.querySelector("#btProfile")?.value || "research";
      const skills = readSkillChoices(rootEl, editing.bot?.skills);
      const repoName = mode === "repo" ? rootEl.querySelector("#btRepo")?.value || "" : "";
      // The repos a bot may reach. Null when every repo is ticked.
      const repoAccess = readRepoAccess(rootEl, editing.bot?.repoAccess);
      // A Repo Agent with every repo ticked and none pinned reaches every repo. Any other Repo Agent is locked to the repo chosen in Iris.
      const repoScope = repoScopeForSave({ mode, repoName, repoAccess });
      // Only a Repo Agent can edit other repos, and only when the owner turned the switch on.
      const editOtherRepos = mode === "repo" && Boolean(rootEl.querySelector("#btEditOther")?.checked);
      // A scheduled run on cloud (BUILD_PLAN #27): the switch rides with the schedule. Off unless ticked.
      const runOnCloud = Boolean(rootEl.querySelector("#btRunOnCloud")?.checked);
      const localOnly = Boolean(rootEl.querySelector("#btLocalOnly")?.checked);
      const primary = Boolean(rootEl.querySelector("#btPrimary")?.checked);
      const pinned = Boolean(rootEl.querySelector("#btPinned")?.checked);
      const isOrchestrator = Boolean(rootEl.querySelector("#btOrchestrator")?.checked);
      const openui = Boolean(rootEl.querySelector("#btOpenUI")?.checked);
      const rawCap = rootEl.querySelector("#btMonthlyCap")?.value?.trim();
      const monthlyCapUsd = parseMonthlyCapInput(rawCap);
      const remit = readJobDescription(rootEl);
      const timezone = rootEl.querySelector("#btTimezone")?.value?.trim() || undefined;
      const rawRetries = rootEl.querySelector("#btMaxRetries")?.value?.trim();
      const maxRetries = rawRetries !== "" && rawRetries != null ? Number(rawRetries) : undefined;
      const rawTimeout = rootEl.querySelector("#btTimeoutSec")?.value?.trim();
      const timeoutSec = rawTimeout ? Number(rawTimeout) : undefined;
      const priority = rootEl.querySelector("#btPriority")?.value || "normal";
      const bundle = botSaveBundle({
        id: editing.isNew ? undefined : editing.bot.id,
        form: {
          name,
          systemPrompt,
          mode,
          model,
          approval,
          replyTier,
          webSearch,
          searchFocus,
          folder: folder || undefined,
          pinned,
          localOnly,
          primary,
          isOrchestrator,
          openui,
          ...(monthlyCapUsd !== undefined ? { monthlyCapUsd } : {}),
          ...(remit ? { remit } : {}),
          profile,
          skills,
          repoScope,
          repoName,
          repoAccess,
          editOtherRepos,
        },
        sched: editing.sched
          ? {
              ...editing.sched,
              ...(timezone ? { timezone } : {}),
              ...(Number.isFinite(maxRetries) ? { maxRetries } : {}),
              ...(Number.isFinite(timeoutSec) ? { timeoutSec } : {}),
              priority,
            }
          : null,
        cron,
        taskPrompt,
        notifyOn,
        runOnCloud,
      });
      editing = null;
      actions.onSaveBotWithSchedule(bundle);
      render();
    } else if (act === "runNow") {
      moreOpen = false;
      const s = schedFor(selectedId);
      if (s) actions.onRunSchedule(s.id);
      render();
    } else if (act === "del") {
      moreOpen = false;
      if (!selectedId) return;
      const bot = bots.find((b) => b.id === selectedId);
      if (typeof window.confirm === "function" && !window.confirm(`Delete "${bot?.name || selectedId}"?`)) return;
      const s = schedFor(selectedId);
      actions.onDeleteBot(selectedId, s?.id || null);
      selectedId = null;
      mobileView = "list";
      render();
    } else if (act === "delEditing") {
      const targetId = el.dataset.id || editing?.bot?.id;
      if (!targetId) return;
      const bot = bots.find((b) => b.id === targetId);
      if (typeof window.confirm === "function" && !window.confirm(`Delete "${bot?.name || targetId}"?`)) return;
      const s = schedFor(targetId);
      editing = null;
      if (selectedId === targetId) {
        selectedId = null;
        mobileView = "list";
      }
      actions.onDeleteBot(targetId, s?.id || null);
      render();
    } else if (act === "shareLink") {
      moreOpen = false;
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      const link = encodeBotShareLink(bot, schedFor(bot.id), globalThis.location?.href || "");
      void copyText(link).then((ok) => {
        actions.onNotice?.(ok ? "Shareable bot link copied ✓" : link, false);
      });
      render();
    } else if (act === "gallery") {
      railMenuOpen = false;
      render();
      const openGallery = (cat = "All") => {
        const body = openSheet(renderBotGalleryHtml(cat), { key: "bot-gallery", redraw: () => openGallery(cat) });
        body?.querySelector("[data-gal-close]")?.addEventListener("click", () => closeSheet());
        body?.querySelectorAll("[data-gal-cat]").forEach((btn) =>
          btn.addEventListener("click", () => openGallery(btn.dataset.galCat || "All")),
        );
        body?.querySelectorAll("[data-gal-add]").forEach((btn) =>
          btn.addEventListener("click", () => {
            const tpl = COMMUNITY_BOT_GALLERY.find((g) => g.id === btn.dataset.galAdd);
            if (!tpl) return;
            closeSheet();
            actions.onSaveBotWithSchedule?.({
              bot: {
                name: tpl.name,
                systemPrompt: tpl.systemPrompt,
                mode: tpl.mode,
                searchFocus: tpl.searchFocus,
                folder: tpl.folder,
                tier: "auto",
              },
              schedule: null,
            });
            actions.onNotice?.(`Added "${tpl.name}" from gallery ✓`, false);
          }),
        );
      };
      openGallery("All");
    } else if (act === "export") {
      moreOpen = false;
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      const payload = JSON.stringify({ bot, schedule: schedFor(bot.id) }, null, 2);
      const filename = exportFileName(`${bot.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.iris-bot.json`);
      const isTauri = Boolean(
        window.__TAURI__ ||
          window.__TAURI_INTERNALS__ ||
          window.location?.hostname === "tauri.localhost" ||
          window.location?.protocol === "tauri:",
      );
      if (isTauri && typeof window.__TAURI_INTERNALS__?.invoke === "function") {
        const bytes = new TextEncoder().encode(payload);
        let bin = "";
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        void window.__TAURI_INTERNALS__.invoke("save_file_dialog", { filename, base64: btoa(bin) });
      } else if (isTauri && typeof actions.onSaveLocalDocument === "function") {
        const bytes = new TextEncoder().encode(payload);
        let bin = "";
        for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
        actions.onSaveLocalDocument({ filename, mime: "application/json", base64: btoa(bin) });
      } else {
        const blob = new Blob([payload], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
      }
      render();
    } else if (act === "import") {
      railMenuOpen = false;
      paintRail();
      const inp = document.createElement("input");
      inp.type = "file";
      inp.accept = "application/json,.json";
      inp.onchange = async () => {
        const f = inp.files?.[0];
        if (!f) return;
        try {
          const data = JSON.parse(await f.text());
          const b = data.bot || data;
          if (!b?.name || !b?.systemPrompt) return;
          actions.onSaveBotWithSchedule(
            botSaveBundle({
              form: {
                ...b,
                name: b.name,
                systemPrompt: b.systemPrompt,
                mode: b.mode === "repo" ? "repo" : "chat",
                model: b.model,
              },
              cron: data.schedule?.cron || "",
              taskPrompt: data.schedule?.prompt || `Run ${b.name}`,
              notifyOn: data.schedule?.notifyOn || "always",
            }),
          );
        } catch {
          /* ignore invalid json */
        }
      };
      inp.click();
    } else if (act === "density") {
      // Only the rail repaints, and the view's density attribute changes in place, so the open bot keeps its draft.
      density = saveBotsDensity(el.dataset.density, densityStorage());
      rootEl.dataset.density = density;
      // The menu closes after a pick, so it never sits over the tabs.
      railMenuOpen = false;
      paintRail();
    } else if (act === "voice") {
      moreOpen = false;
      voiceMode = !voiceMode;
      if (!voiceMode) stopSpeaking();
      render();
    } else if (act === "call") {
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      moreOpen = false;
      voiceMode = true;
      voiceOverlay.open(bot.name);
    } else if (act === "share") {
      const entry = (threads.get(selectedId) || [])[Number(el.dataset.idx)];
      const msgEl = el.closest(".botMsg");
      const text = sharedText(entry?.text, globalThis.getSelection?.(), msgEl);
      if (text) actions.onShareToChat?.(text);
    } else if (act === "doc") {
      actions.onSaveDocument?.({ botId: el.dataset.bot, id: el.dataset.doc });
    } else if (act === "img") {
      if (!el.src) return;
      openImagePreview({
        src: el.src,
        alt: el.alt || "",
        caption: el.alt || "",
        onSave: el.dataset.doc
          ? () => actions.onSaveDocument?.({ botId: el.dataset.bot, id: el.dataset.doc })
          : null,
      });
    } else if (act === "copy") {
      const entry = (threads.get(selectedId) || [])[Number(el.dataset.idx)];
      if (entry?.text) {
        void copyText(entry.text).then((ok) => {
          if (!ok) return;
          el.textContent = "✓";
          setTimeout(() => {
            if (el.isConnected) el.textContent = "📋";
          }, 2500);
        });
      }
    } else if (act === "exportReply") {
      const bot = bots.find((b) => b.id === selectedId);
      const entry = (threads.get(selectedId) || [])[Number(el.dataset.idx)];
      if (bot && entry?.text) actions.onExportReply?.(bot, entry);
    } else if (act === "quickExport") {
      const bot = bots.find((b) => b.id === selectedId);
      const idx = Number(el.dataset.idx);
      const entry = (threads.get(selectedId) || [])[idx];
      const fmt = el.dataset.fmt || "pdf";
      const svgEl = el.closest?.(".botMsg")?.querySelector?.("svg");
      const svg = svgEl?.outerHTML || "";
      const title = deriveExportTitle(entry, bot, svg);
      if (bot && entry?.text) actions.onQuickExport?.(bot, entry, fmt, svg, title);
    } else if (act === "searchThreads") {
      actions.onSearchThreads?.();
    } else if (act === "speak") {
      const entry = (threads.get(selectedId) || [])[Number(el.dataset.idx)];
      if (entry?.text) speakText(entry.text);
    } else if (act === "regen") {
      if (busyBots.has(selectedId)) return;
      const entries = threads.get(selectedId) || [];
      const prompt = precedingUserPrompt(entries, Number(el.dataset.idx));
      if (prompt) actions.onRunBot?.(selectedId, prompt);
    } else if (act === "thumb") {
      const idx = Number(el.dataset.idx);
      const entries = threads.get(selectedId) || [];
      const entry = entries[idx];
      if (!entry) return;
      const vote = el.dataset.vote === "up" ? "up" : "down";
      const next = entry.vote === vote ? null : vote;
      entry.vote = next || undefined;
      render();
      actions.onVoteBot?.(selectedId, idx, next);
    } else if (act === "stop") {
      if (selectedId) actions.onStopBot?.(selectedId);
    } else if (act === "retryModel") {
      if (busyBots.has(selectedId)) return;
      const entries = threads.get(selectedId) || [];
      const prompt = precedingUserPrompt(entries, Number(el.dataset.idx));
      if (!prompt) return;
      const optsHtml = ladderModels
        .slice(0, 30)
        .map(
          (m) =>
            `<button type="button" class="opt" data-retry-model="${esc(m.modelId)}">` +
            `<span class="lbl">${esc(m.name)}<span class="hint">${esc(m.archetype)} · ${m.score}${m.costOutPerM != null ? ` · $${m.costOutPerM}/M` : ""}</span></span></button>`,
        )
        .join("");
      openSheet(
        `<h3>Retry with another model</h3>` +
          (optsHtml || `<p class="hint">No models loaded yet.</p>`) +
          `<button type="button" class="opt" data-retry-cancel="1">Cancel</button>`,
      );
      const sheet = document.getElementById("sheet");
      const onPick = (sev) => {
        const b = sev.target.closest?.("[data-retry-model],[data-retry-cancel]");
        if (!b) return;
        sheet?.removeEventListener("click", onPick);
        closeSheet();
        const model = b.getAttribute("data-retry-model");
        if (model) actions.onRunBot?.(selectedId, prompt, [], model);
      };
      sheet?.addEventListener("click", onPick);
    } else if (act === "editMsg") {
      const entry = (threads.get(selectedId) || [])[Number(el.dataset.idx)];
      const inp = rootEl.querySelector("#botsCompInput");
      if (entry?.role === "user" && inp) {
        inp.value = String(entry.text ?? "").replace(/\n\[\d+ images? attached\]$/, "").trim();
        fitBotsComposer(inp);
        inp.focus();
      }
    } else if (act === "exportThread") {
      const bot = bots.find((b) => b.id === selectedId);
      const entries = threads.get(selectedId) || [];
      if (!bot) return;
      moreOpen = false;
      render();
      const md = formatBotThreadMarkdown(bot, entries);
      const fname = exportFileName(`${bot.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "bot"}-thread.md`);
      const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fname;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else if (act === "exportThreadHtml") {
      const bot = bots.find((b) => b.id === selectedId);
      const entries = threads.get(selectedId) || [];
      if (!bot) return;
      moreOpen = false;
      render();
      const rows = entries
        .map(
          (e) =>
            `<article style="margin:12px 0;padding:10px;border:1px solid #cbd5e1;border-radius:8px">` +
            `<div style="font-size:12px;color:#475569;margin-bottom:4px"><strong>${esc(e.role === "user" ? "You" : bot.name)}</strong></div>` +
            `<pre style="white-space:pre-wrap;font-family:system-ui,sans-serif;margin:0">${esc(String(e.text || ""))}</pre></article>`,
        )
        .join("");
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(bot.name)}</title><style>body{font-family:system-ui,sans-serif;max-width:800px;margin:24px auto;padding:0 16px;color:#0f172a}@media print{article{break-inside:avoid}}</style></head><body><h1>${esc(bot.name)}</h1>${rows}</body></html>`;
      const fname = exportFileName(`${bot.name.toLowerCase().replace(/[^a-z0-9]+/g, "-") || "bot"}-thread.html`);
      const blob = new Blob([html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fname;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else if (act === "openGroups") {
      moreOpen = false;
      render();
      actions.onOpenGroups?.();
    } else if (act === "openPages") {
      moreOpen = false;
      render();
      actions.onOpenPages?.();
    } else if (act === "openPrompts") {
      moreOpen = false;
      render();
      actions.onOpenPrompts?.((tplText) => {
        const inp = rootEl.querySelector("#botsCompInput");
        if (inp) {
          inp.value = tplText;
          fitBotsComposer(inp);
          inp.focus();
        }
      });
    } else if (act === "openSkills") {
      moreOpen = false;
      render();
      actions.onOpenSkills?.();
    } else if (act === "openMeeting") {
      moreOpen = false;
      render();
      actions.onOpenMeeting?.();
    } else if (act === "toggleWakeWord") {
      moreOpen = false;
      render();
      actions.onToggleWakeWord?.();
    } else if (act === "toggleTemp") {
      tempMode = !tempMode;
      moreOpen = false;
      render();
    } else if (act === "togglePin") {
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      moreOpen = false;
      bot.pinned = !bot.pinned;
      render();
      actions.onSaveBotWithSchedule({ bot: { ...bot, pinned: bot.pinned }, sched: null });
    } else if (act === "branchBot") {
      if (selectedId) actions.onBranchBot?.(selectedId, Number(el.dataset.idx));
    } else if (act === "botMemory") {
      moreOpen = false;
      render();
      if (selectedId) actions.onOpenMemory?.(selectedId);
    } else if (act === "botSecrets") {
      moreOpen = false;
      render();
      if (selectedId) actions.onOpenSecrets?.(selectedId);
    } else if (act === "botKb") {
      moreOpen = false;
      render();
      if (selectedId) actions.onOpenKb?.(selectedId);
    } else if (act === "audioOverview") {
      moreOpen = false;
      render();
      const bot = bots.find((b) => b.id === selectedId);
      const entries = threads.get(selectedId) || [];
      const summary = entries
        .slice(-12)
        .map((e) => `${e.role === "user" ? "User" : bot?.name || "Bot"}: ${String(e.text || "").slice(0, 300)}`)
        .join("\n");
      if (selectedId && actions.onAudioOverview) {
        actions.onAudioOverview(selectedId, bot?.name || "Iris Briefing", summary || "No messages yet.");
      } else if (selectedId && !busyBots.has(selectedId)) {
        actions.onRunBot(
          selectedId,
          "Create a clear, engaging 2-minute Audio Overview script summarizing all sources, attached files, and key takeaways from our conversation so far. Write it for spoken listening without markdown tables or raw URLs.",
          [],
          undefined,
          false,
        );
      }
    } else if (act === "followup") {
      if (busyBots.has(selectedId)) return;
      const prompt = el.dataset.prompt || "";
      if (prompt) actions.onRunBot?.(selectedId, prompt);
    } else if (act === "mic") {
      // Like the coding chat's Dictate: update the mic pill in-place so render() never wipes #botsCompInput.
      // Only capture base + create a new stabilizer when starting (never on Stop, which would double streamed text).
      const inp0 = rootEl.querySelector("#botsCompInput");
      if (!micListening) {
        botMicBase = inp0?.value || "";
        botMicStab = createSttStabilizer();
      }
      const updateMicButton = (on) => {
        const micBtn = rootEl.querySelector('[data-bt="mic"]');
        if (!micBtn) return;
        micBtn.classList.toggle("on", on);
        micBtn.classList.toggle("live", on);
        micBtn.setAttribute("aria-pressed", String(on));
        micBtn.textContent = on ? "🎙 Listening…" : "🎙 Dictate";
      };
      const meterCtrl = createMicMeterController(rootEl.querySelector("#botsMicMeter"));
      const stab = botMicStab || createSttStabilizer();
      const ok = toggleBotMic({
        onState: (on) => {
          micListening = on;
          meterCtrl.show(on);
          if (!on) stab.reset();
          updateMicButton(on);
        },
        onLevel: (reading) => {
          meterCtrl.update(reading);
        },
        onTranscript: (text, isFinal) => {
          const inp = rootEl.querySelector("#botsCompInput");
          if (!inp) return;
          const capturedBase = botMicBase;
          const shown = isFinal ? stab.finalize(text).full : stab.push(text).full;
          inp.value = joinDictation(capturedBase, shown);
          if (isFinal) {
            const beforeValue = inp.value;
            botMicBase = inp.value;
            botMicStab = null;
            if (actions.onSttCleanup && shown.trim()) {
              const statusEl = rootEl.querySelector("#botsSttStatus");
              if (statusEl) {
                statusEl.hidden = false;
                statusEl.textContent = "Polishing transcript…";
              }
              void actions
                .onSttCleanup(shown)
                .then((res) => {
                  const curInp = rootEl.querySelector("#botsCompInput");
                  const curSt = rootEl.querySelector("#botsSttStatus");
                  if (!curInp || curInp.value !== beforeValue) {
                    if (curSt) {
                      curSt.hidden = true;
                      curSt.textContent = "";
                    }
                    return;
                  }
                  const polished = String(res?.text || "").trim();
                  if (res?.changed && polished) {
                    const nextValue = joinDictation(capturedBase, polished);
                    curInp.value = nextValue;
                    botMicBase = nextValue;
                    fitBotsComposer(curInp);
                    if (curSt) {
                      curSt.hidden = false;
                      curSt.textContent = "";
                      const lbl = document.createElement("span");
                      lbl.textContent = res.method === "llm" ? "✨ Transcript cleaned up" : "Cleaned up";
                      const undo = document.createElement("button");
                      undo.type = "button";
                      undo.className = "uxSttUndo";
                      undo.textContent = "Undo";
                      undo.addEventListener("click", () => {
                        const uInp = rootEl.querySelector("#botsCompInput");
                        if (uInp && uInp.value === nextValue) {
                          uInp.value = beforeValue;
                          botMicBase = beforeValue;
                          fitBotsComposer(uInp);
                        }
                        curSt.hidden = true;
                        curSt.textContent = "";
                      });
                      curSt.append(lbl, undo);
                      setTimeout(() => {
                        if (curSt.contains(undo)) {
                          curSt.hidden = true;
                          curSt.textContent = "";
                        }
                      }, 15000);
                    }
                    return;
                  }
                  if (curSt) {
                    curSt.hidden = true;
                    curSt.textContent = "";
                  }
                })
                .catch(() => {
                  const curSt = rootEl.querySelector("#botsSttStatus");
                  if (curSt) {
                    curSt.hidden = true;
                    curSt.textContent = "";
                  }
                });
            }
          }
          fitBotsComposer(inp);
        },
        onError: (msg) => {
          const inp = rootEl.querySelector("#botsCompInput");
          if (inp && msg) inp.placeholder = msg;
        },
      });
      if (!ok) {
        const inp = rootEl.querySelector("#botsCompInput");
        if (inp) inp.placeholder = "Voice recognition unavailable in this browser";
      }
    } else if (act === "photo") {
      rootEl.querySelector("#botsImgFile")?.click();
    } else if (act === "attachFile") {
      rootEl.querySelector("#botsDocFile")?.click();
    } else if (act === "dropPhoto") {
      pendingPictures.splice(Number(el.dataset.idx), 1);
      paintPictures();
    } else if (act === "dropFile") {
      pendingFiles.splice(Number(el.dataset.idx), 1);
      paintPictures();
    } else if (act === "toggleSourcesOnly") {
      sourcesOnlyMode = !sourcesOnlyMode;
      render();
    } else if (act === "toggleDeepResearch") {
      deepResearchMode = !deepResearchMode;
      render();
    } else if (act === "toggleKitchen") {
      kitchenOpen = !kitchenOpen;
      if (kitchenOpen) actions.onKitchenMsg?.({ type: "kitchen_state_get" });
      render();
    } else if (act === "toggleFiles") {
      moreOpen = false;
      filesDrawerOpen = !filesDrawerOpen;
      render();
    } else if (act === "refreshFiles") {
      if (selectedId) actions.onListBotFiles?.(selectedId);
    } else if (act === "openFile") {
      const f = (filesByBot.get(selectedId) || [])[Number(el.dataset.idx)];
      if (f && selectedId) actions.onOpenBotFile?.(selectedId, f);
    }
  });

  /** Redraws only the tier rows in an open bot form, so the name, prompt and other fields keep what was typed. */
  function paintTiers() {
    const box = rootEl.querySelector("#btTierBox");
    if (box) {
      const rows = box.querySelectorAll(".botTierRow");
      if (rows.length) rows.forEach((r) => r.remove());
      box.insertAdjacentHTML("beforeend", botTierRowsHtml(disabledTiers));
    }
  }

  // Dragging the handle between two columns sets its width. The width is saved when the drag ends.
  rootEl.addEventListener("pointerdown", (ev) => {
    const handle = ev.target.closest?.("[data-resize]");
    if (!handle || ev.button > 0) return;
    const which = handle.dataset.resize;
    dragState = {
      which,
      startX: ev.clientX,
      startWidth: which === "rail" ? railWidth : filesWidth,
      pointerId: ev.pointerId,
    };
    handle.classList.add("dragging");
    handle.setPointerCapture?.(ev.pointerId);
    ev.preventDefault();
  });
  rootEl.addEventListener("pointermove", (ev) => {
    if (!dragState) return;
    const bounds = dragState.which === "rail" ? RAIL_WIDTH : FILES_WIDTH;
    const width = dragWidth(
      {
        startWidth: dragState.startWidth,
        startX: dragState.startX,
        x: ev.clientX,
        // The rail's handle sits on its right edge; the files column's handle sits on its left edge.
        fromRight: dragState.which === "rail",
      },
      bounds,
    );
    if (dragState.which === "rail") railWidth = width;
    else filesWidth = width;
    applyWidths();
  });
  const endDrag = () => {
    if (!dragState) return;
    const storage = densityStorage();
    if (dragState.which === "rail") railWidth = savePaneWidth(storage, RAIL_WIDTH_KEY, railWidth, RAIL_WIDTH);
    else filesWidth = savePaneWidth(storage, FILES_WIDTH_KEY, filesWidth, FILES_WIDTH);
    rootEl.querySelectorAll(".botsResize.dragging").forEach((h) => h.classList.remove("dragging"));
    dragState = null;
  };
  rootEl.addEventListener("pointerup", endDrag);
  rootEl.addEventListener("pointercancel", endDrag);

  // Long-press (500ms) or right-click on any bot card opens Delete / Edit confirmation.
  let longPressTimer = null;
  let suppressNextCardClick = false;
  const promptBotCardAction = (card) => {
    const id = card?.dataset?.id;
    const bot = bots.find((b) => b.id === id);
    if (!id || !bot) return;
    if (typeof window.confirm === "function" && window.confirm(`Delete bot "${bot.name}"?`)) {
      const s = schedFor(id);
      if (selectedId === id) {
        selectedId = null;
        mobileView = "list";
      }
      actions.onDeleteBot(id, s?.id || null);
      render();
    }
  };
  rootEl.addEventListener("pointerdown", (ev) => {
    const card = ev.target.closest?.(".botCard[data-id]");
    if (!card || ev.target.closest?.(".botGearBtn")) return;
    clearTimeout(longPressTimer);
    longPressTimer = setTimeout(() => {
      suppressNextCardClick = true;
      promptBotCardAction(card);
    }, 520);
  });
  for (const evt of ["pointerup", "pointercancel", "pointermove"]) {
    rootEl.addEventListener(evt, () => clearTimeout(longPressTimer));
  }
  rootEl.addEventListener("contextmenu", (ev) => {
    const card = ev.target.closest?.(".botCard[data-id]");
    if (!card || ev.target.closest?.(".botGearBtn")) return;
    ev.preventDefault();
    promptBotCardAction(card);
  });
  rootEl.addEventListener(
    "click",
    (ev) => {
      if (suppressNextCardClick) {
        suppressNextCardClick = false;
        ev.stopPropagation();
      }
    },
    true,
  );

  /** System Back inside Bots. True when this press stayed in the app. */
  function consumeBack() {
    if (!rootEl.classList.contains("active")) return false;
    const step = botsBackStep({
      voiceOpen: voiceOverlay.isOpen(),
      moreOpen,
      filesOpen: filesDrawerOpen,
      routineEditing: Boolean(routineEditing),
      routinesOpen,
      editing: Boolean(editing),
      mobileView,
    });
    if (step === "none") return false;
    if (step === "close-voice") voiceOverlay.close();
    else if (step === "close-more") moreOpen = false;
    else if (step === "close-files") filesDrawerOpen = false;
    else if (step === "close-routine-edit") routineEditing = null;
    else if (step === "close-routines") {
      routinesOpen = false;
      routineEditing = null;
      mobileView = "list";
    } else if (step === "cancel-edit") {
      editing = null;
    } else if (step === "show-list") {
      moreOpen = false;
      mobileView = "list";
    }
    render();
    return true;
  }

  render();
  return {
    setBots(list, saved = null) {
      bots = Array.isArray(list) ? list : [];
      let seenDirty = false;
      for (const b of bots) {
        const key = botReadKey(b.id);
        if (!(key in readStateMap)) {
          readStateMap = markThreadRead(readStateMap, key, Number(b?.usage?.lastAt || Date.now()));
          seenDirty = true;
        }
      }
      if (seenDirty) persistSeen();
      try {
        localStorage.setItem("iris.botsCache", JSON.stringify(bots));
      } catch {
        /* ignore quota */
      }
      if (pendingSelectNew && saved?.id) {
        pendingSelectNew = false;
        selectedId = saved.id;
        showTabFor(selectedId);
        markSeen(selectedId, Date.now());
        editing = null;
        mobileView = "detail";
        actions.onSelectBot(selectedId);
      } else if (!selectedId && bots[0]) {
        const sorted = sortBotsList(bots, { sortBy, getUsage: usageFor });
        selectedId = (sorted[0] || bots[0]).id;
        showTabFor(selectedId);
        markSeen(selectedId, Date.now());
        actions.onSelectBot(selectedId);
      }
      render();
    },
    setSchedules(list) {
      schedules = Array.isArray(list) ? list : [];
      render();
    },
    setRoutines(list) {
      routines = Array.isArray(list) ? list : [];
      routinesLoaded = true;
      if (routinesOpen) render();
    },
    setLedger(rows, audit = null) {
      ledgerRows = Array.isArray(rows) ? rows : [];
      ledgerAudit = audit ?? null;
      if (ledgerOpen) render();
    },
    setDigest({ digest, items } = {}) {
      if (typeof digest === "string") digestText = digest;
      if (Array.isArray(items)) digestItems = items;
      digestLoading = false;
      if (digestOpen) render();
    },
    setVoiceLiveStatus(snap) {
      voiceOverlay.setVoiceStatus?.(snap);
    },
    setSteerPending(botId, pending) {
      if (!botId) return;
      const count = Number(pending) || 0;
      if (count > 0) steerPending.set(botId, count);
      else steerPending.delete(botId);
      if (botId === selectedId && busyBots.has(botId)) render();
    },
    setModels(list) {
      ladderModels = Array.isArray(list) ? list : [];
      render();
    },
    /** The routing tiers Auto may not use, as the coding chat holds them. A bot form shows them as they are. */
    setTiers(list) {
      disabledTiers = cleanDisabledTiers(list);
      paintTiers();
    },
    setSkills(list) {
      availableSkills = Array.isArray(list) ? list : [];
      render();
    },
    setRepos(list) {
      repoNames = Array.isArray(list) ? list.filter((n) => typeof n === "string" && n) : [];
      render();
    },
    setLive(botId, live) {
      if (live) liveByBot.set(botId, live);
      else liveByBot.delete(botId);
      if (botId !== selectedId) return;
      if (live) paintLive();
      else render();
    },
    setBusy(botId, busy) {
      if (busy) busyBots.add(botId);
      else {
        busyBots.delete(botId);
        steerPending.delete(botId);
      }
      if (botId === selectedId) voiceOverlay.setBusy(busy);
      render();
    },
    appendTempEntry(botId, entry) {
      if (!botId || !entry) return;
      const list = [...(threads.get(botId) || []), entry];
      threads.set(botId, list);
      if (botId === selectedId && !editing && !routinesOpen) render();
    },
    setThread(botId, entries, speak = false) {
      // The host stamps each entry with `at`; the view reads `ts`. A bot's reply has role "bot".
      const list = (Array.isArray(entries) ? entries : []).map((e) => ({ ...e, ts: e.ts ?? e.at }));
      threads.set(botId, list);
      for (const e of list) {
        for (const a of e.attachments || []) {
          if (typeof a?.mime === "string" && a.mime.startsWith("image/") && !docImageUrls.has(a.id) && !docImagePending.has(a.id)) {
            docImagePending.add(a.id);
            actions.onPreviewDocument?.({ botId, id: a.id });
          }
        }
      }
      if (speak && botId === selectedId) {
        markSeen(botId, Date.now());
        const last = list[list.length - 1];
        if (last?.role === "bot" && last.text) {
          if (voiceOverlay.isOpen()) voiceOverlay.onReply(last.text);
          else if (voiceMode) speakText(last.text);
        }
      }
      if (botId === selectedId) render();
    },
    setDocumentPreview(id, url) {
      docImagePending.delete(id);
      if (!url) return;
      docImageUrls.set(id, url);
      for (const img of rootEl.querySelectorAll("img.botsInlineImg[data-doc]")) {
        if (img.dataset.doc === id) img.src = url;
      }
    },
    setBotFiles(botId, files) {
      filesByBot.set(botId, Array.isArray(files) ? files : []);
      if (botId === selectedId) render();
    },
    selectBot(botId) {
      selectedId = botId;
      showTabFor(botId);
      markSeen(botId, Date.now());
      editing = null;
      routinesOpen = false;
      moreOpen = false;
      mobileView = "detail";
      actions.onSelectBot(botId);
      render();
    },
    openBotSettings(botId, field = "") {
      const bot = bots.find((b) => b.id === botId);
      if (!bot) return false;
      selectedId = bot.id;
      showTabFor(bot.id);
      moreOpen = false;
      routinesOpen = false;
      editing = { isNew: false, bot: { ...bot }, sched: schedFor(bot.id) ? { ...schedFor(bot.id) } : null };
      mobileView = "detail";
      render();
      const map = {
        approval: "#btApproval",
        mode: "#btMode",
        web: "#btWeb",
        cap: "#btMonthlyCap",
        skills: "#btSkillsField",
        profile: "#btProfile",
        repo: "#btRepoWrap",
      };
      const sel = map[String(field || "").toLowerCase()] || "#btApproval";
      setTimeout(() => {
        const target = rootEl.querySelector(sel);
        if (target) {
          target.scrollIntoView?.({ behavior: "smooth", block: "center" });
          target.focus?.();
        }
      }, 0);
      return true;
    },
    importSharedLink(raw) {
      const parsed = decodeBotShareLink(raw);
      if (!parsed?.bot) return false;
      editing = { isNew: true, bot: parsed.bot, schedule: parsed.schedule };
      routinesOpen = false;
      mobileView = "detail";
      render();
      return true;
    },
    setKitchenState(state) {
      kitchenState = state || null;
      if (kitchenOpen) render();
    },
    setKitchenNotice(text) {
      kitchenStatus = String(text || "");
      if (kitchenOpen) render();
    },
    applyReadState(remoteState) {
      const merged = mergeReadStates(readStateMap, remoteState);
      if (merged !== readStateMap) {
        readStateMap = merged;
        persistSeen();
        render();
      }
    },
    consumeBack,
    destroy() {
      clearInterval(liveTickTimer);
    },
  };
}

/**
 * Shows the repo picker, and the Edit other repos switch, only for a repo bot. A codebot is locked to the one repo it is
 * given.
 */
function syncRepoPickWrap(rootEl) {
  const repoBot = rootEl.querySelector("#btMode")?.value === "repo";
  const wrap = rootEl.querySelector("#btRepoWrap");
  if (wrap) wrap.hidden = !repoBot;
  const editOther = rootEl.querySelector("#btEditOtherWrap");
  if (editOther) editOther.hidden = !repoBot;
}
