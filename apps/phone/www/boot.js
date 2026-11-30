import {
  bindShell,
  closeSheet,
  setConnOk,
  setGateOpen,
  setMode,
  setComposerCollapsed,
  setStatusMsg,
  setUnread,
} from "./shell.js";
import { renderActionBar, renderQuestions, renderQueue } from "./bars-ui.js";
import {
  isNativeApp,
  isNativeLinkRunning,
  pairedRungs,
  startNativeLink,
  stopNativeLink,
} from "./native-link.js";
import {
  openOnboarding,
  receiveCliInstallResult,
  receiveCliProgress,
  receiveCliStatus,
  setCliSender,
} from "./onboarding.js";
import { singleFlight } from "./single-flight.js";
import { renderChat, setRunBusy, setRunStage } from "./chat-ui.js";
import { bindVoice } from "./voice-ui.js";
import { renderChangedFiles, renderEditorTabs, renderFileHits, showDiff, showWorkspaceFile, hideWorkspaceFile } from "./files-ui.js";
import { liveFeedLastId, pushAgentEvents, renderLiveEditPane, showStreamHistory } from "./live-edit-ui.js";
import { SEND_MODES, THEMES, showApprovalSheet, showSendModeSheet, showSettingsSheet } from "./settings-sheet.js";
import { APPROVAL_LABELS, DEFAULT_APPROVAL, parseApprovalLevel } from "./approval-model.js";
import {
  autoModelForPreset,
  isManual,
  modelShortLabel,
  presetLabel,
  renderUsageBar,
  showAddWizard,
  showHistorySheet,
  showLegsSheet,
  showModelSheet,
  showPresetSheet,
  showRepoSheet,
  showUsageSheet,
} from "./tools-ui.js";

bindVoice();

const form = document.getElementById("pair-form");
const codeEl = document.getElementById("gateInput");
const hostEl = document.getElementById("host");
const emptyEl = document.getElementById("empty");
const itemsEl = document.getElementById("items");
const usageBar = document.getElementById("usageBar");
const promptEl = document.getElementById("text");
const queueBar = document.getElementById("queueBar");
const actionBar = document.getElementById("actionBar");
const qnBar = document.getElementById("qnBar");
let sending = false;
let holdRun = false;
let sawBusy = false;
let holdSince = 0;
let queued = [];
let qSeq = 0;
let idlePollCount = 0;
let activeRunners = [];
let lastTurnNotifiedAt = 0;
let liveEditOn = localStorage.getItem("iris.liveEdit") !== "off";
let pinnedLiveFile = null;
let lastLiveData = null;

/** Live-edit request. `since` is the newest feed block already on screen, so the host sends only new ones. */
function liveRequest() {
  return JSON.stringify({ type: "live_edit", file: pinnedLiveFile || undefined, since: liveFeedLastId() });
}

/** The one place the live flag changes. Remembers the choice, so a reload does not bring the feed back. */
function setLiveMode(on) {
  liveEditOn = Boolean(on);
  try {
    localStorage.setItem("iris.liveEdit", liveEditOn ? "on" : "off");
  } catch {
    /* private mode: the choice holds for this visit */
  }
  syncLiveModeUi();
}

function syncLiveModeUi() {
  const pane = document.getElementById("paneView");
  const btn = document.getElementById("paneLiveBtn");
  pane?.classList.toggle("live-mode", liveEditOn);
  btn?.classList.toggle("on", liveEditOn);
  if (liveEditOn && ws?.readyState === WebSocket.OPEN) ws.send(liveRequest());
}

/** The pinned run card follows the run state at once: up on send, down on the final reply. */
function refreshRunPin() {
  // The stage belongs to one turn: once the turn is over, the next one starts from "Sending…".
  if (!holdRun) setRunStage("");
  setRunBusy(holdRun);
}

function paintQueue() {
  refreshRunPin();
  renderQueue(queueBar, { queued, busy: false, runners: activeRunners }, (act) => {
    if (act.action === "stop") {
      sending = false;
      holdRun = false;
      sawBusy = false;
      queued = [];
      ws?.send(JSON.stringify({ type: "stop" }));
      paintQueue();
      setStatusMsg("Stop requested");
      return;
    }
    if (act.action === "remove") queued = queued.filter((q) => q.id !== act.id);
    paintQueue();
  });
}

function flushQueue() {
  if (sending || !queued.length || !ws) return;
  const next = queued.shift();
  paintQueue();
  sendPrompt(next.t);
}

let ws = null;
let chatPoll = null;
let legs = [];
let models = [];
let usage = null;
let pickedModel = localStorage.getItem("iris.model") || "grok-4.7:medium";
let preset = (() => {
  const p = localStorage.getItem("iris.preset");
  return ["auto", "manual", "savings", "balanced", "performance", "max"].includes(p || "")
    ? p
    : "auto";
})();
let lastAutoModel = null;
let activeChatId = null;
let editorTabs = [];
let fileInventory = [];
let pickTimer = 0;
const pickerQuery = () => document.getElementById("panePickInput")?.value || "";
const paintPicker = () => renderFileHits(editorTabs, pickerQuery(), { onFocus: pickFile, inventory: fileInventory });
function pickFile(name) {
  rememberOpen(name);
  document.getElementById("panePicker")?.classList.remove("show");
  document.getElementById("panePickHits")?.classList.remove("show");
  ws?.send(JSON.stringify({ type: "file", name }));
  setStatusMsg(`Opening ${name}…`);
}

function paintOpenFiles() {
  const names = loadOpenFiles();
  editorTabs = names.map((name, i) => ({ name, label: name, disk: true, active: i === 0 }));
  renderEditorTabs(editorTabs, { onFocus: focusEditor });
}

function normKey(path) {
  return String(path || "default").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
}

function repoKey() {
  return normKey(lockedRepo?.path || localStorage.getItem("iris.repoKey") || "default");
}

function workspaceMap() {
  try {
    const all = JSON.parse(localStorage.getItem("iris.workspace") || "{}");
    return all && typeof all === "object" ? all : {};
  } catch {
    return {};
  }
}

function workspace() {
  return workspaceMap()[repoKey()] || {};
}

function saveWorkspace(patch) {
  const all = workspaceMap();
  all[repoKey()] = { ...(all[repoKey()] || {}), ...patch };
  localStorage.setItem("iris.workspace", JSON.stringify(all));
}

function loadOpenFiles() {
  const saved = workspace().files;
  if (Array.isArray(saved)) return saved.filter((name) => typeof name === "string" && name);
  try {
    const list = JSON.parse(localStorage.getItem("iris.openFiles") || "[]");
    return Array.isArray(list) ? list.filter((name) => typeof name === "string" && name) : [];
  } catch {
    return [];
  }
}

function rememberOpen(name) {
  const list = [name, ...loadOpenFiles().filter((n) => n !== name)].slice(0, 20);
  saveWorkspace({ files: list });
  paintOpenFiles();
}
let editorPoll = null;
let pendingHistory = false;
let pendingRepos = false;
let activeLeg = localStorage.getItem("iris.leg") || "cursor";
/** Approval ladder for command-line legs: turbo, auto, ask (default) or ultra. The host keeps the copy that counts. */
let approval = parseApprovalLevel(localStorage.getItem("iris.approval")) ?? DEFAULT_APPROVAL;
let activeRung = "lan";

const saved = localStorage.getItem("iris.ws");
if (saved && hostEl) hostEl.value = saved;
else if (hostEl) hostEl.value = "ws://127.0.0.1:7842";
const savedCode = localStorage.getItem("iris.pairCode");
if (savedCode && codeEl) codeEl.value = savedCode;

function applyShared(prefs) {
  if (!prefs) return;
  const modes = ["auto", "manual", "savings", "balanced", "performance", "max"];
  if (modes.includes(prefs.preset)) {
    preset = prefs.preset;
    localStorage.setItem("iris.preset", preset);
  }
  if (prefs.model) {
    pickedModel = prefs.model;
    localStorage.setItem("iris.model", pickedModel);
  }
  if (prefs.leg) {
    activeLeg = prefs.leg;
    localStorage.setItem("iris.leg", activeLeg);
  }
  const level = parseApprovalLevel(prefs.approval);
  if (level) {
    approval = level;
    localStorage.setItem("iris.approval", approval);
  }
  syncChips();
}

function pushPrefs() {
  ws?.send(JSON.stringify({ type: "prefs", preset, model: pickedModel, leg: activeLeg }));
}

function activeModelId() {
  return isManual(preset) ? pickedModel : autoModelForPreset(preset, lastAutoModel, activeLeg, models);
}

function syncChips() {
}

function refreshUsage() {
  renderUsageBar(usageBar, usage, {
    onOpen: (data, chipId) => {
      showUsageSheet(data, chipId);
      ws?.send(JSON.stringify({ type: "status" }));
    },
  });
}

function stopChatPoll() {
  if (chatPoll) clearInterval(chatPoll);
  chatPoll = null;
}

function startChatPoll() {
  stopChatPoll();
  chatPoll = setInterval(() => {
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "chat", id: activeChatId || undefined }));
      ws.send(JSON.stringify({ type: "changes" }));
      if (liveEditOn) ws.send(liveRequest());
    }
  }, 2000);
}

function focusEditor(name) {
  if (!name) return;
  rememberOpen(name);
  ws?.send(JSON.stringify({ type: "file", name }));
  setStatusMsg(`Opening ${name}…`);
}

function applySnap(payload) {
  legs = payload.legs || [];
  if (document.querySelector("#sheet h3")?.textContent === "Legs") paintLegs();
  models = payload.models || models;
  if (payload.usage) usage = payload.usage;
  // Do not let host credit-best overwrite Performance→model mapping.
  if (payload.pickedModel && isManual(preset)) pickedModel = payload.pickedModel;
  syncChips();
  refreshUsage();
}

function connect(wsUrl, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    const t = setTimeout(() => {
      socket.close();
      reject(new Error("timeout"));
    }, timeoutMs);
    socket.addEventListener("open", () => {
      clearTimeout(t);
      resolve(socket);
    });
    socket.addEventListener("error", () => {
      clearTimeout(t);
      reject(new Error("socket error"));
    });
  });
}

const pendingPhotos = [];

function paintPhotos() {
  const strip = document.getElementById("photoStrip");
  if (!strip) return;
  strip.innerHTML = pendingPhotos
    .map(
      (p, i) =>
        `<figure><img src="${p.url}" alt=""><button type="button" data-drop-photo="${i}" aria-label="Remove photo">×</button></figure>`,
    )
    .join("");
}

function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      canvas.toBlob(
        (blob) => (blob ? resolve(blob) : reject(new Error("encode"))),
        "image/jpeg",
        0.82,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("read"));
    };
    img.src = url;
  });
}

function sendPrompt(text, extra = {}) {
  // Follow the new prompt down the chat, so the run card and the reply are in view.
  const chatList = document.getElementById("list");
  if (chatList) chatList.scrollTop = chatList.scrollHeight;
  sending = true;
  holdRun = true;
  sawBusy = false;
  holdSince = Date.now();
  // Shown at once, before the host has reported anything, so the card never looks idle after a send.
  setRunStage("Sending your prompt…");
  paintQueue();
  const payload = { type: "prompt", text, preset, leg: activeLeg, ...extra };
  if (pendingPhotos.length) {
    payload.images = pendingPhotos.map(({ data, name, mime }) => ({ data, name, type: mime }));
    pendingPhotos.length = 0;
    paintPhotos();
  }
  if (isManual(preset)) payload.model = pickedModel;
  ws.send(JSON.stringify(payload));
  setStatusMsg(isManual(preset) ? `Sending · ${modelShortLabel(pickedModel)}…` : "Sending · auto…");
}

function unpair() {
  localStorage.removeItem("iris.deviceToken");
  void stopNativeLink();
  stopChatPoll();
  const old = ws;
  ws = null;
  old?.close();
  sending = false;
  holdRun = false;
  queued = [];
  paintQueue();
  renderActionBar(actionBar, []);
  renderQuestions(qnBar, null);
  setGateOpen(true);
  setConnOk(false);
  setStatusMsg("Disconnected");
}

function openModelSheet() {
  const locked = !isManual(preset);
  showModelSheet(models, activeModelId(), {
    locked,
    activeLeg,
    onPick: (id) => {
      if (locked) return;
      pickedModel = id;
      localStorage.setItem("iris.model", id);
      const pickedObj = (models || []).find((m) => (m.id || m) === id);
      if (pickedObj?.leg) {
        activeLeg = pickedObj.leg;
        localStorage.setItem("iris.leg", activeLeg);
      }
      syncChips();
      pushPrefs();
    },
    onUnlockManual: () => {
      preset = "manual";
      localStorage.setItem("iris.preset", "manual");
      syncChips();
      pushPrefs();
      openModelSheet();
    },
  });
}

let lockedRepo = null;

function paintRepo(lock) {
  const prev = repoKey();
  lockedRepo = lock || lockedRepo;
  if (!lockedRepo?.name) return;
  const next = normKey(lockedRepo.path);
  const all = workspaceMap();
  if (prev === "default" && next !== "default" && !all[next]?.files?.length && all.default?.files?.length) {
    all[next] = { ...(all[next] || {}), ...all.default, files: all.default.files };
    localStorage.setItem("iris.workspace", JSON.stringify(all));
  }
  localStorage.setItem("iris.repoKey", next);
  localStorage.setItem("iris.repoName", lockedRepo.name);
  const saved = workspace();
  if (saved.mode) setMode(saved.mode);
  if (saved.composer) setComposerCollapsed(saved.composer === "collapsed");
  paintOpenFiles();
  if (prev !== next) {
    fileInventory = [];
    ws?.send(JSON.stringify({ type: "file_index" }));
  }
}

function applyPaired(msg) {
  if (msg.token) localStorage.setItem("iris.deviceToken", msg.token);
  // The host's current rungs (a tunnel URL changes when cloudflared restarts): remember them for the next walk.
  const fresh = pairedRungs(msg);
  if (fresh) localStorage.setItem("iris.rungs", JSON.stringify(fresh));
  setGateOpen(false);
  // Android: the foreground service keeps its own socket so turn notifications arrive in the background.
  // Start it only if it is not already running, so a resume does not drop a working native socket.
  if (!isNativeLinkRunning()) void startNativeLink(savedRungs(), localStorage.getItem("iris.deviceToken") || "");
  // Host preferences always apply, so a leg or model changed on the desktop is picked up on reconnect.
  applyShared(msg.prefs);
  // A device that joins in the middle of a prompt asks for the recent activity, so it can scroll back.
  ws?.send(JSON.stringify({ type: "stream_history", limit: 2 }));
  if (!quietResume) {
    // A fresh pairing: ask for web notifications and offer the Android onboarding if it is unfinished.
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
    void openOnboarding();
  }
  // A quiet resume keeps the screen, the draft and the chosen repo/leg/model exactly as they were.
  setStatusMsg(`Paired · ${activeRung}`);
  startChatPoll();
  ws?.send(JSON.stringify({ type: "chat" }));
  ws?.send(JSON.stringify({ type: "repos" }));
  ws?.send(JSON.stringify({ type: "file_index" }));
  applySnap(msg);
}

function bindSocket(socket) {
  ws = socket;
  setCliSender((msg) => ws?.send(JSON.stringify(msg)));
  setConnOk(true);
  ws.addEventListener("message", (ev) => {
    let msg;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    if (msg.type === "paired") {
      applyPaired(msg);
    } else if (msg.type === "setup_result") {
      setStatusMsg(msg.detail || "Setting up leg");
    } else if (msg.type === "cli_status_result") {
      receiveCliStatus(msg);
    } else if (msg.type === "cli_progress") {
      receiveCliProgress(msg);
    } else if (msg.type === "cli_install_result") {
      receiveCliInstallResult(msg);
    } else if (msg.type === "prefs") {
      applyShared(msg);
    } else if (msg.type === "status") {
      applySnap(msg);
    } else if (msg.type === "file") {
      showWorkspaceFile(msg);
      setStatusMsg(msg.error ? msg.error : msg.path || msg.name);
    } else if (msg.type === "changes") {
      renderChangedFiles(msg.files || [], {
        onOpen: (name) => {
          setLiveMode(false);
          ws?.send(JSON.stringify({ type: "file", name }));
        },
      });
    } else if (msg.type === "stream_history") {
      showStreamHistory(msg.turns);
    } else if (msg.type === "agent_events") {
      pushAgentEvents(msg.events);
    } else if (msg.type === "live_edit") {
      lastLiveData = msg;
      renderLiveEditPane(document.getElementById("paneLiveView"), msg, {
        pinnedFile: pinnedLiveFile,
        onPinFile: (next) => {
          pinnedLiveFile = next || null;
          ws?.send(liveRequest());
        },
        onOpenFull: (name) => {
          if (!name) return;
          setLiveMode(false);
          ws?.send(JSON.stringify({ type: "file", name }));
        },
      });
    } else if (msg.type === "turn_complete") {
      holdRun = false;
      sawBusy = false;
      sending = false;
      holdSince = 0;
      idlePollCount = 0;
      paintQueue();
      flushQueue();
      if (Date.now() - lastTurnNotifiedAt > 3000) {
        lastTurnNotifiedAt = Date.now();
        const dest = legLabel(msg.leg);
        // Fires only on the final reply: the host sends turn_complete when a turn settles.
        notifyShade(`Iris · ${dest}`, msg.text || `${msg.model || dest} replied`);
      }
    } else if (msg.type === "diff") {
      showDiff(msg);
    } else if (msg.type === "editors") {
      if (pickerQuery().trim()) renderFileHits(msg.tabs || [], pickerQuery(), { onFocus: pickFile, inventory: fileInventory });
    } else if (msg.type === "file_index") {
      fileInventory = msg.files || [];
      paintPicker();
    } else if (msg.type === "repos") {
      paintRepo(msg.lock);
      if (pendingRepos) {
        pendingRepos = false;
        showRepoSheet(msg.repos || [], msg.lock?.path || "", {
          onPick: (path) => {
            if (!path) return;
            ws?.send(JSON.stringify({ type: "repo_lock", path }));
          },
        });
      }
    } else if (msg.type === "repo_alert") {
      const banner = document.getElementById("repoAlert");
      if (!banner) return;
      const rows = msg.mismatches || [];
      if (!rows.length) {
        banner.hidden = true;
        banner.textContent = "";
        return;
      }
      banner.hidden = false;
      banner.textContent = rows
        .map((row) => `${row.program} is open on “${row.title}”, not ${msg.repo || "the locked repo"}. That program will be skipped.`)
        .join(" ");
    } else if (msg.type === "tool_approval") {
      renderActionBar(actionBar, ["Allow", "Deny"], (label) => {
        ws.send(JSON.stringify({ type: "approval", id: msg.id, decision: label }));
        renderActionBar(actionBar, []);
      });
      setStatusMsg(msg.summary || "Approve this step");
    } else if (msg.type === "history") {
      if (!pendingHistory) return;
      pendingHistory = false;
      showHistorySheet(msg.conversations || [], activeChatId, {
        error: msg.error || "",
        repo: lockedRepo?.name || "",
        onPick: (id) => {
          activeChatId = id === "unified" ? null : id;
          ws.send(JSON.stringify({ type: "chat", id }));
          setStatusMsg("Loading chat…");
        },
      });
    } else if (msg.type === "run_stage") {
      // Live stage from the host (Sending, Routing, Starting, working). Each one keeps the card up until turn_complete.
      if (msg.stage) {
        setRunStage(msg.stage);
        holdRun = true;
        if (!holdSince) holdSince = Date.now();
        paintQueue();
      }
    } else if (msg.type === "chat") {
      if (msg.id) activeChatId = msg.id;
      const activeLabel = msg.activeLabel || modelShortLabel(lastAutoModel || pickedModel || "Agent");
      renderChat(msg.items || [], itemsEl, emptyEl, {
        // Up from the moment the prompt is sent until the final reply (turn_complete clears holdRun).
        busy: Boolean(msg.busy) || holdRun,
        busySince: msg.busySince || null,
        activity: msg.activity || "",
        activeLabel,
        onOpenFile: (name) => {
          if (!name) return;
          setMode("pane");
          pinnedLiveFile = name;
          setLiveMode(true);
        },
        onStop: () => {
          sending = false;
          holdRun = false;
          sawBusy = false;
          queued = [];
          ws?.send(JSON.stringify({ type: "stop" }));
          paintQueue();
          setStatusMsg("Stop requested");
        },
        runners: msg.runners,
      });
      activeRunners = Array.isArray(msg.runners) ? msg.runners : [];
      if (msg.runStage) setRunStage(msg.runStage);
      if (msg.busy) {
        holdRun = true;
        sawBusy = true;
        idlePollCount = 0;
        paintQueue();
      } else if (holdRun && sawBusy) {
        idlePollCount += 1;
        // Only a long quiet stretch clears the run here (about two minutes of idle polls). The host's turn_complete ends it normally.
        if (idlePollCount >= 60) {
          holdRun = false;
          sawBusy = false;
          sending = false;
          holdSince = 0;
          idlePollCount = 0;
          paintQueue();
          flushQueue();
        }
      } else if (holdRun && holdSince && Date.now() - holdSince > 25000) {
        holdRun = false;
        sending = false;
        holdSince = 0;
        idlePollCount = 0;
        paintQueue();
        flushQueue();
      }
      if (Array.isArray(msg.global)) renderActionBar(actionBar, msg.global, (label) => {
        ws.send(JSON.stringify({ type: "approval", decision: label }));
        renderActionBar(actionBar, []);
      });
      if (msg.questions) renderQuestions(qnBar, msg.questions, (part) => {
        ws.send(JSON.stringify({ type: "question", ...part }));
      });
    } else if (msg.type === "prompt_result") {
      if (msg.pickedModel || msg.model) {
        const mid = msg.pickedModel || msg.model;
        if (isManual(preset)) {
          pickedModel = mid;
          localStorage.setItem("iris.model", pickedModel);
        } else {
          lastAutoModel = mid;
        }
        syncChips();
      }
      if (msg.usage) {
        usage = msg.usage;
        refreshUsage();
      }
      const dest =
        msg.leg === "antigravity" ? "Antigravity"
          : msg.leg === "pool" ? "Venice Pool"
          : msg.leg === "claude" ? "Claude Code"
          : msg.leg === "grok" ? "Grok Build"
          : "Cursor";
      const effort = msg.effort ? ` · ${msg.effort}` : "";
      const doneText = `${modelShortLabel(msg.pickedModel || msg.model || "Auto")}${effort} · ${dest}${msg.turnUsage?.totalTokens ? ` · ${msg.turnUsage.totalTokens.toLocaleString()} tokens incl. cache` : ""}${msg.turnUsage?.costUsd ? ` · $${msg.turnUsage.costUsd.toFixed(3)}` : ""}`;
      setStatusMsg(doneText);
      if (msg.stopReason === "submitted") {
        holdRun = true;
        idlePollCount = 0;
        if (!holdSince) holdSince = Date.now();
        paintQueue();
      } else {
        holdRun = false;
        sawBusy = false;
        holdSince = 0;
        idlePollCount = 0;
        lastTurnNotifiedAt = Date.now();
        // No notification here: a submitted prompt is not a reply. turn_complete notifies on the final reply.
        sending = false;
        paintQueue();
        flushQueue();
      }
      ws.send(JSON.stringify({ type: "chat", id: activeChatId || undefined }));
    } else if (msg.type === "approval") {
      renderActionBar(actionBar, msg.labels || ["Allow", "Deny"], (label) => {
        ws.send(JSON.stringify({ type: "approval", id: msg.id, decision: label }));
        renderActionBar(actionBar, []);
      });
    } else if (msg.type === "question") {
      renderQuestions(qnBar, msg.questions, (part) => {
        ws.send(JSON.stringify({ type: "question", id: msg.id, ...part }));
        if (part.part === "submit" || part.part === "skip") renderQuestions(qnBar, null);
      });
    } else if (msg.type === "error") {
      sending = false;
      holdRun = false;
      paintQueue();
      if (msg.reason === "fingerprint_mismatch") {
        localStorage.removeItem("iris.deviceToken");
        setGateOpen(true);
      }
      setStatusMsg(msg.detail || msg.reason || "error", true);
    }
  });
  socket.addEventListener("close", () => {
    if (ws !== socket) return;
    stopChatPoll();
    sending = false;
    holdRun = false;
    queued = [];
    paintQueue();
    setConnOk(false);
    ws = null;
    const token = localStorage.getItem("iris.deviceToken") || "";
    if (!token) {
      setGateOpen(true);
      setStatusMsg("Disconnected from host", true);
      return;
    }
    setGateOpen(false);
    setStatusMsg("Reconnecting…");
    const again = () => {
      if (ws) return;
      void resumeWalk(token).then((ok) => {
        if (!ok && !ws) setTimeout(again, 3000);
      });
    };
    setTimeout(again, 800);
  });
}

/** Legs sheet. Painted again when a fresh status arrives, so it never stays on an empty first paint. */
function openLegs() {
  ws?.send(JSON.stringify({ type: "status" }));
  paintLegs();
}

function paintLegs() {
  showLegsSheet(legs, {
    activeLeg,
    onAdd: (id) => {
      activeLeg = id || "cursor";
      localStorage.setItem("iris.leg", activeLeg);
      syncChips();
      pushPrefs();
      const leg = legs.find((l) => l.id === id);
      setStatusMsg(`Leg · ${leg?.label || activeLeg}`);
      if (!(leg?.connected || leg?.enabled)) {
        ws?.send(JSON.stringify({ type: "setup", leg: activeLeg }));
        showAddWizard(leg || { id, label: id, setup: "Iris is starting the tool for this leg." });
      }
    },
  });
}

const desktopApp = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
if (desktopApp && "serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) reg.unregister();
  });
} else if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("message", (ev) => {
    if (ev.data?.type === "approval") openApproval();
  });
}

function openApproval() {
  renderActionBar(actionBar, ["Allow", "Deny"], (label) => {
    ws?.send(JSON.stringify({ type: "approval", decision: label }));
    renderActionBar(actionBar, []);
    setStatusMsg(label);
  });
}

if (new URLSearchParams(location.search).has("approval")) openApproval();

function currentTheme() {
  const t = document.documentElement.dataset.theme || "cyberpunk";
  return THEMES[t] ? t : "cyberpunk";
}

/** Apply and remember a theme, and match the browser chrome color to it. */
function applyTheme(id) {
  if (!THEMES[id]) return;
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem("iris.theme", id);
  } catch {
    /* private mode: the theme still applies for this visit */
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  const color = { cyberpunk: "#07060f", hacker: "#030806", professional: "#1e1e1e" }[id];
  if (meta && color) meta.setAttribute("content", color);
  setStatusMsg(`Theme · ${THEMES[id].label}`);
}

/** Gear sheet: repo, legs, history, new chat, routing and model all live here now. */
function openPresetPicker() {
  showPresetSheet(preset, {
    onPick: (id) => {
      if (!["auto", "manual", "savings", "balanced", "performance", "max"].includes(id || "")) return;
      preset = id;
      localStorage.setItem("iris.preset", id);
      pushPrefs();
      if (!isManual(id)) lastAutoModel = null;
      syncChips();
    },
  });
}

function openHistory() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showHistorySheet([], null, { error: "Not paired. Pair with the host, then open History again." });
    return;
  }
  pendingHistory = true;
  showHistorySheet([], activeChatId, { loading: true, repo: lockedRepo?.name || "" });
  ws.send(JSON.stringify({ type: "history", leg: activeLeg }));
}

function openApprovalSheet() {
  showApprovalSheet(approval, activeLeg, (level) => {
    const next = parseApprovalLevel(level);
    if (!next) return;
    approval = next;
    localStorage.setItem("iris.approval", approval);
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "prefs", approval }));
  });
}

function openSettings() {
  showSettingsSheet({
    repoName: lockedRepo?.name || localStorage.getItem("iris.repoName") || "",
    presetName: presetLabel(preset),
    manual: isManual(preset),
    modelName: modelShortLabel(pickedModel),
    onRepo: () => {
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      pendingRepos = true;
      ws.send(JSON.stringify({ type: "repos" }));
    },
    onLegs: openLegs,
    onHistory: openHistory,
    onNew: startNewChat,
    onPreset: openPresetPicker,
    themeId: currentTheme(),
    themeName: THEMES[currentTheme()]?.label || "Cyberpunk",
    onTheme: applyTheme,
    onPermissions: isNativeApp() ? () => void openOnboarding({ force: true }) : null,
    approvalName: APPROVAL_LABELS[approval],
    onApproval: openApprovalSheet,
    onModel: () => {
      if (isManual(preset)) openModelSheet();
    },
  });
}

bindShell({
  onUnpair: unpair,
  getConn: () => !!ws && ws.readyState === WebSocket.OPEN,
  onSettings: openSettings,
  getOverflow: () => ({
    connected: !!ws && ws.readyState === WebSocket.OPEN,
    host: hostEl?.value || "",
    legs: (legs || []).map((l) => l.label || l.id || l.name).filter(Boolean),
  }),
});
syncChips();
refreshUsage();

let sendMode = localStorage.getItem("iris.sendMode") === "steer" ? "steer" : "queue";
function paintSendMode() {
  const btn = document.getElementById("sendMode");
  if (!btn) return;
  btn.dataset.mode = sendMode;
  btn.setAttribute("aria-label", `Send mode: ${SEND_MODES[sendMode].label.toLowerCase()} while the agent runs`);
  btn.title = SEND_MODES[sendMode].hint;
}
paintSendMode();
document.getElementById("sendMode")?.addEventListener("click", () => {
  showSendModeSheet(sendMode, (mode) => {
    if (!SEND_MODES[mode]) return;
    sendMode = mode;
    localStorage.setItem("iris.sendMode", mode);
    paintSendMode();
  });
});

function legLabel(leg) {
  return leg === "antigravity"
    ? "Antigravity"
    : leg === "claude"
      ? "Claude Code"
      : leg === "pool"
        ? "Venice Pool"
        : leg === "grok"
          ? "Grok Build"
          : "Cursor";
}

function markUnread() {
  setUnread(true);
}

/** Coming back to the app, or the network returning, reconnects at once instead of waiting for the retry timer. */
/** True while a reconnect runs in the background: pairing must not open onboarding or repaint the screen. */
let quietResume = false;
/** One reconnect walk at a time: every caller (resume, network, retry loop) shares the walk in flight. */
const resumeWalk = singleFlight((token) => {
  quietResume = true;
  return walkRungs(savedRungs(), "", token).finally(() => {
    quietResume = false;
  });
});
function reconnectNow() {
  if (ws) return;
  const token = localStorage.getItem("iris.deviceToken") || "";
  if (!token) return;
  void resumeWalk(token);
}
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) reconnectNow();
});
window.addEventListener("online", reconnectNow);

/** Turn-finished notification. Android WebView cannot construct Notification, so use the service worker when there is one. */
function notifyShade(title, body) {
  markUnread();
  // Backgrounded with the native link up: IrisLinkService posts this notification itself.
  if (isNativeLinkRunning() && document.hidden) return;
  if (typeof Notification === "undefined") return;
  const opts = { body, tag: "iris-turn", icon: "./icon-512.png", badge: "./icon-512.png" };
  const fire = () => {
    if (Notification.permission !== "granted") return;
    if ("serviceWorker" in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(title, opts))
        .catch(() => {
          try {
            new Notification(title, opts);
          } catch {
            /* no notification surface here */
          }
        });
      return;
    }
    try {
      const note = new Notification(title, opts);
      note.onclick = () => {
        window.focus();
        setUnread(false);
      };
    } catch {
      /* Android WebView without a service worker: the unread dot still shows */
    }
  };
  if (Notification.permission === "granted") fire();
  else if (Notification.permission !== "denied") Notification.requestPermission().then(fire);
}

async function tryPair(code, wsUrl, { silent = false, token = "" } = {}) {
  const savedToken = token || localStorage.getItem("iris.deviceToken") || "";
  if (!savedToken && !/^\d{6}$/.test(code)) {
    if (!silent) setStatusMsg("Enter the 6-digit code from the host.", true);
    return false;
  }
  if (!wsUrl.startsWith("ws://") && !wsUrl.startsWith("wss://")) {
    if (!silent) setStatusMsg("Host URL must start with ws:// or wss://", true);
    return false;
  }
  if (code) localStorage.setItem("iris.pairCode", code);
  if (!silent) setStatusMsg("Connecting…");
  try {
    const opened = await openPaired(wsUrl, code, savedToken, 8000);
    if (!opened) {
      if (!ws || ws.readyState !== WebSocket.OPEN) setConnOk(false);
      return false;
    }
    const old = ws;
    if (old && old !== opened.socket) {
      ws = null;
      old.close();
    }
    bindSocket(opened.socket);
    applyPaired(opened.msg);
    localStorage.setItem("iris.ws", wsUrl);
    return true;
  } catch (e) {
    if (!silent) {
      setStatusMsg(`Could not reach host: ${e instanceof Error ? e.message : e}`, true);
    }
    setConnOk(false);
    return false;
  }
}

form?.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  await tryPair((codeEl?.value || "").trim(), (hostEl?.value || "").trim());
});

function savedRungs() {
  try {
    const list = JSON.parse(localStorage.getItem("iris.rungs") || "[]");
    if (Array.isArray(list) && list.length) return list;
  } catch {
    /* ignore bad storage */
  }
  const url = (localStorage.getItem("iris.ws") || "ws://127.0.0.1:7842").trim();
  return [{ rung: "lan", ws: url }];
}

function isDesktop() {
  return !!(
    window.__TAURI_INTERNALS__ ||
    window.__TAURI__ ||
    location.hostname === "tauri.localhost"
  );
}

function isTunnel(rung) {
  return rung?.rung === "tunnel" || String(rung?.ws || "").startsWith("wss://");
}

/** A Tailscale address (100.x): private and stable, so it is tried before the tunnel. */
function isTailscale(rung) {
  return rung?.rung === "tailscale" || String(rung?.ws || "").startsWith("ws://100.");
}

/** Phones try Tailscale first, then the tunnel, then LAN. 127.0.0.1 is the USB reverse and dies when the cable comes out. */
function remoteOrder(rungs) {
  const usable = rungs.filter((r) => r?.ws && !String(r.ws).includes("172.31.") && !String(r.ws).includes("127.0.0.1"));
  const tailscale = usable.filter(isTailscale);
  const tunnel = usable.filter((r) => !isTailscale(r) && isTunnel(r));
  const lan = usable.filter((r) => !isTailscale(r) && !isTunnel(r));
  return [...tailscale, ...tunnel, ...lan];
}

function openPaired(wsUrl, code, token, timeoutMs) {
  return connect(wsUrl, timeoutMs).then(
    (socket) =>
      new Promise((resolve) => {
        let settled = false;
        let last = null;
        const finish = (ok) => {
          if (settled) return;
          settled = true;
          socket.removeEventListener("message", onMsg);
          socket.removeEventListener("close", onClose);
          if (!ok) socket.close();
          resolve(ok ? { socket, msg: last } : null);
        };
        const onMsg = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data));
            last = msg;
            if (msg.type === "paired") finish(true);
            else if (msg.type === "error") finish(false);
          } catch {
            /* ignore non-json */
          }
        };
        const onClose = () => finish(false);
        socket.addEventListener("message", onMsg);
        socket.addEventListener("close", onClose);
        setTimeout(() => finish(false), timeoutMs);
        socket.send(JSON.stringify(token ? { type: "pair", token } : { type: "pair", code }));
      }),
  );
}

/** Move off the tunnel only onto a real LAN address. Never onto 127.0.0.1. */
async function upgradeFromTunnel(local, code, token) {
  const held = ws;
  for (const rung of local) {
    if (!rung?.ws || String(rung.ws).includes("127.0.0.1") || ws !== held) continue;
    try {
      const opened = await openPaired(rung.ws, code, token, 2500);
      if (!opened?.socket || ws !== held) {
        opened?.socket?.close();
        continue;
      }
      ws = null;
      held.close();
      activeRung = "lan";
      bindSocket(opened.socket);
      applyPaired(opened.msg);
      localStorage.setItem("iris.ws", rung.ws);
      setStatusMsg("Paired · lan");
      return;
    } catch {
      /* stay on the tunnel */
    }
  }
}

async function walkRungs(rungs, code, token) {
  localStorage.setItem("iris.rungs", JSON.stringify(rungs));
  const order = isDesktop() ? rungs.filter((r) => r?.ws) : remoteOrder(rungs);
  if (!isDesktop()) {
    // Tailscale first. It is already the best path, so no background upgrade is needed after it connects.
    const tailnet = order.find(isTailscale);
    if (tailnet) {
      activeRung = "tailscale";
      if (await tryPair(code, tailnet.ws, { silent: true, token })) return true;
    }
    const tunnel = order.find(isTunnel);
    if (tunnel) {
      activeRung = "tunnel";
      if (await tryPair(code, tunnel.ws, { silent: true, token })) {
        void upgradeFromTunnel(
          order.filter((r) => r !== tunnel),
          code,
          token,
        );
        return true;
      }
    }
  }
  for (const rung of order) {
    if (!rung?.ws) continue;
    activeRung = String(rung.ws).includes("127.0.0.1") ? "adb" : rung.rung || "lan";
    if (await tryPair(code, rung.ws, { silent: true, token })) return true;
  }
  return false;
}

/** Auto-login: prefer live host code, else last saved localStorage pair. */
(async () => {
  if (localStorage.getItem("iris.deviceToken")) setGateOpen(false);
  let code = (localStorage.getItem("iris.pairCode") || codeEl?.value || "").trim();
  let wsUrl = (localStorage.getItem("iris.ws") || hostEl?.value || "ws://127.0.0.1:7842").trim();
  try {
    // The Android bundle ships a pair-code.json from build time with a stale tunnel: never read it as live.
    const res = isNativeApp() ? null : await fetch(`/pair-code.json?t=${Date.now()}`, { cache: "no-store" });
    if (res?.ok) {
      const live = await res.json();
      if (/^\d{6}$/.test(String(live.code || ""))) {
        code = String(live.code);
        if (typeof live.ws === "string" && live.ws.startsWith("ws")) wsUrl = live.ws;
      }
      const ladder = Array.isArray(live.rungs) ? live.rungs : [];
      if (ladder.length && (await walkRungs(ladder, code, ""))) return;
    }
  } catch {
    /* bundled apps have no pair-code.json */
  }
  if (!/^\d{6}$/.test(code)) {
    try {
      const res = await fetch(`http://127.0.0.1:8787/pair-code.json?t=${Date.now()}`, { cache: "no-store" });
      if (res.ok) {
        const live = await res.json();
        if (/^\d{6}$/.test(String(live.code || ""))) code = String(live.code);
        const ladder = Array.isArray(live.rungs) ? live.rungs : [];
        if (ladder.length && (await walkRungs(ladder, code, ""))) return;
      }
    } catch {
      /* phone server is not on this machine */
    }
  }
  if (await walkRungs(savedRungs(), code, localStorage.getItem("iris.deviceToken") || "")) return;
  if (codeEl && code) codeEl.value = code;
  if (hostEl) hostEl.value = wsUrl;
  const token = localStorage.getItem("iris.deviceToken") || "";
  if (/^\d{6}$/.test(code) || token) {
    setStatusMsg("Auto-pairing…");
    await tryPair(code, wsUrl, { silent: false });
  }
})();

document.getElementById("img")?.addEventListener("click", () => {
  document.getElementById("imgFile")?.click();
});
document.getElementById("imgFile")?.addEventListener("change", async (ev) => {
  const file = ev.target.files?.[0];
  ev.target.value = "";
  if (!file) return;
  try {
    const blob = await shrinkImage(file);
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("read"));
      reader.readAsDataURL(blob);
    });
    const data = dataUrl.slice(dataUrl.indexOf(",") + 1);
    pendingPhotos.push({ url: dataUrl, data, name: file.name || "photo.jpg", mime: "image/jpeg" });
    paintPhotos();
    setStatusMsg("Photo ready. Send when the note is ready.");
  } catch {
    setStatusMsg("Couldn't read that photo.", true);
  }
});
document.getElementById("photoStrip")?.addEventListener("click", (ev) => {
  const btn = ev.target.closest("[data-drop-photo]");
  if (!btn) return;
  pendingPhotos.splice(Number(btn.dataset.dropPhoto), 1);
  paintPhotos();
});

document.getElementById("send")?.addEventListener("click", () => {
  const text = (promptEl?.value || "").trim();
  if (!ws || (!text && !pendingPhotos.length)) return;
  promptEl.value = "";
  promptEl.dispatchEvent(new Event("input"));
  closeSheet();
  if (sending && sendMode === "queue") {
    queued.push({ id: `q${++qSeq}`, t: text });
    paintQueue();
    setStatusMsg("Queued");
    return;
  }
  // Steer: send into the run already going. The host forwards it as a follow-up turn.
  if (sending) {
    sendPrompt(text, { steer: true });
    setStatusMsg("Steering…");
    return;
  }
  sendPrompt(text);
});

function startNewChat() {
  activeChatId = null;
  renderChat([], itemsEl, emptyEl);
  sending = false;
  holdRun = false;
  idlePollCount = 0;
  queued = [];
  paintQueue();
  renderQuestions(qnBar, null);
  renderActionBar(actionBar, []);
  ws?.send(JSON.stringify({ type: "new_chat" }));
  setStatusMsg(`New chat ready in ${lockedRepo?.name || "locked repo"}`);
}

document.getElementById("paneLiveBtn")?.addEventListener("click", () => {
  setLiveMode(!liveEditOn);
});

promptEl?.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter" && !ev.shiftKey) {
    ev.preventDefault();
    document.getElementById("send")?.click();
  }
});

document.getElementById("paneOpen")?.addEventListener("click", () => {
  // Open… always lands on the file picker: leave the live feed and any open diff, and show the pane.
  setLiveMode(false);
  hideWorkspaceFile();
  if (document.body.classList.contains("files-only") === false && !document.body.classList.contains("dual-pane")) setMode("pane");
  document.getElementById("panePicker")?.classList.add("show");
  document.getElementById("panePickInput")?.focus();
  paintPicker();
  ws?.send(JSON.stringify({ type: "file_index" }));
});
document.getElementById("panePickInput")?.addEventListener("input", () => {
  paintPicker(); // instant, predictive: filter the cached inventory on every keystroke
  clearTimeout(pickTimer);
  if (!fileInventory.length) pickTimer = setTimeout(() => ws?.send(JSON.stringify({ type: "editors", leg: activeLeg, query: pickerQuery() })), 120);
});
document.getElementById("panePickInput")?.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") {
    ev.preventDefault();
    document.querySelector("#panePickHits [data-file]")?.click();
  }
});
document.getElementById("panePickGo")?.addEventListener("click", () => {
  const first = document.querySelector("#panePickHits [data-file]");
  if (first) first.click();
  else if (pickerQuery().trim()) pickFile(pickerQuery().trim());
});
document.getElementById("panePickCancel")?.addEventListener("click", () => {
  document.getElementById("panePicker")?.classList.remove("show");
});
document.getElementById("paneDiffBack")?.addEventListener("click", () => hideWorkspaceFile());
document.getElementById("tabFiles")?.addEventListener("click", () => {
  paintOpenFiles();
  syncLiveModeUi();
  ws?.send(JSON.stringify({ type: "file_index" }));
  ws?.send(JSON.stringify({ type: "changes" }));
});
document.getElementById("tabPane")?.addEventListener("click", () => {
  paintOpenFiles();
  syncLiveModeUi();
  ws?.send(JSON.stringify({ type: "file_index" }));
  ws?.send(JSON.stringify({ type: "changes" }));
});

syncLiveModeUi();
globalThis.__IRIS_PHONE_BOOT__ = true;
paintOpenFiles();
