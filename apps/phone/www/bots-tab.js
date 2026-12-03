/**
 * 4th tab: Bots & Schedules (multi-model assistants + automated tasks).
 * Supports custom bots, 1-tap starter templates, human-friendly schedule presets,
 * live benchmark-ranked model selection, and persistent per-bot threads.
 */
import { speakText, stopSpeaking, toggleBotMic } from "./bot-voice.js";

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const SCHEDULE_PRESETS = [
  { label: "Manual only (no schedule)", cron: "" },
  { label: "Daily at 7:00 AM", cron: "0 7 * * *" },
  { label: "Daily at 8:00 AM", cron: "0 8 * * *" },
  { label: "Weekdays at 8:30 AM", cron: "30 8 * * 1-5" },
  { label: "Every 6 hours", cron: "0 */6 * * *" },
  { label: "Weekly Mon 9:00 AM", cron: "0 9 * * 1" },
];

export const BOT_TEMPLATES = [
  {
    name: "Morning AI Brief",
    mode: "chat",
    cron: "0 7 * * *",
    systemPrompt: "You are a sharp morning news analyst. Use web_search to verify today's top AI, tech, and dev headlines and summarize in 5 crisp bullets with links.",
    prompt: "Give me today's Morning AI & Tech Brief in 5 concise bullets.",
  },
  {
    name: "Daily Repo Patrol",
    mode: "repo",
    cron: "0 6 * * *",
    systemPrompt: "You are a careful software maintainer. Check repo health, tests, and hygiene without making destructive changes.",
    prompt: "Run a quick repo health check (git status, lint/typecheck) and summarize anything that needs attention.",
  },
  {
    name: "Quick Chat",
    mode: "chat",
    cron: "",
    systemPrompt: "You are a witty, direct, super-capable assistant with web search. Answer concisely and skip fluff.",
    prompt: "",
  },
  {
    name: "Deep Analyst",
    mode: "chat",
    cron: "",
    systemPrompt: "You are a rigorous research & strategy analyst. Verify facts with web_search and lay out clear tradeoffs.",
    prompt: "",
  },
];

function cronLabel(cron) {
  if (!cron) return "Manual";
  return SCHEDULE_PRESETS.find((p) => p.cron === cron)?.label || cron;
}

function fmtTime(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function createBotsTab(rootEl, actions) {
  let bots = [];
  let schedules = [];
  let ladderModels = [];
  let selectedId = null;
  let editing = null; // null | { isNew, bot, sched }
  let voiceMode = false;
  let micListening = false;
  const busyBots = new Set();
  const threads = new Map();

  const schedFor = (botId) => schedules.find((s) => s.botId === botId) || null;

  function renderForm() {
    const b = editing.bot;
    const s = editing.sched;
    const currentCron = s?.cron || "";
    const isPreset = SCHEDULE_PRESETS.some((p) => p.cron === currentCron);
    const modelOpts = [
      `<option value="">Auto (Best benchmark model)</option>`,
      ...ladderModels.map(
        (m) =>
          `<option value="${esc(m.modelId)}"${b.model === m.modelId ? " selected" : ""}>${esc(m.name)} (${esc(m.archetype)} · ${m.score}${m.costOutPerM != null ? ` · $${m.costOutPerM}/M` : ""})</option>`,
      ),
    ].join("");
    const presetOpts = [
      ...SCHEDULE_PRESETS.map(
        (p) => `<option value="${esc(p.cron)}"${currentCron === p.cron ? " selected" : ""}>${esc(p.label)}</option>`,
      ),
      `<option value="__custom__"${currentCron && !isPreset ? " selected" : ""}>Custom cron…</option>`,
    ].join("");
    return (
      `<div class="botsForm">` +
      `<h3>${editing.isNew ? "New Bot" : `Edit ${esc(b.name)}`}</h3>` +
      `<label>Name<input id="btName" value="${esc(b.name || "")}" placeholder="e.g. Morning AI Brief"></label>` +
      `<label>Persona / Instructions<textarea id="btSys" rows="3" placeholder="How should this bot behave?">${esc(b.systemPrompt || "")}</textarea></label>` +
      `<label>Model<select id="btModel">${modelOpts}</select></label>` +
      `<label>Mode<select id="btMode"><option value="chat"${b.mode !== "repo" ? " selected" : ""}>Chat & Web Search (no repo access)</option><option value="repo"${b.mode === "repo" ? " selected" : ""}>Repo Agent (can read/edit/run tools)</option></select></label>` +
      `<label>Schedule<select id="btPreset">${presetOpts}</select></label>` +
      `<label id="btCustomWrap" ${currentCron && !isPreset ? "" : "hidden"}>Custom 5-field cron<input id="btCron" value="${esc(currentCron)}" placeholder="0 7 * * *"></label>` +
      `<label>Scheduled task prompt (if scheduled)<input id="btTask" value="${esc(s?.prompt || "")}" placeholder="What should it run on schedule?"></label>` +
      `<label>Notify<select id="btNotify"><option value="always"${s?.notifyOn !== "error" ? " selected" : ""}>Always notify when done</option><option value="error"${s?.notifyOn === "error" ? " selected" : ""}>Only notify on errors</option></select></label>` +
      `<div style="display:flex;gap:8px;margin-top:4px">` +
      `<button type="button" class="botsPrimaryBtn" data-bt="save">Save Bot</button>` +
      `<button type="button" class="botsBtn" data-bt="cancel">Cancel</button>` +
      `</div></div>`
    );
  }

  function renderMain() {
    if (editing) return renderForm();
    const bot = bots.find((b) => b.id === selectedId) || bots[0] || null;
    if (!bot) {
      return `<div class="botsThread"><p class="hint">Pick a starter template on the left or click <b>+ New</b> to create your first multi-model AI assistant or scheduled task.</p></div>`;
    }
    selectedId = bot.id;
    const sched = schedFor(bot.id);
    const msgs = threads.get(bot.id) || [];
    const feed = msgs.length
      ? msgs
          .map((m, idx) => {
            const meta =
              m.role === "user"
                ? `You · ${fmtTime(m.at)}`
                : `${m.role === "schedule" ? "⏰ Scheduled" : esc(bot.name)}${m.model ? ` · ${esc(m.model)}` : ""}${typeof m.costUsd === "number" && m.costUsd > 0 ? ` · $${m.costUsd.toFixed(4)}` : ""} · ${fmtTime(m.at)}`;
            const speakBtn =
              m.role !== "user"
                ? ` <button type="button" class="botsBtn" style="padding:1px 6px;font-size:11px;margin-left:6px" data-speak="${idx}" title="Read aloud">🔊</button>`
                : "";
            const whyPill = m.why
              ? `<div class="botPills" style="margin-top:6px"><span class="botPill" title="${esc(m.why)}">★ ${esc(m.why)}</span></div>`
              : "";
            return `<div class="botMsg ${esc(m.role)}"><div class="botMsgMeta">${meta}${speakBtn}</div><div>${esc(m.text)}</div>${whyPill}</div>`;
          })
          .join("")
      : `<p class="hint">No messages yet. Ask ${esc(bot.name)} anything below${sched ? ", or click <b>Run Now</b> to trigger its scheduled briefing" : ""}.</p>`;
    const thinking = busyBots.has(bot.id)
      ? `<div class="botThinking">● ${esc(bot.name)} is thinking…</div>`
      : "";
    return (
      `<div class="botsDetailHead">` +
      `<div><b>${esc(bot.name)}</b> <span class="botPill">${esc(bot.mode)}</span> <span class="botPill">${esc(bot.model ? bot.model.replace(/^pool:venice\//, "") : "Auto (Benchmark Best)")}</span>${sched ? ` <span class="botPill">⏰ ${esc(cronLabel(sched.cron))}</span>` : ""}</div>` +
      `<div class="botsDetailActions">` +
      `<button type="button" class="botsBtn${voiceMode ? " on" : ""}" data-bt="voice" title="Auto-speak bot replies">🔊 ${voiceMode ? "Voice On" : "Voice"}</button>` +
      (sched ? `<button type="button" class="botsPrimaryBtn" data-bt="runSched" data-id="${esc(sched.id)}">Run Now</button>` : "") +
      `<button type="button" class="botsBtn" data-bt="edit">Edit</button>` +
      `<button type="button" class="botsBtn" data-bt="export">Export</button>` +
      `<button type="button" class="botsBtn" data-bt="clear">Clear</button>` +
      `<button type="button" class="botsBtn danger" data-bt="del">Delete</button>` +
      `</div></div>` +
      `<div class="botsThread" id="botsThreadEl">${feed}${thinking}</div>` +
      `<form class="botsComposer" id="botsFormAsk">` +
      `<button type="button" class="botsMicBtn${micListening ? " live" : ""}" data-bt="mic" title="Voice input (tap to speak)" aria-label="Voice input">🎤</button>` +
      `<input id="botsAskInput" placeholder="${micListening ? "Listening…" : `Message ${esc(bot.name)}…`}" autocomplete="off">` +
      `<button type="submit" class="botsPrimaryBtn">Send</button>` +
      `</form>`
    );
  }

  function render() {
    if (!rootEl) return;
    const tpls = BOT_TEMPLATES.map(
      (t, i) => `<button type="button" class="botsTplChip" data-tpl="${i}">+ ${esc(t.name)}</button>`,
    ).join("");
    const cards = bots.length
      ? bots
          .map((b) => {
            const s = schedFor(b.id);
            const on = b.id === selectedId;
            return (
              `<div class="botCard${on ? " on" : ""}" data-sel="${esc(b.id)}">` +
              `<div class="botCardTop"><span class="botCardName">${esc(b.name)}</span>` +
              (s
                ? `<button type="button" class="botToggle${s.enabled ? " on" : ""}" data-toggle="${esc(s.id)}">${s.enabled ? "On" : "Off"}</button>`
                : "") +
              `</div>` +
              `<div class="botPills"><span class="botPill">${esc(b.mode)}</span><span class="botPill">${esc(s ? cronLabel(s.cron) : "Manual")}</span>${s?.lastStatus ? `<span class="botPill">${s.lastStatus === "ok" ? "●" : "✗"} ${esc(fmtTime(s.lastRunAt))}</span>` : ""}</div>` +
              `</div>`
            );
          })
          .join("")
      : `<p class="hint">No bots yet.</p>`;

    rootEl.innerHTML =
      `<aside class="botsRail">` +
      `<div class="botsRailHead"><h3>Bots & Tasks</h3><span style="display:flex;gap:4px"><button type="button" class="botsBtn" data-bt="import">Import</button><button type="button" class="botsPrimaryBtn" data-bt="new">+ New</button></span></div>` +
      `<div class="botsSecTitle">Your Bots</div>` +
      cards +
      `<div class="botsSecTitle">Starter Templates</div>` +
      `<div class="botsTemplates">${tpls}</div>` +
      `</aside>` +
      `<div class="botsMain">${renderMain()}</div>`;

    const threadEl = document.getElementById("botsThreadEl");
    if (threadEl) threadEl.scrollTop = threadEl.scrollHeight;

    const presetEl = document.getElementById("btPreset");
    if (presetEl) {
      presetEl.onchange = () => {
        const wrap = document.getElementById("btCustomWrap");
        if (wrap) wrap.hidden = presetEl.value !== "__custom__";
      };
    }

    const askForm = document.getElementById("botsFormAsk");
    if (askForm) {
      askForm.onsubmit = (ev) => {
        ev.preventDefault();
        const inp = document.getElementById("botsAskInput");
        const text = inp?.value?.trim();
        if (!text || !selectedId) return;
        inp.value = "";
        const list = threads.get(selectedId) || [];
        list.push({ role: "user", text, at: Date.now() });
        threads.set(selectedId, list);
        render();
        actions.onRunBot?.(selectedId, text);
      };
    }
  }

  rootEl?.addEventListener("click", (ev) => {
    const speakBtn = ev.target.closest("[data-speak]");
    if (speakBtn && selectedId) {
      const msg = (threads.get(selectedId) || [])[Number(speakBtn.dataset.speak)];
      if (msg?.text) speakText(msg.text);
      return;
    }
    const toggleBtn = ev.target.closest("[data-toggle]");
    if (toggleBtn) {
      ev.stopPropagation();
      const s = schedules.find((x) => x.id === toggleBtn.dataset.toggle);
      if (s) actions.onSaveSchedule?.({ ...s, enabled: !s.enabled });
      return;
    }
    const tplBtn = ev.target.closest("[data-tpl]");
    if (tplBtn) {
      const tpl = BOT_TEMPLATES[Number(tplBtn.dataset.tpl)];
      if (!tpl) return;
      editing = {
        isNew: true,
        bot: { name: tpl.name, systemPrompt: tpl.systemPrompt, mode: tpl.mode, model: "" },
        sched: tpl.cron ? { cron: tpl.cron, prompt: tpl.prompt, notifyOn: "always", enabled: true } : null,
      };
      render();
      return;
    }
    const card = ev.target.closest("[data-sel]");
    if (card) {
      selectedId = card.dataset.sel;
      editing = null;
      actions.onLoadThread?.(selectedId);
      render();
      return;
    }
    const btn = ev.target.closest("[data-bt]");
    if (!btn) return;
    const act = btn.dataset.bt;
    if (act === "new") {
      editing = { isNew: true, bot: { name: "", systemPrompt: "", mode: "chat", model: "" }, sched: null };
      render();
    } else if (act === "edit") {
      const bot = bots.find((b) => b.id === selectedId);
      if (bot) {
        editing = { isNew: false, bot: { ...bot }, sched: schedFor(bot.id) ? { ...schedFor(bot.id) } : null };
        render();
      }
    } else if (act === "cancel") {
      editing = null;
      render();
    } else if (act === "save") {
      const name = document.getElementById("btName")?.value?.trim();
      const systemPrompt = document.getElementById("btSys")?.value?.trim();
      if (!name || !systemPrompt) return;
      const model = document.getElementById("btModel")?.value || "";
      const mode = document.getElementById("btMode")?.value || "chat";
      const presetVal = document.getElementById("btPreset")?.value || "";
      const cron = presetVal === "__custom__" ? document.getElementById("btCron")?.value?.trim() || "" : presetVal;
      const taskPrompt = document.getElementById("btTask")?.value?.trim() || "";
      const notifyOn = document.getElementById("btNotify")?.value || "always";
      actions.onSaveBotWithSchedule?.({
        bot: { ...(editing.bot.id ? { id: editing.bot.id } : {}), name, systemPrompt, model, mode },
        schedule: cron
          ? {
              ...(editing.sched?.id ? { id: editing.sched.id } : {}),
              name,
              cron,
              prompt: taskPrompt || systemPrompt,
              mode,
              notifyOn,
              enabled: editing.sched?.enabled !== false,
            }
          : null,
        deleteScheduleId: !cron && editing.sched?.id ? editing.sched.id : null,
      });
      editing = null;
      render();
    } else if (act === "del" && selectedId) {
      const s = schedFor(selectedId);
      if (s) actions.onDeleteSchedule?.(s.id);
      actions.onDeleteBot?.(selectedId);
      selectedId = null;
      render();
    } else if (act === "clear" && selectedId) {
      threads.set(selectedId, []);
      actions.onClearThread?.(selectedId);
      render();
    } else if (act === "export" && selectedId) {
      const bot = bots.find((b) => b.id === selectedId);
      if (!bot) return;
      const s = schedFor(bot.id);
      const pack = JSON.stringify(
        {
          irisBotPack: 1,
          bot: { name: bot.name, systemPrompt: bot.systemPrompt, mode: bot.mode, model: bot.model || "" },
          schedule: s ? { cron: s.cron, name: s.name, prompt: s.prompt, mode: s.mode, notifyOn: s.notifyOn } : null,
        },
        null,
        2,
      );
      void navigator.clipboard?.writeText(pack).then(() => actions.onNotice?.(`Copied "${bot.name}" Bot Pack JSON`));
    } else if (act === "import") {
      const raw = globalThis.prompt?.("Paste Iris Bot Pack JSON:")?.trim();
      if (!raw) return;
      try {
        const pack = JSON.parse(raw);
        if (!pack?.bot?.name || !pack?.bot?.systemPrompt) throw new Error("missing bot fields");
        actions.onSaveBotWithSchedule?.({ bot: pack.bot, schedule: pack.schedule || null, deleteScheduleId: null });
        actions.onNotice?.(`Imported "${pack.bot.name}"`);
      } catch {
        actions.onNotice?.("Invalid Bot Pack JSON", true);
      }
    } else if (act === "voice") {
      voiceMode = !voiceMode;
      if (!voiceMode) stopSpeaking();
      actions.onNotice?.(voiceMode ? "Voice replies enabled" : "Voice replies muted");
      render();
    } else if (act === "mic") {
      toggleBotMic({
        onState: (live) => {
          micListening = live;
          render();
        },
        onTranscript: (text, isFinal) => {
          const inp = document.getElementById("botsAskInput");
          if (inp) inp.value = text;
          if (isFinal && text && selectedId) {
            if (inp) inp.value = "";
            const list = threads.get(selectedId) || [];
            list.push({ role: "user", text, at: Date.now() });
            threads.set(selectedId, list);
            busyBots.add(selectedId);
            render();
            actions.onRunBot?.(selectedId, text);
          }
        },
        onError: (msg) => actions.onNotice?.(msg, true),
      });
    } else if (act === "runSched") {
      actions.onRunSchedule?.(btn.dataset.id);
    }
  });

  render();

  return {
    setData({ bots: b, schedules: s, ladder } = {}) {
      if (b) bots = b;
      if (s) schedules = s;
      if (ladder) ladderModels = ladder;
      if (!selectedId && bots.length) {
        selectedId = bots[0].id;
        actions.onLoadThread?.(selectedId);
      }
      render();
    },
    setThread(botId, entries, speak = false) {
      const list = Array.isArray(entries) ? entries : [];
      threads.set(botId, list);
      if (botId === selectedId) render();
      if (speak && voiceMode) {
        const last = list[list.length - 1];
        if (last && last.role !== "user" && last.text) speakText(last.text);
      }
    },
    setBusy(botId, isBusy) {
      if (isBusy) busyBots.add(botId);
      else busyBots.delete(botId);
      if (botId === selectedId) render();
    },
    selectBot(botId) {
      selectedId = botId;
      editing = null;
      actions.onLoadThread?.(botId);
      render();
    },
  };
}
