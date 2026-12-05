/**
 * 4th tab: Bots & Schedules (multi-model assistants + automated tasks).
 * Desktop: 2-column split-pane. Mobile (<=720px): full-screen Master-Detail
 * with 1-thumb bot switcher pills, compact header + overflow sheet, and Voice Call overlay.
 */
import { speakText, stopSpeaking, toggleBotMic } from "./bot-voice.js";
import { BOT_TEMPLATES, botSaveBundle, cronLabel, escHtml as esc, fmtTime, renderBotForm } from "./bots-tab-form.js";
import { createVoiceOverlay } from "./bots-voice-overlay.js";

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
  let ladderModels = [];
  let selectedId = null;
  let editing = null;
  let voiceMode = false;
  let micListening = false;
  let mobileView = "list"; // "list" | "detail"
  let moreOpen = false;
  const busyBots = new Set();
  const threads = new Map();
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
          .map(
            (e, idx) =>
              `<div class="botMsg ${e.role === "user" ? "user" : "assistant"}">` +
              `<div class="bmMeta"><span>${e.role === "user" ? "You" : esc(bot.name)}${e.scheduled ? " · ⏰" : ""}${e.model ? ` · ${esc(e.model.replace(/^pool:/, ""))}` : ""} · ${fmtTime(e.ts)}</span>` +
              (e.role !== "user"
                ? `<span class="bmAct">` +
                  `<button type="button" class="botsShareMsg" data-bt="share" data-idx="${idx}" title="Share to the coding chat (only the selected text, if any)" aria-label="Share to chat">↪ Chat</button>` +
                  `<button type="button" class="botsSpeakMsg" data-bt="speak" data-idx="${idx}" title="Read aloud" aria-label="Read aloud">🔊</button>` +
                  `</span>`
                : "") +
              `</div>` +
              `<div>${esc(e.text)}</div>` +
              `</div>`,
          )
          .join("")
      : `<p class="hint">Send a message below or tap <b>🎙 Call</b> for hands-free voice chat with <b>${esc(bot.name)}</b>.</p>`;
    const thinking = busyBots.has(bot.id)
      ? `<div class="botThinking">● ${esc(bot.name)} is thinking…</div>`
      : "";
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
      `<form class="botsComposer" id="botsCompForm">` +
      `<button type="button" class="botsMicBtn${micListening ? " live" : ""}" data-bt="mic" title="Voice input" aria-label="Voice input">🎤</button>` +
      `<input id="botsCompInput" placeholder="Message ${esc(bot.name)}…" autocomplete="off">` +
      `<button type="submit" class="botsPrimaryBtn">Send</button>` +
      `</form>` +
      renderMoreSheet(bot, sched)
    );
  }

  function render() {
    rootEl.classList.toggle("mobile-detail", mobileView === "detail");
    rootEl.classList.toggle("mobile-list", mobileView !== "detail");
    const cards = bots.length
      ? bots
          .map((b) => {
            const s = schedFor(b.id);
            return (
              `<div class="botCard${b.id === selectedId && !editing ? " on" : ""}" data-bt="pick" data-id="${esc(b.id)}">` +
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
      `<div class="botsRailHead"><h3>Bots & Tasks</h3><div style="display:flex;gap:6px"><button type="button" class="botsBtn" data-bt="import">Import</button><button type="button" class="botsPrimaryBtn" data-bt="new">+ New</button></div></div>` +
      `<div class="botsSecTitle">Your Bots</div>` +
      `<div class="botsList">${cards}</div>` +
      `<div class="botsSecTitle">Starter Templates</div>` +
      `<div class="botsTemplates">${tpls}</div>` +
      `</aside>`;
    const existingOverlay = rootEl.querySelector(".botsVoiceOverlay");
    rootEl.innerHTML = `${rail}<section class="botsMain">${renderMain()}</section>`;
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
  });

  rootEl.addEventListener("submit", (ev) => {
    if (ev.target.id !== "botsCompForm") return;
    ev.preventDefault();
    const inp = rootEl.querySelector("#botsCompInput");
    const text = inp?.value.trim();
    if (!text || !selectedId) return;
    inp.value = "";
    actions.onRunBot(selectedId, text);
  });

  rootEl.addEventListener("click", (ev) => {
    const el = ev.target.closest("[data-bt]");
    if (!el) return;
    const act = el.dataset.bt;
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
      const bundle = botSaveBundle({
        id: editing.isNew ? undefined : editing.bot.id,
        form: { name, systemPrompt, mode, model },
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
    setModels(list) {
      ladderModels = Array.isArray(list) ? list : [];
      render();
    },
    setBusy(botId, busy) {
      if (busy) busyBots.add(botId);
      else busyBots.delete(botId);
      if (botId === selectedId) voiceOverlay.setBusy(busy);
      render();
    },
    setThread(botId, entries, speak = false) {
      const list = Array.isArray(entries) ? entries : [];
      threads.set(botId, list);
      if (speak && botId === selectedId) {
        const last = list[list.length - 1];
        if (last?.role === "assistant" && last.text) {
          if (voiceOverlay.isOpen()) voiceOverlay.onReply(last.text);
          else if (voiceMode) speakText(last.text);
        }
      }
      if (botId === selectedId) render();
    },
    selectBot(botId) {
      selectedId = botId;
      editing = null;
      moreOpen = false;
      mobileView = "detail";
      actions.onSelectBot(botId);
      render();
    },
  };
}
