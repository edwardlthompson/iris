/**
 * 4th tab: Bots & Schedules (multi-model assistants + automated tasks).
 * Desktop: 2-column split-pane. Mobile (<=720px): full-screen Master-Detail
 * with 1-thumb bot switcher pills, compact header + overflow sheet, and Voice Call overlay.
 */
import { speakText, stopSpeaking, toggleBotMic } from "./bot-voice.js";
import {
  BOT_TEMPLATES,
  botSaveBundle,
  cronLabel,
  escHtml as esc,
  renderBotForm,
  routineInputFromForm,
  routinesPanelHtml,
} from "./bots-tab-form.js";
import { hydrateRichMedia, liveHtml, liveLabel, messageHtml } from "./bots-thread-html.js";
import { readPhoto } from "./photo-shrink.js";
import { createVoiceOverlay } from "./bots-voice-overlay.js";
import { botsDensitySwitchHtml, densityStorage, readBotsDensity, saveBotsDensity } from "./bots-density.js";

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
  let ladderModels = [];
  let selectedId = null;
  let editing = null;
  let voiceMode = false;
  let micListening = false;
  let mobileView = "list"; // "list" | "detail"
  let moreOpen = false;
  /** Comfortable or Compact, as saved on this device. Compact is the default. */
  let density = readBotsDensity(densityStorage());
  const busyBots = new Set();
  const threads = new Map();
  /** The reply each bot is writing now, shown in its thread until it is saved. */
  const liveByBot = new Map();
  /** Pictures picked for the next message to this bot. They go with the next send, and are then cleared. */
  let pendingPictures = [];
  let touchStartX = 0;
  let touchStartY = 0;

  const schedFor = (botId) => schedules.find((s) => s.botId === botId) || null;
  const sendCurrentBotPrompt = (text) => {
    if (!text || !selectedId) return;
    actions.onRunBot(selectedId, text);
  };
  const voiceOverlay = createVoiceOverlay(rootEl, { onSend: sendCurrentBotPrompt });

  function renderQuickBar(activeId) {
    if (bots.length < 2) return "";
    return (
      `<div class="botsQuickBar" role="tablist" aria-label="Switch bot">` +
      bots
        .map(
          (b) =>
            `<button type="button" class="botsQuickPill${b.id === activeId ? " on" : ""}" data-bt="pick" data-id="${esc(b.id)}">${esc(b.name)}</button>`,
        )
        .join("") +
      `</div>`
    );
  }

  function renderMoreSheet(bot, sched) {
    if (!moreOpen) return "";
    return (
      `<div class="botsMoreBackdrop" data-bt="closeMore">` +
      `<div class="botsMoreSheet" role="menu">` +
      `<div class="botsSheetHandle" aria-hidden="true"></div>` +
      `<div class="botsMoreTitle">${esc(bot.name)}</div>` +
      (sched ? `<button type="button" class="botsMoreItem" data-bt="runNow">▶ Run scheduled task now</button>` : "") +
      `<button type="button" class="botsMoreItem" data-bt="edit">✎ Edit bot & schedule</button>` +
      `<button type="button" class="botsMoreItem" data-bt="export">⤓ Export bot JSON</button>` +
      `<button type="button" class="botsMoreItem danger" data-bt="del">🗑 Delete bot</button>` +
      `<button type="button" class="botsMoreItem" data-bt="closeMore">Cancel</button>` +
      `</div></div>`
    );
  }

  function renderMain() {
    if (editing) return renderBotForm(editing, ladderModels);
    if (routinesOpen) return routinesPanelHtml({ routines, bots, editing: routineEditing, loading: !routinesLoaded });
    const bot = bots.find((b) => b.id === selectedId) || bots[0] || null;
    if (!bot) {
      return `<div class="botsThread"><p class="hint">Pick a starter template or tap <b>+ New</b> to create your first multi-model AI assistant or scheduled task.</p></div>`;
    }
    selectedId = bot.id;
    const sched = schedFor(bot.id);
    const entries = threads.get(bot.id) || [];
    const modelInfo = ladderModels.find((m) => m.modelId === bot.model);
    const modelLabel = modelInfo ? `${modelInfo.name} (${modelInfo.score})` : bot.model || "Auto (best benchmark)";
    const msgs = entries.length
      ? entries
          .map((e, idx) => messageHtml(e, idx, bot))
          .join("")
      : `<p class="hint">Send a message below or tap <b>🎙 Call</b> for hands-free voice chat with <b>${esc(bot.name)}</b>.</p>`;
    // The reply being written takes the place of the "is thinking" line.
    const live = liveByBot.get(bot.id);
    let thinking = "";
    if (live) thinking = liveHtml(live, bot, Date.now());
    else if (busyBots.has(bot.id)) thinking = `<div class="botThinking">● ${esc(bot.name)} is thinking…</div>`;
    return (
      `<div class="botsHead">` +
      `<button type="button" class="botsBtn botsBackBtn" data-bt="back" aria-label="Back to bots">←</button>` +
      `<div class="botsHeadMeta"><h3>${esc(bot.name)}</h3><div class="botsSub">${esc(modelLabel)}${sched ? ` · ⏰ ${esc(cronLabel(sched.cron))}` : ""}</div></div>` +
      `<div class="botsHeadAct">` +
      `<button type="button" class="botsBtn${voiceMode ? " on" : ""}" data-bt="voice" title="Auto-read replies">${voiceMode ? "🔊 On" : "🔊"}</button>` +
      `<button type="button" class="botsBtn" data-bt="call" title="Hands-free voice mode">🎙 Call</button>` +
      `<span class="botsDesktopAct">` +
      (sched ? `<button type="button" class="botsBtn" data-bt="runNow">▶ Run</button>` : "") +
      `<button type="button" class="botsBtn" data-bt="edit">Edit</button>` +
      `<button type="button" class="botsBtn" data-bt="export">Export</button>` +
      `<button type="button" class="botsBtn danger" data-bt="del">Delete</button>` +
      `</span>` +
      `<button type="button" class="botsBtn botsMoreBtn" data-bt="more" aria-label="More actions">⋯</button>` +
      `</div></div>` +
      renderQuickBar(bot.id) +
      `<div class="botsThread" id="botsThreadBody">${msgs}${thinking}</div>` +
      `<div class="botsPhotoStrip" id="botsPhotoStrip">${pictureStripHtml()}</div>` +
      `<form class="botsComposer" id="botsCompForm">` +
      `<button type="button" class="botsMicBtn${micListening ? " live" : ""}" data-bt="mic" title="Voice input" aria-label="Voice input">🎤</button>` +
      `<button type="button" class="botsPhotoBtn" data-bt="photo" title="Add picture" aria-label="Add picture">📷</button>` +
      `<input id="botsCompInput" placeholder="Message ${esc(bot.name)}…" autocomplete="off">` +
      `<button type="submit" class="botsPrimaryBtn">Send</button>` +
      `</form>` +
      `<input type="file" id="botsImgFile" accept="image/*" hidden>` +
      renderMoreSheet(bot, sched)
    );
  }

  /** The pictures picked for the next message, each with a button to take it back out. */
  function pictureStripHtml() {
    return pendingPictures
      .map(
        (p, i) =>
          `<figure><img src="${esc(p.url)}" alt=""><button type="button" data-bt="dropPhoto" data-idx="${i}" aria-label="Remove picture">×</button></figure>`,
      )
      .join("");
  }

  /** Redraws the strip in place, so a picture added or taken back shows at once. */
  function paintPictures() {
    const strip = rootEl.querySelector("#botsPhotoStrip");
    if (strip) strip.innerHTML = pictureStripHtml();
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
    const html = liveHtml(live, bot, Date.now());
    if (shown) shown.outerHTML = html;
    else body.insertAdjacentHTML("beforeend", html);
    body.scrollTop = body.scrollHeight;
  }

  // The elapsed time on the reply being written moves once a second, without repainting the thread.
  setInterval(() => {
    const live = liveByBot.get(selectedId);
    const status = rootEl.querySelector(".botMsg.live .botLiveStatus");
    if (live && status) status.textContent = liveLabel(live, Date.now());
  }, 1000);

  function render() {
    rootEl.classList.toggle("mobile-detail", mobileView === "detail");
    rootEl.classList.toggle("mobile-list", mobileView !== "detail");
    rootEl.dataset.density = density;
    const cards = bots.length
      ? bots
          .map((b) => {
            const s = schedFor(b.id);
            return (
              `<div class="botCard${b.id === selectedId && !editing && !routinesOpen ? " on" : ""}" data-bt="pick" data-id="${esc(b.id)}">` +
              `<div class="bcName">${esc(b.name)}</div>` +
              `<div class="bcMeta">` +
              `<span>${b.mode === "repo" ? "🛠 Repo" : "💬 Chat"}</span>` +
              `<span>${esc(s ? `⏰ ${cronLabel(s.cron)}` : "Manual")}</span>` +
              `</div></div>`
            );
          })
          .join("")
      : `<p class="hint" style="margin:4px 0 6px">No saved bots yet — pick a template below or tap <b>+ New</b>.</p>`;
    const tpls = BOT_TEMPLATES.map(
      (t, i) => `<button type="button" class="botsTplChip" data-bt="tpl" data-i="${i}">+ ${esc(t.name)}</button>`,
    ).join("");
    const rail =
      `<aside class="botsRail">` +
      `<div class="botsRailHead"><h3>Bots & Tasks</h3><div style="display:flex;gap:6px"><button type="button" class="botsBtn" data-bt="routines">Routines</button><button type="button" class="botsBtn" data-bt="import">Import</button><button type="button" class="botsPrimaryBtn" data-bt="new">+ New</button></div></div>` +
      `${botsDensitySwitchHtml(density)}` +
      `<div class="botsSecTitle">Your Bots</div>` +
      `<div class="botsList">${cards}</div>` +
      `<div class="botsSecTitle">Starter Templates</div>` +
      `<div class="botsTemplates">${tpls}</div>` +
      `</aside>`;
    const existingOverlay = rootEl.querySelector(".botsVoiceOverlay");
    rootEl.innerHTML = `${rail}<section class="botsMain">${renderMain()}</section>`;
    hydrateRichMedia(rootEl);
    if (existingOverlay) rootEl.appendChild(existingOverlay);
    const threadEl = rootEl.querySelector("#botsThreadBody");
    if (threadEl) threadEl.scrollTop = threadEl.scrollHeight;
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
    if (ev.target.id === "btPreset") {
      const wrap = rootEl.querySelector("#btCustomWrap");
      if (wrap) wrap.hidden = ev.target.value !== "__custom__";
    }
    if (ev.target.id === "rtKind") {
      for (const block of rootEl.querySelectorAll("[data-rt-kind]")) {
        block.hidden = block.dataset.rtKind !== ev.target.value;
      }
    }
    if (ev.target.id === "rtCron") {
      const wrap = rootEl.querySelector("#rtCustomWrap");
      if (wrap) wrap.hidden = ev.target.value !== "__custom__";
    }
    if (ev.target.id === "botsImgFile") addPicture(ev.target);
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
    if ((!text && !pendingPictures.length) || !selectedId) return;
    inp.value = "";
    const images = pendingPictures.map(({ data, name, type }) => ({ data, name, type }));
    pendingPictures = [];
    paintPictures();
    actions.onRunBot(selectedId, text, images);
  });

  rootEl.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-bt]");
    if (!el) return;
    const act = el.dataset.bt;
    // Opening a bot, a template or the bot form leaves the Routines panel.
    if (["pick", "new", "tpl", "edit"].includes(act)) routinesOpen = false;
    if (act === "back") {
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
    } else if (act === "pick") {
      editing = null;
      moreOpen = false;
      selectedId = el.dataset.id;
      mobileView = "detail";
      actions.onSelectBot(selectedId);
      render();
    } else if (act === "new") {
      moreOpen = false;
      editing = { isNew: true, bot: { name: "", systemPrompt: "", mode: "chat", model: "" }, sched: null };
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
    } else if (act === "routines") {
      editing = null;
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
      const cron = preset === "__custom__" ? rootEl.querySelector("#btCron")?.value.trim() : preset;
      const taskPrompt = rootEl.querySelector("#btTask")?.value.trim() || `Run ${name}`;
      const notifyOn = rootEl.querySelector("#btNotify")?.value === "error" ? "error" : "always";
      const approval = rootEl.querySelector("#btApproval")?.value || "ask";
      const replyTier = rootEl.querySelector("#btTier")?.value || "balanced";
      const webSearch = rootEl.querySelector("#btWeb")?.value !== "off";
      const bundle = botSaveBundle({
        id: editing.isNew ? undefined : editing.bot.id,
        form: { name, systemPrompt, mode, model, approval, replyTier, webSearch },
        sched: editing.sched,
        cron,
        taskPrompt,
        notifyOn,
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
      const s = schedFor(selectedId);
      actions.onDeleteBot(selectedId, s?.id || null);
      selectedId = null;
      mobileView = "list";
      render();
    } else if (act === "export") {
      moreOpen = false;
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      const payload = JSON.stringify({ bot, schedule: schedFor(bot.id) }, null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${bot.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.iris-bot.json`;
      a.click();
      render();
    } else if (act === "import") {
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
              form: { name: b.name, systemPrompt: b.systemPrompt, mode: b.mode === "repo" ? "repo" : "chat", model: b.model },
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
      density = saveBotsDensity(el.dataset.density, densityStorage());
      render();
    } else if (act === "voice") {
      voiceMode = !voiceMode;
      if (!voiceMode) stopSpeaking();
      render();
    } else if (act === "call") {
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      voiceMode = true;
      voiceOverlay.open(bot.name);
    } else if (act === "share") {
      const entry = (threads.get(selectedId) || [])[Number(el.dataset.idx)];
      const msgEl = el.closest(".botMsg");
      const text = sharedText(entry?.text, globalThis.getSelection?.(), msgEl);
      if (text) actions.onShareToChat?.(text);
    } else if (act === "doc") {
      actions.onSaveDocument?.({ botId: el.dataset.bot, id: el.dataset.doc });
    } else if (act === "speak") {
      const entry = (threads.get(selectedId) || [])[Number(el.dataset.idx)];
      if (entry?.text) speakText(entry.text);
    } else if (act === "mic") {
      const ok = toggleBotMic({
        onState: (on) => {
          micListening = on;
          render();
        },
        onTranscript: (text, isFinal) => {
          const inp = rootEl.querySelector("#botsCompInput");
          if (inp) inp.value = text;
          if (isFinal && text.trim() && selectedId) {
            if (inp) inp.value = "";
            actions.onRunBot(selectedId, text.trim());
          }
        },
      });
      if (!ok) {
        const inp = rootEl.querySelector("#botsCompInput");
        if (inp) inp.placeholder = "Voice recognition unavailable in this browser";
      }
    } else if (act === "photo") {
      rootEl.querySelector("#botsImgFile")?.click();
    } else if (act === "dropPhoto") {
      pendingPictures.splice(Number(el.dataset.idx), 1);
      paintPictures();
    }
  });

  render();
  return {
    setBots(list) {
      bots = Array.isArray(list) ? list : [];
      try {
        localStorage.setItem("iris.botsCache", JSON.stringify(bots));
      } catch {
        /* ignore quota */
      }
      if (!selectedId && bots[0]) {
        selectedId = bots[0].id;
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
    setModels(list) {
      ladderModels = Array.isArray(list) ? list : [];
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
      else busyBots.delete(botId);
      if (botId === selectedId) voiceOverlay.setBusy(busy);
      render();
    },
    setThread(botId, entries, speak = false) {
      // The host stamps each entry with `at`; the view reads `ts`. A bot's reply has role "bot".
      const list = (Array.isArray(entries) ? entries : []).map((e) => ({ ...e, ts: e.ts ?? e.at }));
      threads.set(botId, list);
      if (speak && botId === selectedId) {
        const last = list[list.length - 1];
        if (last?.role === "bot" && last.text) {
          if (voiceOverlay.isOpen()) voiceOverlay.onReply(last.text);
          else if (voiceMode) speakText(last.text);
        }
      }
      if (botId === selectedId) render();
    },
    selectBot(botId) {
      selectedId = botId;
      editing = null;
      routinesOpen = false;
      moreOpen = false;
      mobileView = "detail";
      actions.onSelectBot(botId);
      render();
    },
  };
}
