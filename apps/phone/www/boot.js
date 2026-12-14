import { loadQueue, saveQueue } from "./queue-store.js";
import { createVoiceEngines } from "./voice-engines-controller.js";
import {
  bindShell,
  closeSheet,
  openSheet,
  setBotsUnread,
  setConnOk,
  setGateOpen,
  setMode,
  showFiles,
  getMode,
  setComposerCollapsed,
  setStatusMsg,
  setUnread,
  redrawMenu,
} from "./shell.js";
import {
  hostRestartFailureText,
  hostRestartStep,
  RESTART_RECONNECT_TRIES,
  restartBannerText,
  restartReconnectDelay,
} from "./host-restart-model.js";
import { notificationOptions, showDesktopPermissions } from "./desktop-permissions.js";
import { imageNoticeBody, turnNoticeBody } from "./notify-text.js";
import { paintSlashPreview, resolveClientSlash } from "./slash-preview.js";
import { branchStatus, branchTargetOf, canBranch } from "./branch-chat.js";
import { bindImagesTab } from "./images-tab.js";
import { glossaryHtml } from "./glossary-sheet.js";
import { setKeepAwakeEnabled, startKeepAwake } from "./wake-lock.js";
import { renderActionBar, renderQuestions, renderQueue } from "./bars-ui.js";
import { botApprovalSheetHtml } from "./bot-approval-sheet.js";
import { showDiffReviewSheet } from "./diff-sheet.js";
import { extractRenderableArtifact, openArtifactPane, triggerBase64Download } from "./artifact-pane.js";
import { showTasksSheet } from "./tasks-sheet.js";
import { showGlobalSearchSheet } from "./chat-ux.js";
import { openCommandPalette } from "./command-palette.js";
import { showScheduleBuilderSheet, showScheduleHistorySheet } from "./schedule-nl-ui.js";
import { showArenaSheet, showWorkflowCanvasSheet } from "./arena-ui.js";
import { deliverCodeIntelResult, showCodeIntelSheet } from "./code-intel-sheet.js";
import { resetKept, showDiffDeck } from "./diff-deck.js";
import { appendToDraft, createBotsTab } from "./bots-tab.js";
import { EXIT_ARM_MS, nextExitArm } from "./back-nav.js";
import { fetchUiText, newerLiveOrigin, uiPage } from "./live-ui.js";
import { readPhoto } from "./photo-shrink.js";
import { saveBotDocument } from "./bot-documents.js";
import { createChatModes } from "./plan-mode.js";
import { showCostsSheet, costsSheetShown } from "./costs-sheet.js";
import { showAutonomySheet } from "./autonomy-sheet.js";
import {
  UNREACHABLE_PROMPT,
  cloudBannerText,
  cloudImageFields,
  cloudModeBadge,
  cloudModeRowValue,
  cloudPromptFields,
  loadCloudMode,
  saveCloudMode,
  unreachableAction,
} from "./cloud-mode-model.js";
import { loadCloudDailyCap, saveCloudDailyCap, stopAndSwitchNotice } from "./cloud-budget-model.js";
import { showImportSheet } from "./import-sheet.js";
import { renderBriefingCard, shouldAlertTurnEvent } from "./briefing-card.js";
import { renderPreviewPane } from "./preview-ui.js";
import { loadRepoPreset, saveRepoPreset } from "./repo-switcher.js";
import {
  consumePendingUnpair,
  ensureNativeLink,
  isNativeApp,
  isNativeLinkRunning,
  nativeVpnActive,
  pairedRungs,
  startNativeLink,
  stopNativeLink,
  activeDesktopWindow,
  focusDesktopWindow,
} from "./native-link.js";
import { nodePlatformInfo, nodeActionMatches } from "./node-platform.js";
import { NODE_UI_ACTIONS, runNodeUiAction } from "./node-actions-ui.js";
import { REMOTE_REPLY_MS, remoteRowFor, vpnNotice } from "./onboarding-state.js";
import { hapticKindFor, playHaptic } from "./haptics.js";
import { walkFromLastGood } from "./rung-walk.js";
import { isTunnelRung, rungLabel, rungOrder } from "./rung-order.js";
import {
  openOnboarding,
  openVeniceSetupSheet,
  receiveCliInstallResult,
  receiveCliProgress,
  receiveCliStatus,
  receiveVeniceSetupResult,
  setCliSender,
  setOnboardingGithubAuth,
} from "./onboarding.js";
import { openGithubAuthWizard, receiveGithubAuthMessage } from "./github-auth.js";
import { singleFlight } from "./single-flight.js";
import { pairFailureMessage, pairOver } from "./secure-channel.js";
import {
  addressRung,
  createGistPoller,
  etagForBuild,
  fetchGistAddress,
  newerAddress,
  withTunnelRung,
} from "./tunnel-address.js";
import { escalatePayload } from "./escalate-ui.js";
import { renderChat, setRunBusy, setRunStage } from "./chat-ui.js";
import { markUnseenDivider } from "./chat-new-line.js";
import { firstUnseenIndex, loadChatSeen, markChatSeen, saveChatSeen } from "./chat-unseen.js";
import { bindVoice } from "./voice-ui.js";
import {
  renderChangedFiles,
  renderEditorTabs,
  renderFileHits,
  showDiff,
  showWorkspaceFile,
  hideWorkspaceFile,
  workspaceFileView,
} from "./files-ui.js";
import { openFileToReload } from "./files-live.js";
import {
  liveFeedLastId,
  pushAgentEvents,
  renderLiveEditPane,
  showStreamHistory,
} from "./live-edit-ui.js";
import {
  SEND_MODES,
  THEMES,
  showApprovalSheet,
  showSendModeSheet,
  showSettingsSheet,
  showCloudModeSheet,
} from "./settings-sheet.js";
import { DEFAULT_APPROVAL, parseApprovalLevel } from "./approval-model.js";
import { cleanDisabledTiers } from "./routing-tiers-model.js";
import {
  autoModelForPreset,
  isManual,
  modelShortLabel,
  renderUsageBar,
  showAddWizard,
  showHistorySheet,
  showLegsSheet,
  showLocalInstallModal,
  updateWizardStatus,
  showModelSheet,
  showPresetSheet,
  showRepoSheet,
  showUsageSheet,
} from "./tools-ui.js";
import { createCelebrator } from "./celebrate.js";
import { createLadder } from "./ladder-view.js";
import { openLadderPlanSheet, repaintLadderPlanSheet } from "./ladder-plan-view.js";
import { aboutLabel, setAboutReleaseWatch, showAboutSheet, startUpdates } from "./update-ui.js";
import { APP_VERSION, UI_VERSION } from "./app-version.js";
import { installErrorCapture, pendingBannerEntry } from "./error-report.js";
import { bindErrorBanner, openErrorReportSheet } from "./error-report-ui.js";
import {
  formatChatUsage,
  getChatUsage,
  hydrateChatUsage,
  isHighChatUsage,
  recordChatTurn,
} from "./chat-usage.js";

// Errors are caught, saved on the phone, shown in a banner, and sent to the host when a paired phone is connected.
// Installed early, so an error during start-up is kept too.
function sendClientError(entry) {
  try {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "client_error", ...entry }));
  } catch {
    /* the phone keeps its own copy; the host copy is best effort */
  }
}
const errorBanner = bindErrorBanner({ onReport: sendClientError });
installErrorCapture({
  target: window,
  storage: localStorage,
  version: APP_VERSION,
  platform: navigator.platform || "",
  onCaptured: (entry) => {
    errorBanner.show(entry);
    sendClientError(entry);
  },
});
errorBanner.show(pendingBannerEntry(localStorage));
document.addEventListener("iris:report-error", () => openErrorReportSheet({ onReport: sendClientError }));

bindVoice();

// GitHub update check at launch and every 24 hours, plus the one-time donate note after an update.
const updates = startUpdates();

// The release celebration: confetti and a cheer when a release from a repo Iris is locked to finishes (row 34).
const celebrator = createCelebrator({ status: (text) => setStatusMsg(text) });
let poolModels = [];
// The host's routing ladder (per tier and per task type), from each status message. The Settings page reads it.
let ladderPlan = null;
// The frontier ladder overlay, opened from Settings (row 35). Availability uses both connected legs and funded Venice pool models.
const ladder = createLadder({
  getLegs: () => legs,
  // Every model the host knows, each with remainingPct from the last status. Unfunded rows are kept, so they can be dimmed.
  getHostModels: () => models,
  // The routing chart draws the same per-tier order the router uses, from the last status's plan.
  getRoutingPlan: () => ladderPlan,
  getPoolModels: () => {
    const veniceDial = usage?.products?.find((p) => p.id === "venice");
    if (veniceDial && Number(veniceDial.d7Left) <= 0) return [];
    return poolModels;
  },
  onSaveFile: (doc) => ws?.send(JSON.stringify({ type: "document_save_desktop", ...doc })),
});

const form = document.getElementById("pair-form");
const codeEl = document.getElementById("gateInput");
const hostEl = document.getElementById("host");
const emptyEl = document.getElementById("empty");
const itemsEl = document.getElementById("items");
const usageBar = document.getElementById("usageBar");
const promptEl = document.getElementById("text");
const queueBar = document.getElementById("queueBar");
const actionBar = document.getElementById("actionBar");
// A bot's approval sheet answers the host with the request id and the label the owner tapped.
document.getElementById("sheet")?.addEventListener("click", (ev) => {
  const tap = ev.target.closest?.("[data-approval]");
  if (!tap) return;
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    setStatusMsg("Not connected to the host. Tap Allow again when Iris reconnects.");
    return;
  }
  ws.send(
    JSON.stringify({ type: "approval", id: tap.dataset.approval, decision: tap.dataset.decision }),
  );
  closeSheet();
  setStatusMsg(`${tap.dataset.decision} sent`);
});
const qnBar = document.getElementById("qnBar");
let sending = false;
let holdRun = false;
let sawBusy = false;
let holdSince = 0;
/** True after the owner hits Stop until the host confirms the run ended. Ignores busy rebound. */
let userStopped = false;
let queued = [];
let qSeq = 0;
// A queue saved before a drop or restart waits for the host to report idle, then sends on its own.
queued = loadQueue(localStorage).map((q) => ({ id: `q${++qSeq}`, t: q.t }));
let queueRestorePending = queued.length > 0;
let idlePollCount = 0;
let activeRunners = [];
let lastTurnNotifiedAt = 0;
// Cloud Mode: Local by default. Changes go through setCloudMode so the saved value stays in step.
let cloudMode = loadCloudMode(localStorage);
function setCloudMode(next) {
  cloudMode = saveCloudMode(localStorage, next);
  renderCloudMode();
  renderCloudCapNotice();
  return cloudMode;
}

/** Paints the header pill and the persistent cloud banner from the saved mode. Local hides the banner. */
function renderCloudMode() {
  const badge = cloudModeBadge(cloudMode);
  const pill = document.getElementById("cloudPill");
  if (pill) {
    pill.textContent = badge.text;
    pill.className = `cloudPill ${badge.tone}`;
    pill.hidden = cloudMode === "local";
  }
  const banner = document.getElementById("cloudBanner");
  if (banner) {
    const text = cloudBannerText(cloudMode);
    banner.textContent = text;
    banner.hidden = !text;
  }
}
renderCloudMode();

/**
 * The near-cap notice for the daily cloud cap (BUILD_PLAN #30). It shows only in Cloud mode, once today's cloud spend
 * is near or at the cap. The spend is the last budget summary, which is asked for again after each cloud turn.
 */
function renderCloudCapNotice() {
  const banner = document.getElementById("cloudCapBanner");
  const text = document.getElementById("cloudCapText");
  if (!banner || !text) return;
  const spentUsd = Number(lastBudgetSummary?.cloudToday?.spentUsd) || 0;
  const notice =
    cloudMode === "cloud" ? stopAndSwitchNotice({ spentUsd, capUsd: loadCloudDailyCap(localStorage) }) : { show: false };
  text.textContent = notice.show ? notice.text : "";
  banner.hidden = !notice.show;
}
document.getElementById("cloudCapSwitch")?.addEventListener("click", () => setCloudMode("local"));

// Host unreachable: after two failed reconnects the phone asks (Local) or moves on its own (Auto).
let unreachableFailures = 0;
function showUnreachable(text, prompt) {
  const el = document.getElementById("unreachableBanner");
  if (!el) return;
  document.getElementById("unreachableText").textContent = text;
  document.getElementById("unreachableSwitch").hidden = !prompt;
  document.getElementById("unreachableStay").hidden = !prompt;
  el.hidden = false;
}
function hideUnreachable() {
  unreachableFailures = 0;
  const el = document.getElementById("unreachableBanner");
  if (el) el.hidden = true;
}
function onHostUnreachable() {
  const action = unreachableAction(cloudMode);
  if (action === "none") return;
  if (action === "wait") {
    showUnreachable("Host unreachable. Auto has no cloud route yet, so sends wait until the PC host is back.", false);
    return;
  }
  showUnreachable(UNREACHABLE_PROMPT, true);
}
document.getElementById("unreachableSwitch")?.addEventListener("click", () => {
  // Cloud paths for chat and coding are not built yet (board #25). The mode changes now, and sends fail until the host returns.
  setCloudMode("cloud");
  showUnreachable("Cloud mode is on. Cloud agents are not built yet, so sends fail until the host returns.", false);
});
document.getElementById("unreachableStay")?.addEventListener("click", hideUnreachable);
let liveEditOn = localStorage.getItem("iris.liveEdit") !== "off";
let pinnedLiveFile = null;
let lastLiveData = null;

/** Live-edit request. `since` is the newest feed block already on screen, so the host sends only new ones. */
function liveRequest() {
  return JSON.stringify({
    type: "live_edit",
    file: pinnedLiveFile || undefined,
    since: liveFeedLastId(),
  });
}

/** The one place the live flag changes. Remembers the choice, so a reload does not bring the feed back. */
let previewOn = false;
let previewState = { port: 5173, path: "/", ports: [], html: "", error: "", loading: false };

function setLiveMode(on) {
  liveEditOn = Boolean(on);
  if (liveEditOn) previewOn = false;
  try {
    localStorage.setItem("iris.liveEdit", liveEditOn ? "on" : "off");
  } catch {
    /* private mode: the choice holds for this visit */
  }
  syncLiveModeUi();
}

function setPreviewMode(on) {
  previewOn = Boolean(on);
  if (previewOn) liveEditOn = false;
  syncLiveModeUi();
  if (previewOn && ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "preview_probe" }));
    paintPreview();
  }
}

function paintPreview() {
  renderPreviewPane(document.getElementById("panePreviewView"), previewState, {
    onSelectPort: (port) => {
      previewState = { ...previewState, port, loading: true, error: "" };
      paintPreview();
      ws?.send(JSON.stringify({ type: "preview_fetch", port, path: previewState.path }));
    },
    onLoadPath: (port, path) => {
      previewState = { ...previewState, port, path, loading: true, error: "" };
      paintPreview();
      ws?.send(JSON.stringify({ type: "preview_fetch", port, path }));
    },
    onProbe: () => ws?.send(JSON.stringify({ type: "preview_probe" })),
  });
}

function syncLiveModeUi() {
  const pane = document.getElementById("paneView");
  const btn = document.getElementById("paneLiveBtn");
  const prevBtn = document.getElementById("panePreviewBtn");
  pane?.classList.toggle("live-mode", liveEditOn);
  pane?.classList.toggle("preview-mode", previewOn);
  btn?.classList.toggle("on", liveEditOn);
  prevBtn?.classList.toggle("on", previewOn);
  if (liveEditOn && ws?.readyState === WebSocket.OPEN) ws.send(liveRequest());
}

document
  .getElementById("panePreviewBtn")
  ?.addEventListener("click", () => setPreviewMode(!previewOn));

/** The pinned run card follows the run state at once: up on send, down on the final reply. */
function refreshRunPin() {
  // The stage belongs to one turn: once the turn is over, the next one starts from "Sending…".
  if (!holdRun) setRunStage("");
  setRunBusy(holdRun);
}

let planSteps = [];
let planDismissedSig = localStorage.getItem("iris.planDismissedSig") || "";
let lastCheckpoint = null;
let cachedBots = [];
let cachedSchedules = [];

const botsTab = createBotsTab(document.getElementById("botsView"), {
  onLoadThread: (id) => ws?.send(JSON.stringify({ type: "bot_thread", id })),
  // Picking a bot asks the host for its conversation, so the thread is ready when the bot opens.
  onSelectBot: (id) => ws?.send(JSON.stringify({ type: "bot_thread", id })),
  onClearThread: (id) => ws?.send(JSON.stringify({ type: "bot_thread_clear", id })),
  // A document chip asks the host for the file's bytes; the reply opens the save dialog (see document_data below).
  onSaveDocument: ({ botId, id }) => ws?.send(JSON.stringify({ type: "document_get", botId, id })),
  onSaveLocalDocument: (doc) => ws?.send(JSON.stringify({ type: "document_save_desktop", ...doc })),
  onPreviewDocument: ({ botId, id }) => ws?.send(JSON.stringify({ type: "document_get", botId, id, inline: true })),
  onListBotFiles: (id) => ws?.send(JSON.stringify({ type: "bot_files_list", id })),
  onOpenBotFile: (id, file) => {
    const hasTauri = typeof window.__TAURI_INTERNALS__?.invoke === "function";
    const isLocalDesktop = Boolean(
      hasTauri ||
        window.__TAURI_INTERNALS__ ||
        window.__TAURI__ ||
        window.location?.hostname === "tauri.localhost" ||
        window.location?.hostname === "127.0.0.1" ||
        window.location?.hostname === "localhost",
    );
    ws?.send(
      JSON.stringify({
        type: isLocalDesktop ? "bot_file_open" : "bot_file_get",
        id,
        kind: file.kind,
        ...(hasTauri ? { resolveOnly: true } : {}),
        ...(file.relPath ? { path: file.relPath } : {}),
        ...(file.docId ? { docId: file.docId } : {}),
      }),
    );
  },
  onRunBot: (id, text, images = []) => {
    ws?.send(JSON.stringify({ type: "bot_run", id, text, images }));
    setStatusMsg("Bot is thinking…");
  },
  onDeleteBot: (id) => ws?.send(JSON.stringify({ type: "bot_delete", id })),
  onSaveSchedule: (s) => ws?.send(JSON.stringify({ type: "schedule_save", ...s })),
  onDeleteSchedule: (id) => ws?.send(JSON.stringify({ type: "schedule_delete", id })),
  onRunSchedule: (id) => {
    ws?.send(JSON.stringify({ type: "schedule_run_now", id }));
    setStatusMsg("Running scheduled bot…");
  },
  onSaveBotWithSchedule: (bundle) =>
    ws?.send(JSON.stringify({ type: "bot_save_bundle", ...bundle })),
  // Routines: the host runs them on its own. A save, a delete or a run answers with a routines_list.
  onSaveRoutine: (routine) => ws?.send(JSON.stringify({ type: "routine_save", ...routine })),
  onDeleteRoutine: (id) => ws?.send(JSON.stringify({ type: "routine_delete", id })),
  onRunRoutine: (id) => {
    ws?.send(JSON.stringify({ type: "routine_run_now", id }));
    setStatusMsg("Running routine…");
  },
  onNotice: (text, err) => setStatusMsg(text, err),
  // The routing tiers a bot form shows are the coding chat's own list, so a switch in either place is one switch.
  onTiers: (off) => {
    disabledTiers = cleanDisabledTiers(off);
    localStorage.setItem("iris.disabledTiers", JSON.stringify(disabledTiers));
    pushTiers();
    botsTab.setTiers(disabledTiers);
  },
  // Share to chat: the bot reply goes into the coding chat draft. Dual pane keeps the bot beside the chat;
  // a full-screen Bots tab switches to the chat so the draft can be read and sent.
  onShareToChat: (text) => {
    if (!promptEl) return;
    promptEl.value = appendToDraft(promptEl.value, text);
    promptEl.dispatchEvent(new Event("input", { bubbles: true }));
    if (!getMode().dual) setMode("chat");
    setStatusMsg("Shared to the coding chat. Edit it, then Send.");
  },
});

let costsSheetOpen = false;
let usageSheetOpen = false;
let lastBudgetSummary = null;
let lastCostLeaderboard = null;
let lastCostReplay = null;
let lastWorkspaceScan = null;
let activeCostsTab = "budget";
let activeCostsWin = "weekly";
let activeCostsCat = "repos";
let briefingDismissed = true;

function hostOpen() {
  return !!ws && ws.readyState === WebSocket.OPEN;
}

function costsActions() {
  return {
    onSave: (patch) => ws?.send(JSON.stringify({ type: "budget_save", ...patch })),
    onFlushDigest: () => ws?.send(JSON.stringify({ type: "digest_flush" })),
    onCostReplay: () => ws?.send(JSON.stringify({ type: "cost_replay" })),
    onCloudCap: (capUsd) => {
      saveCloudDailyCap(localStorage, capUsd);
      renderCloudCapNotice();
      if (costsSheetVisible()) renderCostsSheet();
    },
    onCloudLocal: () => {
      setCloudMode("local");
      if (costsSheetVisible()) renderCostsSheet();
    },
    onImport: () => {
      costsSheetOpen = false;
      openImportSheet();
    },
    onQuickStart: () => {
      costsSheetOpen = false;
      openOnboarding?.({ force: true });
    },
    replay: lastCostReplay,
  };
}

/** The unified Costs sheet (Budget + Leaderboard) is on screen. */
const costsSheetVisible = () => costsSheetOpen && costsSheetShown();

function renderCostsSheet() {
  showCostsSheet(lastBudgetSummary || {}, lastCostLeaderboard, {
    activeTab: activeCostsTab,
    win: activeCostsWin,
    cat: activeCostsCat,
    actions: costsActions(),
    cloud: { capUsd: loadCloudDailyCap(localStorage), modeOn: cloudMode === "cloud" },
    onRefresh: () => {
      ws?.send(JSON.stringify({ type: "budget_get" }));
      ws?.send(JSON.stringify({ type: "cost_leaderboard" }));
    },
    onStateChange: ({ activeTab, win, cat }) => {
      activeCostsTab = activeTab;
      activeCostsWin = win;
      activeCostsCat = cat;
    },
  });
}

/** Settings → Costs: show cached numbers immediately, then ask the host for fresh ones. */
function openCostsSheet(tab = "budget") {
  if (!hostOpen()) {
    setStatusMsg("Not connected to the computer yet. Pair, then open Costs again.", true);
    return;
  }
  activeCostsTab = tab;
  costsSheetOpen = true;
  renderCostsSheet();
  ws.send(JSON.stringify({ type: "budget_get" }));
  ws.send(JSON.stringify({ type: "cost_leaderboard" }));
}

/** The Import sheet is on screen (its Sync button is only drawn there). */
const importSheetShown = () => !!document.querySelector("#sheet.open [data-import-sync]");

function paintImportSheet(scan, extra = {}) {
  showImportSheet(scan, {
    ...extra,
    offline: !hostOpen(),
    onSync: () => {
      if (!hostOpen()) return paintImportSheet(scan);
      paintImportSheet(scan, { syncing: true });
      ws.send(JSON.stringify({ type: "workspace_import" }));
    },
    onRefresh: () => {
      if (!hostOpen()) return paintImportSheet(scan);
      paintImportSheet(null, { loading: true });
      ws.send(JSON.stringify({ type: "workspace_scan" }));
    },
  });
}

function openImportSheet() {
  paintImportSheet(lastWorkspaceScan, { loading: !lastWorkspaceScan });
  if (hostOpen()) ws.send(JSON.stringify({ type: "workspace_scan" }));
}

function openDiffReview() {
  ws?.send(JSON.stringify({ type: "diff_review" }));
}

function refreshBotsTabData() {
  ws?.send(JSON.stringify({ type: "bots_list" }));
  ws?.send(JSON.stringify({ type: "schedules_list" }));
  ws?.send(JSON.stringify({ type: "routines_list" }));
  ws?.send(JSON.stringify({ type: "bot_ladder" }));
  ws?.send(JSON.stringify({ type: "skills_list" }));
  if (window.Capacitor?.Plugins?.IrisLink?.applyOtaUi) {
    ws?.send(JSON.stringify({ type: "ui_sync_check", uiHash: localStorage.getItem("iris.uiHash") || "" }));
  }
}

function paintQueue() {
  saveQueue(localStorage, queued);
  refreshRunPin();
  renderQueue(
    queueBar,
    { queued, busy: false, runners: activeRunners, planSteps, lastCheckpoint },
    (act) => {
      if (act.action === "dismissPlan") {
        planDismissedSig = JSON.stringify(planSteps);
        localStorage.setItem("iris.planDismissedSig", planDismissedSig);
        planSteps = [];
        paintQueue();
        return;
      }
      if (act.action === "stop") {
        sending = false;
        holdRun = false;
        sawBusy = false;
        userStopped = true;
        // Keep the queued prompts: Stop cancels the active run only.
        planSteps = [];
        ws?.send(JSON.stringify({ type: "stop" }));
        void playHaptic("stop");
        paintQueue();
        setStatusMsg("Stop requested");
        return;
      }
      if (act.action === "diff") {
        ws?.send(JSON.stringify({ type: "diff_review" }));
        return;
      }
      if (act.action === "rewind") {
        ws?.send(JSON.stringify({ type: "rewind", id: act.id }));
        lastCheckpoint = null;
        paintQueue();
        setStatusMsg("Rewinding to checkpoint…");
        return;
      }
      if (act.action === "remove") queued = queued.filter((q) => q.id !== act.id);
      paintQueue();
    },
  );
}

function flushQueue() {
  if (sending || holdRun || !queued.length || !ws || ws.readyState !== WebSocket.OPEN) return;
  const next = queued.shift();
  paintQueue();
  sendPrompt(next.t);
}

let ws = null;
/** The Voices sheet and its host messages. Sends through the open socket. */
const voiceEngines = createVoiceEngines({
  send: (msg) => ws?.send(JSON.stringify(msg)),
  setStatus: (text, isError) => setStatusMsg(text, isError),
});
window.addEventListener("iris:voices-open", () => voiceEngines.open());
/** The host's remote-access status (RemoteStatus), from the paired, status and remote_access messages. */
let remoteStatus = null;
/** A Remote access tap that waits for the host, its reply timer, and the note the row shows when a tap cannot be sent. */
let remotePending = null;
let remoteReplyTimer = null;
let remoteNotice = null;
/** The host answered a Remote access tap: the row shows its state now, and an old note no longer applies. */
function settleRemoteRow() {
  clearTimeout(remoteReplyTimer);
  remotePending = null;
  remoteNotice = null;
  redrawMenu("settings-system");
}
/** The repo's commands with their descriptions, from the host (slash_commands). Null until the first list arrives. */
let slashCommands = null;
/** Which agents can branch a chat, as the host last reported. Null until it answers. */
let branchCaps = null;
/** Set while the phone clears its own chat view after the host started a branch. */
let branchingHere = false;
/** True while the glossary sheet waits for the command list to arrive. */
let glossaryWaiting = false;
/** The host's release watch switch: { on }. Off until the owner turns it on. */
let releaseWatchStatus = null;
let chatPoll = null;
let usagePoll = null;
let legs = [];
let models = [];
let usage = null;
let pickedModel = localStorage.getItem("iris.model") || "grok-4.7:medium";
let preset = (() => {
  const p = localStorage.getItem("iris.preset");
  const now = p === "performance" ? "balanced" : p === "max" ? "expensive" : p;
  return ["auto", "manual", "savings", "balanced", "expensive"].includes(now || "") ? now : "auto";
})();
/** Routing tiers switched off in the Routing menu. The host keeps the copy that counts. */
let disabledTiers = (() => {
  try {
    return cleanDisabledTiers(JSON.parse(localStorage.getItem("iris.disabledTiers") || "[]"));
  } catch {
    return [];
  }
})();
botsTab.setTiers(disabledTiers);
let lastAutoModel = null;
let activeChatId = null;
let lastChatMsg = null;
let lastSnapshotId = null;

function refreshRevertTurnBtn() {
  const btn = document.getElementById("revertTurnBtn");
  if (btn) btn.hidden = !lastSnapshotId;
}

function refreshChatUsagePill() {
  const pill = document.getElementById("chatUsagePill");
  if (!pill) return;
  const u = getChatUsage(activeChatId);
  const high = isHighChatUsage(u);
  pill.textContent = high ? `⚠ ${formatChatUsage(u)}` : formatChatUsage(u);
  pill.classList.toggle("high", high);
}
let editorTabs = [];
/** The file a live refresh is reloading. Its reply repaints quietly, and only if that file is still open. */
let refreshingFile = null;
let fileInventory = [];
let pickTimer = 0;
const pickerQuery = () => document.getElementById("panePickInput")?.value || "";
const paintPicker = () =>
  renderFileHits(editorTabs, pickerQuery(), { onFocus: pickFile, inventory: fileInventory });
/** Ask the host for a file and make sure the pane can show it (live mode hides the file view). */
let browseRepoPath = "";
function requestFile(name) {
  if (!name) return;
  if (refreshingFile === name) refreshingFile = null;
  rememberOpen(name);
  setLiveMode(false);
  showFiles();
  ws?.send(JSON.stringify({ type: "file", name, ...(browseRepoPath ? { repo: browseRepoPath } : {}) }));
  setStatusMsg(`Opening ${name}…`);
}
function pickFile(name) {
  document.getElementById("panePicker")?.classList.remove("show");
  document.getElementById("panePickHits")?.classList.remove("show");
  requestFile(name);
}

function paintOpenFiles() {
  const names = loadOpenFiles();
  editorTabs = names.map((name, i) => ({ name, label: name, disk: true, active: i === 0 }));
  renderEditorTabs(editorTabs, { onFocus: focusEditor });
}

function normKey(path) {
  return String(path || "default")
    .replace(/\\/g, "/")
    .replace(/\/+$/, "")
    .toLowerCase();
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
// The -----New----- line in the open chat. Where it goes is fixed when the chat is first drawn, so later items do not move it.
let chatSeen = loadChatSeen(localStorage);
let newLineSession = { chat: null, at: -1 };
/** Draws the chat, puts the New line above the first item the person has not seen, and marks every item seen. */
function drawChat(items, itemsEl, emptyEl, opts) {
  renderChat(items, itemsEl, emptyEl, opts);
  const key = activeChatId || "unified";
  if (newLineSession.chat !== key) {
    newLineSession = { chat: key, at: firstUnseenIndex(chatSeen[key], items.length) };
  }
  const seen = markChatSeen(chatSeen, key, items.length);
  if (seen !== chatSeen) {
    chatSeen = seen;
    saveChatSeen(localStorage, chatSeen);
  }
  markUnseenDivider(itemsEl, items, newLineSession.at, opts);
}
// Search asks the host for the chat list first. This flag marks that the next history reply belongs to Search.
let pendingSearch = false;
function openThreadSearch() {
  if (ws?.readyState !== WebSocket.OPEN) {
    setStatusMsg("Connect to host first.", true);
    return;
  }
  pendingSearch = true;
  ws.send(JSON.stringify({ type: "history" }));
}
/** A chat picked in Search opens the way a chat picked in History does. */
function openChatFromSearch(id) {
  activeChatId = id === "unified" ? null : id;
  refreshChatUsagePill();
  ws?.send(JSON.stringify({ type: "chat", id }));
  setStatusMsg("Loading chat…");
}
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
  const modes = ["auto", "manual", "savings", "balanced", "expensive"];
  const named = prefs.preset === "performance" ? "balanced" : prefs.preset === "max" ? "expensive" : prefs.preset;
  if (modes.includes(named)) {
    preset = named;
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
  if (Array.isArray(prefs.disabledTiers)) {
    disabledTiers = cleanDisabledTiers(prefs.disabledTiers);
    localStorage.setItem("iris.disabledTiers", JSON.stringify(disabledTiers));
  } else if (disabledTiers.length) {
    // The host has no saved list yet (older host, or a fresh state file). Hand it this phone's choice so it survives.
    pushTiers();
  }
  syncChips();
  botsTab.setTiers(disabledTiers);
}

function pushPrefs() {
  // Approval must travel with the other prefs: otherwise the phone can show Turbo while the host still asks.
  ws?.send(
    JSON.stringify({
      type: "prefs",
      preset,
      model: pickedModel,
      leg: activeLeg,
      approval,
    }),
  );
}

function pushTiers() {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "prefs", disabledTiers }));
}

function activeModelId() {
  return isManual(preset)
    ? pickedModel
    : autoModelForPreset(preset, lastAutoModel, activeLeg, models);
}

function syncChips() {}

function refreshUsage() {
  renderUsageBar(usageBar, usage, {
    onOpen: (data, chipId) => {
      usageSheetOpen = true;
      showUsageSheet(data, { onLeaderboard: () => openCostsSheet("leaderboard") });
      ws?.send(JSON.stringify({ type: "status" }));
  ws?.send(JSON.stringify({ type: "github_auth_status" }));
    },
  });
  // Auto-repaint the usage sheet when fresh status arrives and it is still open
  if (usageSheetOpen) {
    if (document.querySelector("#sheet.open .uSheetCard")) {
      showUsageSheet(usage, { onLeaderboard: () => openCostsSheet("leaderboard") });
    } else {
      usageSheetOpen = false;
    }
  }
}

function stopChatPoll() {
  if (chatPoll) clearInterval(chatPoll);
  chatPoll = null;
  if (usagePoll) clearInterval(usagePoll);
  usagePoll = null;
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
  usagePoll = setInterval(() => {
    if (ws?.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: "status" }));
  }, 30_000);
}

function focusEditor(name) {
  requestFile(name);
}

let githubAuth = null;

function syncLegAuthBanner() {
  const el = document.getElementById("legAuthBanner");
  if (!el) return;
  const lost = (legs || []).filter((l) => l.authLost);
  const ghNeedsAuth = githubAuth && (githubAuth.authLost || !githubAuth.authenticated);
  if (!lost.length && !ghNeedsAuth) {
    el.setAttribute("hidden", "");
    el.innerHTML = "";
    return;
  }
  const parts = [];
  if (lost.length) {
    const names = lost.map((l) => l.label || l.id).join(", ");
    parts.push(`<span>⚠ Authorization lost for: <b>${names.replace(/[<>&"]/g, "")}</b></span>`);
  }
  if (ghNeedsAuth) {
    const ghMsg = githubAuth.authLost
      ? "⚠ GitHub authorization expired/rejected"
      : "⚠ GitHub not connected (needed for Argus &amp; repo bots)";
    parts.push(`<span>${ghMsg}</span>`);
  }
  const btns = lost
    .map(
      (l) =>
        `<button type="button" data-reauth-leg="${String(l.id).replace(/[^a-z0-9_-]/gi, "")}">Reauthorize ${String(l.label || l.id).replace(/[<>&"]/g, "")}</button>`,
    )
    .join("");
  const ghBtn = ghNeedsAuth
    ? `<button type="button" data-gh-wizard="1">${githubAuth.authLost ? "Reauthorize GitHub" : "Connect GitHub"}</button>`
    : "";
  el.innerHTML = `${parts.join(" · ")}<span class="labBtns">${btns}${ghBtn}</span>`;
  el.removeAttribute("hidden");
  el.querySelectorAll("[data-reauth-leg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-reauth-leg");
      if (!id) return;
      ws?.send(JSON.stringify({ type: "reauth_leg", leg: id }));
      setStatusMsg(`Reauthorizing ${id}…`);
    });
  });
  el.querySelectorAll("[data-gh-wizard]").forEach((btn) => {
    btn.addEventListener("click", () => {
      openGithubAuthWizard((m) => ws?.send(JSON.stringify(m)), githubAuth);
    });
  });
}

function applySnap(payload) {
  legs = payload.legs || [];
  if (payload.githubAuth) {
    githubAuth = payload.githubAuth;
    setOnboardingGithubAuth(githubAuth);
  }
  syncLegAuthBanner();
  if (document.querySelector("#sheet.open h3")?.textContent === "Legs") paintLegs();
  models = payload.models || models;
  if (Array.isArray(payload.poolModels)) poolModels = payload.poolModels;
  if (payload.ladderPlan) ladderPlan = payload.ladderPlan;
  // The routing ladder page and the model ladder chart show what was open when they were drawn, so repaint them now.
  repaintLadderPlanSheet(ladderPlan);
  ladder.refresh();
  if (payload.usage) usage = payload.usage;
  // Do not let host credit-best overwrite the tier→model mapping.
  if (payload.pickedModel && isManual(preset)) pickedModel = payload.pickedModel;
  syncChips();
  refreshUsage();
}

function connect(wsUrl, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(wsUrl);
    // Sealed control frames arrive as bytes, so ask for an ArrayBuffer rather than a Blob.
    socket.binaryType = "arraybuffer";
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

// Condensed chat view: show only first prompt and final response
let chatCondensed = false;
try {
  chatCondensed = localStorage.getItem("iris.chatCondensed") === "1";
} catch {
  /* localStorage may be unavailable on restricted origins */
}

/** Build the full renderChat option set once so every re-render uses the same handlers. */
function chatRenderOptions(msg) {
  const activeLabel =
    msg.activeLabel || modelShortLabel(lastAutoModel || pickedModel || "Agent");
  askBranchCapsOnce();
  return {
    canBranchItem: (it) => Boolean(branchTargetOf(it, branchCaps)),
    // Up from the moment the prompt is sent until the final reply (turn_complete clears holdRun).
    busy: userStopped ? false : Boolean(msg.busy) || holdRun,
    busySince: msg.busySince || null,
    activity: msg.activity || "",
    activeLabel,
    condensed: chatCondensed,
    onToggleCondensed: toggleChatCondensed,
    onOpenFile: (name) => {
      if (!name) return;
      showFiles();
      pinnedLiveFile = name;
      setLiveMode(true);
    },
    onFixFailure: (trace) => {
      if (!trace || ws?.readyState !== 1) return;
      chatModes.setMode("debug");
      sendPrompt(`Diagnose and fix this failing check:\n\n\`\`\`\n${trace}\n\`\`\``, {
        mode: "debug",
      });
    },
    onEscalate: () => {
      if (ws?.readyState !== 1) return;
      sending = true;
      holdRun = true;
      sawBusy = false;
      holdSince = Date.now();
      setRunStage("Running again on a stronger model…");
      paintQueue();
      ws.send(JSON.stringify(escalatePayload(preset, activeLeg)));
      void playHaptic("send");
      setStatusMsg("Sending · stronger model…");
    },
    onStop: () => {
      sending = false;
      holdRun = false;
      sawBusy = false;
      userStopped = true;
      // Keep the queued prompts: Stop cancels the active run only.
      ws?.send(JSON.stringify({ type: "stop" }));
      void playHaptic("stop");
      paintQueue();
      setStatusMsg("Stop requested");
    },
    runners: msg.runners,
  };
}

function toggleChatCondensed() {
  chatCondensed = !chatCondensed;
  try {
    localStorage.setItem("iris.chatCondensed", chatCondensed ? "1" : "0");
  } catch {
    /* localStorage may be unavailable on restricted origins */
  }
  const condensedBtn = document.getElementById("chatCondensedBtn");
  if (condensedBtn) condensedBtn.textContent = `Condensed: ${chatCondensed ? "On" : "Off"}`;
  if (lastChatMsg) {
    drawChat(lastChatMsg.items || [], itemsEl, emptyEl, chatRenderOptions(lastChatMsg));
  }
}

const chatModes = createChatModes({
  btnEl: document.getElementById("planModeBtn"),
  barEl: document.getElementById("planBar"),
  promptEl,
  onSavePlan: (title, steps) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "plan_save", title, steps }));
    setStatusMsg("Saving plan to BUILD_PLAN.md…");
  },
  onRunStep: (stepPrompt) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    sendPrompt(stepPrompt, { mode: "agent", planMode: false });
  },
  onQueueSteps: (stepPrompts) => {
    if (!ws || ws.readyState !== WebSocket.OPEN || !stepPrompts.length) return;
    const [first, ...rest] = stepPrompts;
    for (const s of rest) queued.push({ id: `q${++qSeq}`, t: s });
    paintQueue();
    if (sending) {
      queued.unshift({ id: `q${++qSeq}`, t: first });
      paintQueue();
    } else {
      sendPrompt(first, { mode: "agent", planMode: false });
    }
    setStatusMsg(`Queued ${stepPrompts.length} plan steps for step-by-step execution`);
  },
  onApplySandbox: (id) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "sandbox_apply", id }));
    setStatusMsg("Applying sandbox diff to repo…");
  },
  onDiscardSandbox: (id) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "sandbox_discard", id }));
    setStatusMsg("Discarded sandbox diff.");
  },
});

function sendPrompt(text, extra = {}) {
  const slashUi = !extra.skipClientSlash
    ? resolveClientSlash(text, { canBranch: canBranch(branchCaps, activeLeg) })
    : null;
  if (slashUi) {
    if (slashUi.action === "new_chat") startNewChat();
    else if (slashUi.action === "branch_chat")
      ws?.send(JSON.stringify({ type: "branch_chat", leg: activeLeg }));
    else if (slashUi.action === "diff_review") openDiffReview();
    else if (slashUi.action === "import_sheet") openImportSheet();
    else if (slashUi.action === "model_sheet") {
      if (slashUi.arg) {
        const q = slashUi.arg.toLowerCase();
        const hit = (models || []).find(
          (m) =>
            String(m.id || "")
              .toLowerCase()
              .includes(q) ||
            String(m.label || "")
              .toLowerCase()
              .includes(q),
        );
        if (hit) {
          preset = "manual";
          pickedModel = hit.id;
          localStorage.setItem("iris.preset", preset);
          localStorage.setItem("iris.model", pickedModel);
          syncChips();
          setStatusMsg(`Model set to ${modelShortLabel(pickedModel)}`);
          return;
        }
      }
      openModelSheet();
    }
    return;
  }
  // Follow the new prompt down the chat, so the run card and the reply are in view.
  const chatList = document.getElementById("list");
  if (chatList) chatList.scrollTop = chatList.scrollHeight;
  userStopped = false;
  sending = true;
  holdRun = true;
  sawBusy = false;
  holdSince = Date.now();
  // Shown at once, before the host has reported anything, so the card never looks idle after a send.
  const activeMode = extra.mode || chatModes.getMode();
  const usePlan = extra.planMode ?? activeMode === "plan";
  chatModes.noteUserTopic(text);
  if (activeMode === "agent") setRunStage("Sending your prompt…");
  else setRunStage(chatModes.stageLabel());
  paintQueue();
  let activeCodingSkills = [];
  try {
    activeCodingSkills = JSON.parse(localStorage.getItem("iris.codingSkills") || "[]");
  } catch {
    activeCodingSkills = [];
  }

  const payload = {
    type: "prompt",
    text,
    preset,
    leg: activeLeg,
    mode: activeMode,
    planMode: usePlan,
    skills: activeCodingSkills,
    // Cloud mode locks the prompt to a cloud path on the host, with the daily cap when one is set (BUILD_PLAN #29, #30).
    ...cloudPromptFields(cloudMode, loadCloudDailyCap(localStorage)),
    ...extra,
  };
  if (pendingPhotos.length) {
    payload.images = pendingPhotos.map(({ data, name, mime }) => ({ data, name, type: mime }));
    pendingPhotos.length = 0;
    paintPhotos();
  }
  if (isManual(preset)) payload.model = pickedModel;
  ws.send(JSON.stringify(payload));
  void playHaptic("send");
  const photoCount = payload.images?.length ?? 0;
  const photoNote = photoCount ? ` · ${photoCount} photo${photoCount === 1 ? "" : "s"}` : "";
  setStatusMsg(
    (isManual(preset) ? `Sending · ${modelShortLabel(pickedModel)}` : "Sending · auto") +
      `${photoNote}…`,
  );
}

/** Set from the moment the host accepts a restart until the phone is paired again. */
let restartingHost = false;
let restartBannerTimer = null;

/**
 * Shows the Restart Host progress strip. The status line is clipped and hidden once paired, so this strip is the only
 * feedback a restart gets. A non-sticky strip (success, cancel) clears itself; tapping any strip clears it.
 */
function showRestartBanner(text, tone = "busy", sticky = true) {
  const el = document.getElementById("restartBanner");
  if (!el) {
    setStatusMsg(text, tone === "err");
    return;
  }
  clearTimeout(restartBannerTimer);
  el.textContent = text;
  el.className = tone;
  el.hidden = false;
  if (!sticky) restartBannerTimer = setTimeout(hideRestartBanner, 4000);
}

function hideRestartBanner() {
  clearTimeout(restartBannerTimer);
  const el = document.getElementById("restartBanner");
  if (el) el.hidden = true;
}

document.getElementById("restartBanner")?.addEventListener("click", hideRestartBanner);

function sendHostRestart(force = false) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showRestartBanner("Not connected to the host. Reconnect, then try again.", "err");
    return;
  }
  showRestartBanner(restartBannerText("asking"));
  ws.send(JSON.stringify({ type: "host_restart", force }));
}

/**
 * Waits for the host to come back, then pairs again: the saved device token first, and the saved 6-digit code if the
 * token is refused. Tries for about a minute, since the host needs a few seconds to start.
 */
async function reconnectAfterHostRestart() {
  const code = localStorage.getItem("iris.pairCode") || "";
  for (let attempt = 0; attempt < RESTART_RECONNECT_TRIES; attempt++) {
    await new Promise((r) => setTimeout(r, restartReconnectDelay(attempt)));
    const token = localStorage.getItem("iris.deviceToken") || "";
    // Nothing to pair with: the person has to enter the code again, so stop waiting.
    if (!token && !/^\d{6}$/.test(code)) break;
    showRestartBanner(restartBannerText("reconnecting", attempt));
    quietResume = true;
    let paired = false;
    try {
      paired = await walkRungs(savedRungs(), code, token);
    } finally {
      quietResume = false;
    }
    if (paired) {
      restartingHost = false;
      showRestartBanner(restartBannerText("done"), "ok", false);
      return;
    }
  }
  restartingHost = false;
  setConnOk(false);
  showRestartBanner("The host did not come back. Restart it on the computer, then try again.", "err");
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
    disabledTiers,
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
  if (
    prev === "default" &&
    next !== "default" &&
    !all[next]?.files?.length &&
    all.default?.files?.length
  ) {
    all[next] = { ...(all[next] || {}), ...all.default, files: all.default.files };
    localStorage.setItem("iris.workspace", JSON.stringify(all));
  }
  localStorage.setItem("iris.repoKey", next);
  localStorage.setItem("iris.repoName", lockedRepo.name);
  const saved = workspace();
  if (saved.mode) setMode(saved.mode, { side: saved.side });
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
  // The secret gist that holds this device's sealed tunnel address, for a walk off the LAN.
  if (typeof msg.remote?.gist === "string" && msg.remote.gist)
    localStorage.setItem("iris.gist", msg.remote.gist);
  setGateOpen(false);
  // Android: the foreground service keeps its own socket so turn notifications arrive in the background.
  // Start it only if it is not already running, so a resume does not drop a working native socket.
  if (!isNativeLinkRunning())
    void startNativeLink(savedRungs(), localStorage.getItem("iris.deviceToken") || "", savedGist());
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
  ws?.send(JSON.stringify({ type: "status" }));
  ws?.send(JSON.stringify({ type: "github_auth_status" }));
  ws?.send(JSON.stringify({ type: "chat", id: activeChatId || undefined }));
  ws?.send(JSON.stringify({ type: "repos" }));
  ws?.send(JSON.stringify({ type: "file_index" }));
  refreshBotsTabData();
  applySnap(msg);
}

function bindSocket(socket) {
  ws = socket;
  setCliSender((msg) => ws?.send(JSON.stringify(msg)));
  setConnOk(true);
  hideUnreachable();
  ws.addEventListener("message", (ev) => {
    let msg;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    void playHaptic(hapticKindFor(msg.type));
    // paired and status carry the host's remote-access state; a remote_access message is the new state itself.
    if (msg.remoteAccess !== undefined) remoteStatus = msg.remoteAccess;
    if (msg.type === "remote_access") remoteStatus = msg;
    if (msg.type === "remote_access") settleRemoteRow();
    else if (msg.remoteAccess !== undefined) {
      // A status snapshot is not an answer to a tap, so a waiting hint stays. It does clear an old note.
      remoteNotice = null;
      redrawMenu("settings-system");
    }
    if (msg.releaseWatch !== undefined) releaseWatchStatus = msg.releaseWatch;
    if (msg.type === "release_watch") releaseWatchStatus = msg;
    setAboutReleaseWatch(releaseWatchStatus?.on === true);
    if (msg.type === "release") celebrator.onRelease(msg);
    if (msg.type === "paired") {
      if (msg.chatUsage) hydrateChatUsage(msg.chatUsage);
      refreshChatUsagePill();
      applyPaired(msg);
      refreshBotsTabData();
    } else if (msg.type === "setup_result") {
      setStatusMsg(msg.detail || "Setting up leg");
    } else if (msg.type === "cli_status_result") {
      receiveCliStatus(msg);
    } else if (msg.type === "cli_progress") {
      receiveCliProgress(msg);
    } else if (msg.type === "cli_install_result") {
      receiveCliInstallResult(msg);
    } else if (msg.type === "venice_status_result") {
      updateWizardStatus(msg);
    } else if (msg.type === "venice_setup_result") {
      receiveVeniceSetupResult(msg);
      updateWizardStatus(msg);
    } else if (
      msg.type === "github_auth_status_result" ||
      msg.type === "github_auth_login_progress" ||
      msg.type === "github_auth_save_result"
    ) {
      if (msg.githubAuth) githubAuth = msg.githubAuth;
      if (msg.status) githubAuth = msg.status;
      setOnboardingGithubAuth(githubAuth);
      syncLegAuthBanner();
      receiveGithubAuthMessage(msg);
    } else if (msg.type === "prefs") {
      applyShared(msg);
    } else if (msg.type === "skills_result" || msg.type === "skill_saved" || msg.type === "skill_deleted") {
      if (Array.isArray(msg.skills)) {
        botsTab.setSkills(msg.skills);
        const wrap = document.getElementById("chatSkillsList");
        if (wrap) {
          let sel = [];
          try { sel = JSON.parse(localStorage.getItem("iris.codingSkills") || "[]"); } catch { sel = []; }
          wrap.innerHTML = msg.skills
            .map((s) => {
              const on = sel.includes(s.name);
              return `<button type="button" class="iconTitleBtn${on ? " on" : ""}" data-coding-skill="${String(s.name).replace(/"/g, "")}" title="${String(s.description || "").replace(/"/g, "")}" style="font-size:11px;padding:3px 8px">${on ? "✓ " : ""}${String(s.name).replace(/[<>&]/g, "")}</button>`;
            })
            .join("");
          wrap.querySelectorAll("[data-coding-skill]").forEach((b) => {
            b.addEventListener("click", () => {
              const name = b.getAttribute("data-coding-skill");
              if (!name) return;
              sel = sel.includes(name) ? sel.filter((x) => x !== name) : [...sel, name];
              localStorage.setItem("iris.codingSkills", JSON.stringify(sel));
              ws?.send(JSON.stringify({ type: "skills_list" }));
            });
          });
        }
      }
      if (msg.type === "skill_saved") {
        setStatusMsg(msg.ok ? `Saved skill ${msg.skill?.name || ""}` : `Skill error: ${msg.error || "failed"}`);
      }
    } else if (msg.type === "ui_bundle" && msg.uiHash && msg.files) {
      const capOta = window.Capacitor?.Plugins?.IrisLink?.applyOtaUi;
      if (typeof capOta === "function" && localStorage.getItem("iris.uiHash") !== msg.uiHash) {
        void capOta({ uiHash: msg.uiHash, files: msg.files })
          .then(() => {
            localStorage.setItem("iris.uiHash", msg.uiHash);
            window.location.reload();
          })
          .catch(() => {});
      }
    } else if (msg.type === "status") {
      applySnap(msg);
      refreshUsage();
    } else if (msg.type === "reauth_leg_result") {
      applySnap(msg);
      setStatusMsg(msg.ok ? `${msg.leg} reauthorized.` : `${msg.leg}: ${msg.detail || "reauth failed"}`);
      if (msg.openSetup) {
        const legObj = (msg.legs || legs || []).find((l) => l.id === msg.leg) || {
          id: msg.leg,
          label: msg.leg,
          setup: msg.detail || "Configure API key or start LiteLLM proxy.",
        };
        showAddWizard(legObj, { send: (m) => ws?.send(JSON.stringify(m)) });
      }
    } else if (msg.type === "file") {
      if (refreshingFile && msg.name === refreshingFile) {
        // A live reload: repaint in place, quietly, and only if the reader still has that file open.
        refreshingFile = null;
        if (workspaceFileView().name === msg.name) showWorkspaceFile(msg, { keepScroll: true });
      } else {
        showWorkspaceFile(msg);
        setStatusMsg(msg.error ? msg.error : msg.path || msg.name);
      }
    } else if (msg.type === "changes") {
      renderChangedFiles(msg.files || [], {
        onOpen: requestFile,
      });
    } else if (msg.type === "files_refresh") {
      // An agent turn changed these files: the list updates, and an open file that changed reloads.
      const files = msg.files || [];
      renderChangedFiles(files, { onOpen: requestFile });
      const { view, name } = workspaceFileView();
      const again = openFileToReload({ view, openName: name, changed: files });
      if (again && ws) {
        refreshingFile = again;
        ws.send(JSON.stringify({ type: "file", name: again }));
      }
    } else if (msg.type === "stream_history") {
      showStreamHistory(msg.turns);
    } else if (msg.type === "agent_events") {
      pushAgentEvents(msg.events);
    } else if (typeof msg.type === "string" && msg.type.startsWith("image_")) {
      imagesTab?.handle(msg);
      // Same words in every mode: no prompt, engine or picture on the lock screen.
      if ((msg.type === "image_done" || msg.type === "image_recipe_done") && document.hidden)
        notifyShade("Iris", imageNoticeBody());
    } else if (msg.type === "branch_caps") {
      branchCaps = msg.legs || null;
    } else if (msg.type === "branch_chat_ack") {
      if (msg.ok) {
        // The host already started the new chat as a branch. Telling it again would drop the branch.
        branchingHere = true;
        startNewChat();
      }
      setStatusMsg(branchStatus(msg, lockedRepo?.name), !msg.ok);
    } else if (msg.type === "slash_commands") {
      slashCommands = msg.commands || [];
      paintSlashPreview(
        document.getElementById("slashPreview"),
        promptEl?.value || "",
        slashCommands,
      );
      if (glossaryWaiting) openGlossary();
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
    } else if (msg.type === "run_stopped") {
      userStopped = true;
      holdRun = false;
      sawBusy = false;
      sending = false;
      holdSince = 0;
      idlePollCount = 0;
      setRunStage("");
      paintQueue();
      setStatusMsg("Stopped");
    } else if (msg.type === "turn_complete") {
      const wasStopped = userStopped || msg.stopReason === "cancelled";
      holdRun = false;
      sawBusy = false;
      sending = false;
      holdSince = 0;
      idlePollCount = 0;
      paintQueue();
      // Cloud mode: this turn may have spent cloud money, so ask for today's total again (the near-cap notice reads it).
      if (cloudMode === "cloud") ws?.send(JSON.stringify({ type: "budget_get" }));
      // After Stop, keep the latch until a chat poll shows the host idle, so a busy flap cannot
      // bounce the card or flush the kept queue into the still-draining cancelled turn.
      if (wasStopped) {
        userStopped = true;
        setStatusMsg("Stopped");
      } else {
        userStopped = false;
        flushQueue();
        if (
          shouldAlertTurnEvent("turn_complete", {
            quietActive: Boolean(lastBudgetSummary?.config?.quietHours?.enabled),
          }) &&
          Date.now() - lastTurnNotifiedAt > 3000
        ) {
          lastTurnNotifiedAt = Date.now();
          const dest = legLabel(msg.leg);
          // Fires only on the final reply: the host sends turn_complete when a turn settles.
          notifyShade(`Iris · ${dest}`, turnNoticeBody(msg, dest));
        }
      }
    } else if (msg.type === "diff") {
      showDiff(msg);
    } else if (msg.type === "editors") {
      if (pickerQuery().trim())
        renderFileHits(msg.tabs || [], pickerQuery(), {
          onFocus: pickFile,
          inventory: fileInventory,
        });
    } else if (msg.type === "file_index") {
      fileInventory = msg.files || [];
      paintPicker();
    } else if (msg.type === "repos") {
      paintRepo(msg.lock);
      if (Array.isArray(msg.repos)) {
        botsTab.setRepos(msg.repos.filter((r) => r.cloned && r.path).map((r) => r.name));
      }
      const sel = document.getElementById("paneRepoSelect");
      if (sel && Array.isArray(msg.repos)) {
        const cur = browseRepoPath || "";
        sel.innerHTML =
          `<option value="">${String(msg.lock?.name || "Current repo").replace(/[<>&]/g, "")} (locked)</option>` +
          msg.repos
            .filter((r) => r.cloned && r.path && r.path !== msg.lock?.path)
            .map(
              (r) =>
                `<option value="${String(r.path).replace(/"/g, "&quot;")}"${cur === r.path ? " selected" : ""}>${String(r.name).replace(/[<>&]/g, "")} (read-only)</option>`,
            )
            .join("");
      }
      if (pendingRepos) {
        pendingRepos = false;
        showRepoSheet(msg.repos || [], msg.lock?.path || "", {
          onPick: (path) => {
            if (!path) return;
            if (lockedRepo?.path) saveRepoPreset(lockedRepo.path, preset);
            const savedRepoPreset = loadRepoPreset(path);
            if (savedRepoPreset) {
              preset = savedRepoPreset;
              localStorage.setItem("iris.preset", preset);
              syncChips();
            }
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
        .map(
          (row) =>
            `${row.program} is open on “${row.title}”, not ${msg.repo || "the locked repo"}. That program will be skipped.`,
        )
        .join(" ");
    } else if (msg.type === "plan_update") {
      const incoming = Array.isArray(msg.steps) ? msg.steps : [];
      const sig = JSON.stringify(incoming);
      planSteps = incoming.length && sig === planDismissedSig ? [] : incoming;
      paintQueue();
    } else if (msg.type === "checkpoint_ready") {
      lastCheckpoint = msg.checkpoint || null;
      paintQueue();
    } else if (msg.type === "diff_review") {
      showDiffReviewSheet(msg, {
        onRevert: (path) => ws?.send(JSON.stringify({ type: "diff_revert_file", path })),
        onCommit: (message) => ws?.send(JSON.stringify({ type: "diff_commit", message })),
        onRewind: (id) => {
          ws?.send(JSON.stringify({ type: "rewind", id }));
          setStatusMsg("Rewinding to checkpoint…");
        },
        onDeck: () => {
          resetKept();
          ws?.send(JSON.stringify({ type: "diff_hunks" }));
        },
      });
    } else if (msg.type === "diff_hunks") {
      showDiffDeck(msg.hunks, {
        onRevert: (path, id) => ws?.send(JSON.stringify({ type: "diff_revert_hunk", path, id })),
        onComment: (hunk) => {
          if (!promptEl || !hunk) return;
          setMode("chat");
          promptEl.value = `In ${hunk.path} (${hunk.header}), please adjust this hunk:\n`;
          promptEl.focus();
        },
      });
    } else if (msg.type === "diff_action_result") {
      setStatusMsg(msg.message || (msg.ok ? "Done" : "Failed"), !msg.ok);
    } else if (msg.type === "bots_list") {
      cachedBots = Array.isArray(msg.bots) ? msg.bots : [];
      botsTab.setBots(cachedBots, msg.saved || null);
    } else if (msg.type === "schedules_list") {
      cachedSchedules = Array.isArray(msg.schedules) ? msg.schedules : [];
      botsTab.setSchedules(cachedSchedules);
    } else if (msg.type === "routines_list") {
      botsTab.setRoutines(Array.isArray(msg.routines) ? msg.routines : []);
    } else if (msg.type === "bot_ladder") {
      botsTab.setModels(Array.isArray(msg.ladder) ? msg.ladder : []);
    } else if (msg.type === "bot_thread") {
      botsTab.setThread(msg.id, msg.entries, Boolean(msg.speak));
      // A thread from a request carries the reply still being written. A broadcast without it leaves that reply alone.
      if ("live" in msg) botsTab.setLive(msg.id, msg.live ?? null);
    } else if (msg.type === "bot_live") {
      // A reply being written. It is shown in its thread and never notifies: only a finished turn does.
      botsTab.setLive(msg.id, msg.live ?? null);
    } else if (msg.type === "bot_busy") {
      botsTab.setBusy(msg.id, Boolean(msg.busy));
    } else if (msg.type === "document_data") {
      if (msg.inline) {
        botsTab.setDocumentPreview(msg.id, `data:${msg.mime || "image/png"};base64,${msg.base64}`);
        return;
      }
      saveBotDocument(msg, globalThis, {
        onHostSave: ({ filename, base64 }) => {
          ws?.send(JSON.stringify({ type: "document_save_desktop", filename, base64 }));
        },
      })
        .then((status) =>
          setStatusMsg(
            status === "saved"
              ? `Saved ${msg.filename}.`
              : status === "downloaded"
                ? `Downloaded ${msg.filename}.`
                : "Save cancelled.",
          ),
        )
        .catch((err) => setStatusMsg(`Save failed: ${err?.message || err}`, true));
    } else if (msg.type === "document_saved_desktop") {
      setStatusMsg(`Saved ${msg.filename} to ${msg.path || "Downloads"}.`);
    } else if (msg.type === "document_save_cancelled") {
      setStatusMsg("Save cancelled.");
    } else if (msg.type === "bot_files") {
      botsTab.setBotFiles(msg.id, msg.files);
    } else if (msg.type === "bot_file_data") {
      saveBotDocument(msg, globalThis, {
        onHostSave: ({ filename, base64 }) =>
          ws?.send(JSON.stringify({ type: "document_save_desktop", filename, base64 })),
      })
        .then((status) =>
          setStatusMsg(status === "saved" || status === "downloaded" ? `Opened ${msg.filename}.` : "Cancelled."),
        )
        .catch((err) => setStatusMsg(`Open failed: ${err?.message || err}`, true));
    } else if (msg.type === "bot_file_opened") {
      if (msg.path && typeof window.__TAURI_INTERNALS__?.invoke === "function") {
        window.__TAURI_INTERNALS__
          .invoke("open_local_file", { path: msg.path })
          .then(() => setStatusMsg(`Opened ${msg.filename}.`))
          .catch((err) => setStatusMsg(`Open failed: ${err}`, true));
      } else {
        setStatusMsg(`Opened ${msg.filename}.`);
      }
    } else if (msg.type === "bot_file_error") {
      setStatusMsg(msg.error || "Could not open file.", true);
    } else if (msg.type === "bot_unread") {
      if (!document.body.classList.contains("bots-only")) setBotsUnread(true);
      notifyShade(msg.title || `Iris · ${msg.name || "Bot"}`, msg.body || "Reply ready");
    } else if (msg.type === "node_action") {
      // A targeted action is answered only by the named shell, so an agent can
      // drive the desktop and the phone independently instead of racing them.
      const reply = (res) =>
        ws.send(JSON.stringify({ type: "node_action_result", id: msg.id, ...res }));
      const mine = nodeActionMatches(msg.target);
      if (mine && NODE_UI_ACTIONS.includes(msg.action)) {
        reply(runNodeUiAction(msg));
      } else if (!mine) {
        /* targeted at another connected node: stay silent, never return here */
      } else {
        void (async () => {
          try {
            if (msg.action === "node_capabilities") {
              const info = await nodePlatformInfo();
              reply({
                ok: true,
                data: JSON.stringify({
                  ...info,
                  actions: [...NODE_UI_ACTIONS, "focus_window", "active_window"],
                }),
              });
            } else if (msg.action === "clipboard_read") {
              const clip = await navigator.clipboard.readText();
              reply({ ok: true, data: clip });
            } else if (msg.action === "open_url" && msg.url) {
              window.open(msg.url, "_blank", "noopener");
              reply({ ok: true, data: `Opened ${msg.url}` });
            } else if (msg.action === "notify") {
              notifyShade("Iris · Agent", String(msg.text || "Notification"));
              reply({ ok: true, data: "Notified" });
            } else if (msg.action === "focus_window") {
              const ok = await focusDesktopWindow();
              reply(
                ok
                  ? { ok: true, data: "Focused" }
                  : { ok: false, error: "focus unavailable on this shell" },
              );
            } else if (msg.action === "active_window") {
              const title = await activeDesktopWindow();
              reply({ ok: true, data: title });
            } else {
              reply({ ok: false, error: "Unsupported action" });
            }
          } catch (err) {
            reply({ ok: false, error: String(err) });
          }
        })();
      }
    } else if (msg.type === "budget_summary") {
      lastBudgetSummary = msg;
      renderCloudCapNotice();
      // Repaint the unified Costs sheet only when it is on screen; never hijack another sheet.
      if (costsSheetVisible()) renderCostsSheet();
      else costsSheetOpen = costsSheetShown();
    } else if (msg.type === "cost_replay") {
      lastCostReplay = msg;
      if (costsSheetVisible()) renderCostsSheet();
    } else if (msg.type === "cost_leaderboard") {
      lastCostLeaderboard = msg;
      if (costsSheetVisible() && activeCostsTab === "leaderboard") renderCostsSheet();
    } else if (msg.type === "host_restart_result") {
      const step = hostRestartStep(msg);
      if (step === "confirm") {
        if (confirm("A turn is running. Restarting the host stops it. Restart anyway?")) {
          sendHostRestart(true);
        } else {
          showRestartBanner(restartBannerText("cancelled"), "info", false);
        }
      } else if (step === "restarting") {
        restartingHost = true;
        showRestartBanner(restartBannerText("restarting"));
      } else {
        showRestartBanner(hostRestartFailureText(msg), "err");
      }
    } else if (voiceEngines.handle(msg)) {
      // Voice engine messages are handled in voice-engines-controller.js.
    } else if (msg.type === "local_models_result") {
      lastLocalModels = msg.models || [];
      if (document.querySelector("#sheet.open [data-leg]")) paintLegs();
    } else if (msg.type === "local_model_install_done" || msg.type === "local_model_uninstall_done") {
      setStatusMsg(msg.ok ? msg.message || "Done." : msg.message || "Local model action failed.", !msg.ok);
      ws?.send(JSON.stringify({ type: "local_models_list" }));
    } else if (msg.type === "local_model_progress") {
      const pct = Math.max(0, Math.min(100, Number(msg.pct) || 0));
      const detail = msg.detail || msg.phase || "working…";
      if (msg.stage === "manager") {
        const fill = document.getElementById("mgrFill");
        const pctEl = document.getElementById("mgrPct");
        const st = document.getElementById("mgrStatus");
        if (fill) fill.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (st) st.textContent = detail;
      } else {
        const fill = document.getElementById("mdlFill");
        const pctEl = document.getElementById("mdlPct");
        const st = document.getElementById("mdlStatus");
        if (fill) fill.style.width = `${pct}%`;
        if (pctEl) pctEl.textContent = `${pct}%`;
        if (st) st.textContent = detail;
      }
      const logEl = document.getElementById("installLog");
      if (logEl) {
        const ts = new Date().toLocaleTimeString([], { hour12: false });
        logEl.textContent += `\n[${ts}] [${msg.stage || "model"} ${pct}%] ${detail}`;
        logEl.scrollTop = logEl.scrollHeight;
      }
      setStatusMsg(`${msg.modelId}: ${detail}`);
    } else if (msg.type === "chat_images_result") {
      setStatusMsg(`Generated ${msg.count || 3} option(s) via ${msg.model || "auto"}`);
    } else if (msg.type === "autonomy_state") {
      showAutonomySheet(msg, {
        onSaveFile: (file, content) => ws?.send(JSON.stringify({ type: "autonomy_save_file", file, content })),
        onSaveChannels: (config) => ws?.send(JSON.stringify({ type: "channels_save", config })),
        onTestChannels: () => ws?.send(JSON.stringify({ type: "channels_test" })),
      });
    } else if (msg.type === "autonomy_saved") {
      setStatusMsg(msg.ok ? `Saved ${msg.file}.` : msg.error || "Save failed.", !msg.ok);
    } else if (msg.type === "channels_config") {
      if (msg.saved) setStatusMsg("Saved channel webhooks.");
    } else if (msg.type === "channels_test_result") {
      setStatusMsg(msg.sent > 0 ? `Test ping sent to ${msg.sent} channel(s).` : "No channels configured.", msg.sent === 0);
    } else if (msg.type === "workspace_scan") {
      lastWorkspaceScan = msg;
      // Repaint only the Import sheet; a scan answer must not replace another sheet the person opened.
      if (importSheetShown()) paintImportSheet(msg);
    } else if (msg.type === "workspace_import") {
      lastWorkspaceScan = msg.scan || lastWorkspaceScan;
      const failed = msg.ok === false;
      if (importSheetShown()) {
        paintImportSheet(lastWorkspaceScan, {
          statusNote: failed
            ? msg.summary || "Import failed."
            : `Saved to repo memory. ${msg.summary || ""}`.trim(),
        });
      } else
        setStatusMsg(failed ? "Import failed." : "Workspace setup saved to repo memory.", failed);
    } else if (msg.type === "morning_briefing") {
      if (!briefingDismissed) {
        renderBriefingCard(document.getElementById("briefingCard"), msg, {
          onDigest: () => ws?.send(JSON.stringify({ type: "digest_flush" })),
          onDiff: openDiffReview,
          onImport: openImportSheet,
          onDismiss: () => {
            briefingDismissed = true;
          },
        });
      }
    } else if (msg.type === "preview_probe") {
      const ports = Array.isArray(msg.ports) ? msg.ports : [];
      const firstLive = ports.find((p) => p.live)?.port;
      previewState = { ...previewState, ports, ...(firstLive ? { port: firstLive } : {}) };
      paintPreview();
      if (firstLive && !previewState.html) {
        previewState = { ...previewState, loading: true };
        paintPreview();
        ws?.send(
          JSON.stringify({ type: "preview_fetch", port: firstLive, path: previewState.path }),
        );
      }
    } else if (msg.type === "preview_fetch") {
      previewState = {
        ...previewState,
        port: msg.port || previewState.port,
        path: msg.path || previewState.path,
        loading: false,
        html: msg.ok ? msg.html || "" : "",
        error: msg.ok ? "" : msg.error || `HTTP ${msg.status}`,
      };
      paintPreview();
    } else if (msg.type === "morning_digest") {
      if (msg.text) {
        setMode("bots");
        setStatusMsg(`Morning Digest (${msg.count} items)`);
        openSheet(
          `<h3>Morning Digest</h3><div class="setGuide" style="white-space:pre-wrap">${msg.text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c])}</div><button type="button" class="opt" data-close><span class="lbl">OK</span></button>`,
        );
      }
    } else if (msg.type === "tool_approval" && msg.bot) {
      // A bot's step opens as a sheet, because the chat's action bar is out of sight on the Bots tab.
      openSheet(botApprovalSheetHtml(msg));
      setStatusMsg(msg.summary || "Approve this step");
    } else if (msg.type === "tool_approval") {
      const info = {
        ...msg,
        bot: msg.bot || "Iris",
        summary: msg.summary || "Approve agent step",
        detail: msg.detail || msg.summary || "An agent step requested permission to proceed.",
      };
      openSheet(botApprovalSheetHtml(info));
      renderActionBar(actionBar, ["Allow", "Deny"], (label) => {
        ws.send(JSON.stringify({ type: "approval", id: msg.id, decision: label }));
        renderActionBar(actionBar, []);
        closeSheet();
      });
      setStatusMsg(info.summary);
    } else if (msg.type === "history" && pendingSearch) {
      pendingSearch = false;
      showGlobalSearchSheet(msg.conversations || [], openChatFromSearch);
    } else if (msg.type === "history") {
      if (!pendingHistory) return;
      pendingHistory = false;
      showHistorySheet(msg.conversations || [], activeChatId, {
        error: msg.error || "",
        repo: lockedRepo?.name || "",
        onPick: (id) => {
          activeChatId = id === "unified" ? null : id;
          refreshChatUsagePill();
          ws.send(JSON.stringify({ type: "chat", id }));
          setStatusMsg("Loading chat…");
        },
      });
    } else if (msg.type === "run_stage") {
      // Live stage from the host (Sending, Routing, Starting, working). Each one keeps the card up until turn_complete.
      // After Stop, ignore stage flaps so the card does not bounce back while cancel drains.
      if (msg.stage && !userStopped) {
        setRunStage(msg.stage);
        holdRun = true;
        if (!holdSince) holdSince = Date.now();
        paintQueue();
      }
    } else if (msg.type === "chat") {
      if (msg.id) activeChatId = msg.id;
      refreshChatUsagePill();
      const activeLabel =
        msg.activeLabel || modelShortLabel(lastAutoModel || pickedModel || "Agent");
      // After a reconnect, send the restored queue once the host is idle. turn_complete flushes the rest.
      if (queueRestorePending && !msg.busy && !holdRun && !sending) {
        queueRestorePending = false;
        flushQueue();
      }
      lastChatMsg = { ...msg, activeLabel };
      drawChat(msg.items || [], itemsEl, emptyEl, chatRenderOptions(lastChatMsg));
      activeRunners = Array.isArray(msg.runners) ? msg.runners : [];
      if (msg.runStage && !userStopped) setRunStage(msg.runStage);
      if (msg.busy && !userStopped) {
        holdRun = true;
        sawBusy = true;
        idlePollCount = 0;
        paintQueue();
      } else if (!msg.busy && userStopped) {
        userStopped = false;
        holdRun = false;
        sawBusy = false;
        sending = false;
        paintQueue();
        flushQueue();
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
      } else if (holdRun && !userStopped && holdSince && Date.now() - holdSince > 25000) {
        // Never flush the kept queue on the 25s watchdog after Stop.
        holdRun = false;
        sending = false;
        holdSince = 0;
        idlePollCount = 0;
        paintQueue();
        flushQueue();
      }
      if (Array.isArray(msg.global))
        renderActionBar(actionBar, msg.global, (label) => {
          ws.send(JSON.stringify({ type: "approval", decision: label }));
          renderActionBar(actionBar, []);
        });
      if (msg.questions)
        renderQuestions(qnBar, msg.questions, (part) => {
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
      if (msg.stopReason !== "submitted" && (msg.turnUsage || msg.text || msg.detail)) {
        recordChatTurn(activeChatId, msg.turnUsage);
        refreshChatUsagePill();
        if (msg.snapshotId) {
          lastSnapshotId = msg.snapshotId;
          refreshRevertTurnBtn();
        }
      }
      const dest =
        msg.leg === "antigravity"
          ? "Antigravity"
          : msg.leg === "pool"
            ? "Venice Pool"
            : msg.leg === "claude"
              ? "Claude Code"
              : msg.leg === "grok"
                ? "Grok Build"
                : "Cursor";
      const effort = msg.effort ? ` · ${msg.effort}` : "";
      const elapsedSec = msg.elapsedMs ? ` · ${(msg.elapsedMs / 1000).toFixed(1)}s` : "";
      const doneText = `${modelShortLabel(msg.pickedModel || msg.model || "Auto")}${effort} · ${dest}${elapsedSec}${msg.turnUsage?.totalTokens ? ` · ${msg.turnUsage.totalTokens.toLocaleString()} tokens incl. cache` : ""}${msg.turnUsage?.costUsd ? ` · $${msg.turnUsage.costUsd.toFixed(3)}` : ""}`;
      setStatusMsg(doneText);
      if (msg.stopReason === "submitted") {
        holdRun = true;
        idlePollCount = 0;
        if (!holdSince) holdSince = Date.now();
        paintQueue();
      } else if (
        userStopped ||
        msg.stopReason === "cancelled" ||
        msg.stopReason === "interrupted"
      ) {
        // Stop / cancel: keep the latch and the queue. turn_complete / idle chat clears them.
        // Flushing here would send the next prompt into a still-draining cancelled turn.
        holdRun = false;
        sawBusy = false;
        holdSince = 0;
        idlePollCount = 0;
        sending = false;
        userStopped = true;
        paintQueue();
        setStatusMsg("Stopped");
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
      if (msg.text || msg.detail) chatModes.ingestReply(msg.text || msg.detail, msg.mode);
      ws.send(JSON.stringify({ type: "chat", id: activeChatId || undefined }));
    } else if (msg.type === "plan_saved") {
      chatModes.markSaved(msg.count || 0);
      setStatusMsg(`Added ${msg.count || 0} plan steps to BUILD_PLAN.md`);
    } else if (msg.type === "sandbox_result") {
      chatModes.setSandboxResult({ id: msg.id, files: msg.files || [], diff: msg.diff || "" });
      setStatusMsg(`🌿 Sandbox diff ready (${(msg.files || []).length} file(s))`);
    } else if (msg.type === "sandbox_applied") {
      setStatusMsg(msg.detail || "Applied sandbox changes to repo.");
      ws.send(JSON.stringify({ type: "changes" }));
    } else if (msg.type === "sandbox_discarded") {
      setStatusMsg("Discarded sandbox diff.");
    } else if (msg.type === "revert_turn_result") {
      setStatusMsg(msg.message || (msg.ok ? "Reverted last turn." : "Revert failed."), !msg.ok);
      if (msg.ok) {
        lastSnapshotId = null;
        refreshRevertTurnBtn();
        ws.send(JSON.stringify({ type: "changes" }));
      }
    } else if (msg.type === "lsp_query_result") {
      deliverCodeIntelResult(msg);
    } else if (msg.type === "tasks_list_result") {
      showTasksSheet(msg.tasks || [], {
        onKill: (id) => ws.send(JSON.stringify({ type: "task_kill", id })),
        onRefresh: () => ws.send(JSON.stringify({ type: "tasks_list" })),
      });
    } else if (msg.type === "export_reply_result") {
      if (msg.ok && msg.dataBase64) {
        triggerBase64Download(msg.fileName || "iris-export", msg.mime, msg.dataBase64);
        setStatusMsg(`Exported ${msg.fileName}`);
      } else {
        setStatusMsg(msg.error || "Export failed", true);
      }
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
    } else if (msg.type === "error" && msg.reason === "remote_access_unavailable") {
      // The host has no remote-access switch: say so in the row, and stop waiting for an answer.
      clearTimeout(remoteReplyTimer);
      remotePending = null;
      remoteNotice = "This computer has no remote access switch yet. Update the host, then try again.";
      redrawMenu("settings-system");
    } else if (msg.type === "error") {
      sending = false;
      holdRun = false;
      sawBusy = false;
      holdSince = 0;
      idlePollCount = 0;
      paintQueue();
      if (msg.reason === "fingerprint_mismatch") {
        localStorage.removeItem("iris.deviceToken");
        void stopNativeLink();
        queued = [];
        queueRestorePending = false;
        paintQueue();
        setGateOpen(true);
      }
      setStatusMsg(msg.detail || msg.reason || "error", true);
      // Host failures used to leave the queue stuck with no turn_complete. Flush unless Stop is holding it.
      if (!userStopped) flushQueue();
    }
  });
  socket.addEventListener("close", () => {
    if (ws !== socket) return;
    stopChatPoll();
    sending = false;
    holdRun = false;
    // The queue survives a dropped socket. Only Stop, New chat and Unpair clear it.
    queueRestorePending = queued.length > 0;
    paintQueue();
    setConnOk(false);
    ws = null;
    if (restartingHost) {
      void reconnectAfterHostRestart();
      return;
    }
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
        if (!ok && !ws) {
          unreachableFailures += 1;
          if (unreachableFailures === 2) onHostUnreachable();
          setTimeout(again, 3000);
        }
      });
    };
    setTimeout(again, 800);
  });
}

let lastLocalModels = [];
/** Legs sheet. Painted again when a fresh status arrives, so it never stays on an empty first paint. */
function openLegs() {
  ws?.send(JSON.stringify({ type: "status" }));
  ws?.send(JSON.stringify({ type: "github_auth_status" }));
  ws?.send(JSON.stringify({ type: "local_models_list" }));
  paintLegs();
}

function paintLegs() {
  showLegsSheet(legs, {
    activeLeg,
    preset,
    localModels: lastLocalModels,
    onInstallLocal: (modelId) => {
      showLocalInstallModal(modelId);
      ws?.send(JSON.stringify({ type: "local_model_install", modelId }));
      setStatusMsg(`Installing ${modelId}…`);
    },
    onUninstallLocal: (modelId) => {
      ws?.send(JSON.stringify({ type: "local_model_uninstall", modelId }));
      setStatusMsg(`Removing ${modelId}…`);
    },
    onAdd: (id) => {
      activeLeg = id || "cursor";
      localStorage.setItem("iris.leg", activeLeg);
      syncChips();
      pushPrefs();
      const leg = legs.find((l) => l.id === id);
      if (leg?.authLost) {
        ws?.send(JSON.stringify({ type: "reauth_leg", leg: id }));
        setStatusMsg(`Reauthorizing ${leg?.label || activeLeg}…`);
        return;
      }
      setStatusMsg(`Leg · ${leg?.label || activeLeg}`);
      if (id === "venice" || !(leg?.connected || leg?.enabled)) {
        const sendHost = (m) => ws?.send(JSON.stringify(m));
        if (id !== "venice") ws?.send(JSON.stringify({ type: "setup", leg: activeLeg }));
        requestAnimationFrame(() =>
          showAddWizard(
            leg || { id, label: id, setup: "Iris is starting the tool for this leg." },
            { send: sendHost },
          ),
        );
      }
    },
  });
}

/** Leave the baked-in UI when the computer is serving one, or a published copy is newer. */
async function openNewerUi() {
  if (location.port === "8787") return false;
  const shell =
    isNativeApp() ||
    Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__) ||
    location.hostname === "tauri.localhost";
  if (!shell) return false;
  const origin = await newerLiveOrigin(
    UI_VERSION,
    localStorage.getItem("iris.ws") || "",
    fetchUiText,
  );
  if (!origin) return false;
  location.replace(`${uiPage(origin)}?_r=${Date.now()}`);
  return true;
}

const desktopApp = Boolean(window.__TAURI_INTERNALS__ || window.__TAURI__);
if (desktopApp && "serviceWorker" in navigator) {
  navigator.serviceWorker.getRegistrations().then((regs) => {
    for (const reg of regs) reg.unregister();
  });
} else if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (sessionStorage.getItem("iris.swReload")) return;
    sessionStorage.setItem("iris.swReload", "1");
    location.reload();
  });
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
    disabledTiers,
    onTiers: (off) => {
      disabledTiers = cleanDisabledTiers(off);
      localStorage.setItem("iris.disabledTiers", JSON.stringify(disabledTiers));
      pushTiers();
      botsTab.setTiers(disabledTiers);
    },
    onPick: (id) => {
      if (!["auto", "manual", "savings", "balanced", "expensive"].includes(id || ""))
        return;
      preset = id;
      localStorage.setItem("iris.preset", id);
      pushPrefs();
      if (!isManual(id)) lastAutoModel = null;
      syncChips();
      if (isManual(id)) openModelSheet();
    },
  });
}

function openHistory() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    showHistorySheet([], null, {
      error: "Not paired. Pair with the host, then open History again.",
    });
    return;
  }
  pendingHistory = true;
  pendingSearch = false;
  showHistorySheet([], activeChatId, { loading: true, repo: lockedRepo?.name || "" });
  ws.send(JSON.stringify({ type: "history", leg: activeLeg }));
}

function openApprovalSheet() {
  showApprovalSheet(approval, activeLeg, (level) => {
    const next = parseApprovalLevel(level);
    if (!next) return;
    approval = next;
    localStorage.setItem("iris.approval", approval);
    if (ws && ws.readyState === WebSocket.OPEN)
      ws.send(JSON.stringify({ type: "prefs", approval }));
  });
}

function openRepoPicker() {
  if (!hostOpen()) {
    setStatusMsg("Not connected to the computer yet.", true);
    return;
  }
  pendingRepos = true;
  ws.send(JSON.stringify({ type: "repos" }));
}

/** Settings row values: what Budget and Import hold right now, in a few words. */
function budgetRowValue(summary) {
  if (!summary) return "";
  const cap = Number(summary.config?.monthlyCapUsd || 0);
  const spent = Number(summary.spentUsd || 0).toFixed(2);
  return cap > 0 ? `$${spent} of $${cap}` : `$${spent} · no cap`;
}

function importRowValue(scan) {
  if (!scan) return "";
  const ready = (scan.clis || []).filter((c) => c.ready).length;
  return `${ready} CLIs · ${(scan.rules || []).length} rules · ${(scan.mcpServers || []).length} MCP`;
}

async function openSettings() {
  // The VPN notice needs the Android app's answer; elsewhere it is simply absent.
  const vpn = await nativeVpnActive();
  showSettingsSheet({
    manual: () => isManual(preset),
    cloudModeValue: () => cloudModeRowValue(cloudMode),
    onCloudMode: () => showCloudModeSheet(cloudMode, (next) => setCloudMode(next), false),
    modelName: () => modelShortLabel(pickedModel),
    onLegs: openLegs,
    themeId: () => currentTheme(),
    themeName: () => THEMES[currentTheme()]?.label || "Cyberpunk",
    onTheme: applyTheme,
    onLadder: () => {
      // Ask for a fresh status, so the chart marks the models the host can reach now, not the ones it knew at pairing.
      ws?.send(JSON.stringify({ type: "status" }));
      ladder.open();
      ws?.send(JSON.stringify({ type: "github_auth_status" }));
    },
    onRoutingLadder: () => {
      // Settings → Routing ladder opens the routing ladder page: the rung bar, then the funded models per tier and per
      // complication type. Ask for a fresh status first so it shows the host's current plan, and the page repaints on it.
      // The chart stays reachable from the Model Ladder's category list (ROUTING_CATEGORY).
      ws?.send(JSON.stringify({ type: "status" }));
      openLadderPlanSheet(ladderPlan);
      ws?.send(JSON.stringify({ type: "github_auth_status" }));
    },
    onBudget: () => openCostsSheet("budget"),
    onLeaderboard: () => openCostsSheet("leaderboard"),
    costsValue: () => budgetRowValue(lastBudgetSummary) || "Set a cap",
    onAutonomy: () => {
      if (ws?.readyState !== WebSocket.OPEN) {
        setStatusMsg("Connect to host first.", true);
        return;
      }
      ws.send(JSON.stringify({ type: "autonomy_get" }));
    },
    onTasks: () => {
      if (ws?.readyState !== WebSocket.OPEN) {
        setStatusMsg("Connect to host first.", true);
        return;
      }
      ws.send(JSON.stringify({ type: "tasks_list" }));
    },
    onSearch: openThreadSearch,
    // Voices opens over this menu, so Back returns here.
    onVoices: () => voiceEngines.open(),
    onImport: openImportSheet,
    importValue: () => importRowValue(lastWorkspaceScan) || "Scan this PC",
    onGlossary: () => openGlossary(),
    remote: () => remoteRowFor(remoteStatus, remotePending, remoteNotice),
    onRemoteAccess: (enabled) => {
      remoteNotice = null;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        remoteNotice = "Not connected to the computer yet. Connect, then try again.";
        redrawMenu("settings-system");
        return;
      }
      // The row shows the change at once. The host's answer settles it, and a silent host times out.
      remotePending = { enabled };
      clearTimeout(remoteReplyTimer);
      remoteReplyTimer = setTimeout(() => {
        if (!remotePending) return;
        remotePending = null;
        remoteNotice = "No answer from the computer. Try again.";
        redrawMenu("settings-system");
      }, REMOTE_REPLY_MS);
      redrawMenu("settings-system");
      ws.send(JSON.stringify({ type: "remote_access", enabled }));
    },
    vpnNote: vpnNotice(vpn),
    onPermissions: isNativeApp()
      ? () => void openOnboarding({ force: true })
      : isDesktop()
        ? () => showDesktopPermissions({ openSheet, closeSheet, onKeepAwake: setKeepAwakeEnabled })
        : null,
    onModel: () => {
      if (isManual(preset)) openModelSheet();
    },
    aboutValue: aboutLabel(),
    onAbout: () =>
      showAboutSheet(updates, {
        releaseWatchOn: releaseWatchStatus?.on === true,
        onReleaseWatch: setReleaseWatch,
      }),
  });
}

/** The Images tab is built on first open, so pairing and start-up never wait on it. */
let imagesTab = null;
function openImagesTab() {
  const root = document.getElementById("imagesView");
  if (!root || ws?.readyState !== WebSocket.OPEN) return;
  imagesTab ??= bindImagesTab({
    root,
    send: (m) => ws?.send(JSON.stringify(m.type === "image_generate" ? { ...m, ...cloudImageFields(cloudMode, loadCloudDailyCap(localStorage)) } : m)),
    threadId: activeChatId || "unified",
  });
  imagesTab.open();
}

bindShell({
  onUnpair: unpair,
  onRestartHost: () => sendHostRestart(false),
  getConn: () => !!ws && ws.readyState === WebSocket.OPEN,
  onSettings: openSettings,
  onBotsTab: refreshBotsTabData,
  onImagesTab: openImagesTab,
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
  btn.setAttribute(
    "aria-label",
    `Send mode: ${SEND_MODES[sendMode].label.toLowerCase()} while the agent runs`,
  );
  btn.title = SEND_MODES[sendMode].hint;
  const title = btn.querySelector(".itLabel");
  if (title) title.textContent = SEND_MODES[sendMode].label;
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
        : "Grok Build";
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
async function applyShadeDisconnectIfNeeded() {
  if (!(await consumePendingUnpair())) return false;
  unpair();
  setStatusMsg("Disconnected");
  return true;
}

function reconnectNow() {
  void (async () => {
    // Shade Disconnect may have cleared the native prefs while the WebView was paused.
    if (await applyShadeDisconnectIfNeeded()) return;
    const token = localStorage.getItem("iris.deviceToken") || "";
    if (!token) return;
    // Android: the native service can end while the app is away, so check it on return. Not awaited: the walk does not wait for it.
    void ensureNativeLink(savedRungs(), token, savedGist());
    if (ws) return;
    void resumeWalk(token);
  })();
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
  const opts = notificationOptions({
    body,
    tag: "iris-turn",
    icon: "./icon-512.png",
    badge: "./icon-512.png",
  });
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

async function tryPair(code, wsUrl, { silent = false, token = "", forceCode = false } = {}) {
  const savedToken = forceCode ? "" : token || localStorage.getItem("iris.deviceToken") || "";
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
    let opened = await openPaired(wsUrl, code, savedToken, 8000);
    // A saved token is forgotten only when the host refused it. A timeout or a dropped socket says nothing about the
    // token: forgetting it on those sent the phone to the slower code path, and a paired reply that came late was lost.
    if (!opened.socket && opened.failed === "proof_mismatch" && savedToken && /^\d{6}$/.test(code)) {
      localStorage.removeItem("iris.deviceToken");
      opened = await openPaired(wsUrl, code, "", 8000);
    }
    if (!opened.socket) {
      if (!ws || ws.readyState !== WebSocket.OPEN) setConnOk(false);
      if (!silent) setStatusMsg(pairFailureMessage(opened.failed), true);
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
  const rawCode = (codeEl?.value || "").replace(/\D/g, "").slice(0, 6);
  const rawHost = (hostEl?.value || localStorage.getItem("iris.ws") || "ws://127.0.0.1:7842").trim();
  await tryPair(rawCode, rawHost, { forceCode: true });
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

function savedGist() {
  return (localStorage.getItem("iris.gist") || "").trim();
}

/** The newest tunnel address seen, kept so an older sealed address cannot roll the link back. */
function savedAddressSeen() {
  try {
    const seen = JSON.parse(localStorage.getItem("iris.addressSeen") || "null");
    return seen && typeof seen.ts === "number" ? seen : null;
  } catch {
    return null;
  }
}

function isDesktop() {
  return !!(
    window.__TAURI_INTERNALS__ ||
    window.__TAURI__ ||
    location.hostname === "tauri.localhost"
  );
}

/** Connects, then runs the pairing handshake: a proof when there is a token, else the six-digit code. */
function openPaired(wsUrl, code, token, timeoutMs) {
  const socket = new WebSocket(wsUrl);
  socket.binaryType = "arraybuffer";
  // Attach pairOver synchronously before "open" so an immediate host challenge frame can never be missed.
  const pairing = pairOver(socket, token ? { token } : { code }, timeoutMs);
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      socket.close();
      reject(new Error("timeout"));
    }, timeoutMs);
    socket.addEventListener(
      "open",
      () => {
        clearTimeout(t);
        resolve(pairing);
      },
      { once: true },
    );
    socket.addEventListener(
      "error",
      () => {
        clearTimeout(t);
        reject(new Error("socket error"));
      },
      { once: true },
    );
  });
}

/** Move off the tunnel only onto a real LAN address. Never onto 127.0.0.1, and never onto another tunnel. */
async function upgradeFromTunnel(local, code, token) {
  const held = ws;
  for (const rung of local) {
    if (!rung?.ws || String(rung.ws).includes("127.0.0.1") || isTunnelRung(rung) || ws !== held)
      continue;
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
  // The rung that worked last time is tried first; the rest follow in their usual order (LAN, then the tunnels).
  const order = walkFromLastGood(
    isDesktop() ? rungs : rungOrder(rungs, { loopback: false }),
    localStorage.getItem("iris.ws") || "",
  );
  for (const rung of order) {
    if (!rung?.ws) continue;
    activeRung = rungLabel(rung);
    if (await tryPair(code, rung.ws, { silent: true, token })) {
      // Connected over a tunnel: move to a LAN rung in the background when one is reachable.
      if (!isDesktop() && isTunnelRung(rung)) {
        void upgradeFromTunnel(
          order.filter((r) => r !== rung),
          code,
          token,
        );
      }
      return true;
    }
  }
  // Every saved rung failed. Off the LAN the saved tunnel address can be out of date, and the sealed address in the gist is the current one.
  return token ? tryGistAddress(code, token) : false;
}

/** When the gist may be read again: a check that brings nothing new waits longer (tunnel-address.js). */
const gistPoller = createGistPoller();

/**
 * Reads the host's current tunnel address from the sealed gist, saves it as the cf-tunnel rung, and tries it. The saved
 * rungs hold the newest address, so the next walk tries it first even if this attempt fails.
 */
async function tryGistAddress(code, token) {
  const gistId = savedGist();
  if (!gistId || !gistPoller.due()) return false;
  const build = String(UI_VERSION);
  const etag = etagForBuild(localStorage.getItem("iris.gistBuild"), build, localStorage.getItem("iris.gistEtag"));
  const result = await fetchGistAddress({ gistId, token, etag });
  if (result.status !== "ok") {
    gistPoller.noteNoProgress();
    return false;
  }
  // A full read for this build: from now on a 304 can be trusted again.
  localStorage.setItem("iris.gistBuild", build);
  if (result.etag) localStorage.setItem("iris.gistEtag", result.etag);
  const next = newerAddress(savedAddressSeen(), result.address);
  if (next !== result.address) {
    gistPoller.noteNoProgress();
    return false;
  }
  localStorage.setItem("iris.addressSeen", JSON.stringify(next));
  const rung = addressRung(next);
  localStorage.setItem("iris.rungs", JSON.stringify(withTunnelRung(savedRungs(), rung)));
  if (!rung) {
    // Withdrawn: the host has no tunnel up, so there is nothing to connect to yet.
    gistPoller.noteNoProgress();
    return false;
  }
  activeRung = rungLabel(rung);
  if (!(await tryPair(code, rung.ws, { silent: true, token }))) {
    gistPoller.noteNoProgress();
    return false;
  }
  gistPoller.noteProgress();
  if (!isDesktop()) void upgradeFromTunnel(savedRungs(), code, token);
  return true;
}

/** Auto-login: prefer live host code, else last saved localStorage pair. */
(async () => {
  // Shade Disconnect must finish before any walk/pair, or applyPaired would restore the token.
  if (await applyShadeDisconnectIfNeeded()) return;
  if (await openNewerUi()) return;
  if (localStorage.getItem("iris.deviceToken")) setGateOpen(false);
  let code = (localStorage.getItem("iris.pairCode") || codeEl?.value || "").trim();
  let wsUrl = (localStorage.getItem("iris.ws") || hostEl?.value || "ws://127.0.0.1:7842").trim();
  try {
    // The Android bundle ships a pair-code.json from build time with a stale tunnel: never read it as live.
    const res = isNativeApp()
      ? null
      : await fetch(`/pair-code.json?t=${Date.now()}`, { cache: "no-store" });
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
  if (isDesktop() || !/^\d{6}$/.test(code)) {
    try {
      const res = await fetch(`http://127.0.0.1:8787/pair-code.json?t=${Date.now()}`, {
        cache: "no-store",
      });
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
    const photo = await readPhoto(file);
    pendingPhotos.push({ url: photo.url, data: photo.data, name: photo.name, mime: photo.type });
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
  if (!text && !pendingPhotos.length) return;
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    if (pendingPhotos.length) {
      setStatusMsg("Reconnecting… try sending photo in a moment.", true);
      return;
    }
    promptEl.value = "";
    promptEl.dispatchEvent(new Event("input"));
    closeSheet();
    queued.push({ id: `q${++qSeq}`, t: text });
    queueRestorePending = true;
    paintQueue();
    setStatusMsg("Queued · waiting for connection…");
    return;
  }
  promptEl.value = "";
  promptEl.dispatchEvent(new Event("input"));
  closeSheet();
  // A run counts as going when this phone sent it (sending) or the host reports it busy (holdRun).
  const runGoing = sending || holdRun;
  if (runGoing && sendMode === "queue") {
    queued.push({ id: `q${++qSeq}`, t: text });
    paintQueue();
    setStatusMsg("Queued");
    return;
  }
  // Steer: send into the run already going. The host forwards it as a follow-up turn.
  if (runGoing) {
    sendPrompt(text, { steer: true });
    setStatusMsg("Steering…");
    return;
  }
  sendPrompt(text);
});

function startNewChat() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    setStatusMsg("Not connected to the computer yet.", true);
    return;
  }
  activeChatId = null;
  lastSnapshotId = null;
  refreshRevertTurnBtn();
  refreshChatUsagePill();
  renderChat([], itemsEl, emptyEl);
  sending = false;
  holdRun = false;
  idlePollCount = 0;
  queued = [];
  paintQueue();
  renderQuestions(qnBar, null);
  renderActionBar(actionBar, []);
  if (branchingHere) {
    branchingHere = false;
    return;
  }
  ws?.send(JSON.stringify({ type: "new_chat" }));
  setStatusMsg(`New chat ready in ${lockedRepo?.name || "locked repo"}`);
}

/** Re-reads the whole chat from the host. An explicit "unified" pick also clears the New chat cut, so the full history shows. */
function reloadSession() {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    setStatusMsg("Not connected to the computer yet.", true);
    return;
  }
  activeChatId = null;
  ws.send(JSON.stringify({ type: "chat", id: "unified" }));
  setStatusMsg("Session reloaded");
}

document.getElementById("paneLiveBtn")?.addEventListener("click", () => {
  setLiveMode(!liveEditOn);
});

// Reload session in the upper-left ⋯ menu re-reads the full chat history from the host. It keeps the draft and the queue.
document.addEventListener("iris:reload-session", reloadSession);

// Diff review lives on the Files tab, beside Live and Preview.
document.getElementById("paneDiffReviewBtn")?.addEventListener("click", () => {
  if (!hostOpen()) {
    setStatusMsg("Not connected to the computer yet.", true);
    return;
  }
  openDiffReview();
});

// Chat tab shortcuts: Repo, History, Routing, Approvals.
// Coding Setup covers the whole screen, so it closes first; otherwise the sheet each shortcut opens sits under it.
document.getElementById("chatRepoBtn")?.addEventListener("click", () => {
  closeChatSettingsMenu();
  openRepoPicker();
});
document.getElementById("chatHistoryBtn")?.addEventListener("click", () => {
  closeChatSettingsMenu();
  openHistory();
});
document.getElementById("chatRoutingBtn")?.addEventListener("click", () => {
  closeChatSettingsMenu();
  openPresetPicker();
});
document.getElementById("chatApprovalsBtn")?.addEventListener("click", () => {
  closeChatSettingsMenu();
  openApprovalSheet();
});

// Condensed chat view toggle
const chatCondensedBtn = document.getElementById("chatCondensedBtn");
if (chatCondensedBtn) {
  chatCondensedBtn.textContent = `Condensed: ${chatCondensed ? "On" : "Off"}`;
  chatCondensedBtn.addEventListener("click", toggleChatCondensed);
}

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
  showFiles();
  document.getElementById("panePicker")?.classList.add("show");
  document.getElementById("panePickInput")?.focus();
  paintPicker();
  ws?.send(JSON.stringify({ type: "repos" }));
  ws?.send(JSON.stringify({ type: "file_index", ...(browseRepoPath ? { repo: browseRepoPath } : {}) }));
});
document.getElementById("paneRepoSelect")?.addEventListener("change", (ev) => {
  browseRepoPath = ev.target?.value || "";
  ws?.send(JSON.stringify({ type: "file_index", ...(browseRepoPath ? { repo: browseRepoPath } : {}) }));
});
document.getElementById("panePickInput")?.addEventListener("input", () => {
  paintPicker(); // instant, predictive: filter the cached inventory on every keystroke
  clearTimeout(pickTimer);
  if (!fileInventory.length)
    pickTimer = setTimeout(
      () => ws?.send(JSON.stringify({ type: "editors", leg: activeLeg, query: pickerQuery() })),
      120,
    );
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

// The coding chat's usage pill still opens Costs, now on the Leaderboard tab.
document.getElementById("chatUsagePill")?.addEventListener("click", () => openCostsSheet("leaderboard"));

// Chat settings popup menu
const chatSettingsBtn = document.getElementById("chatSettingsBtn");
const chatTopSetupBtn = document.getElementById("chatTopSetupBtn");
const chatSettingsMenu = document.getElementById("chatSettingsMenu");
const turnCapSlider = document.getElementById("turnCapSlider");
const turnCapValue = document.getElementById("turnCapValue");
const perTurnBudgetSelect = document.getElementById("perTurnBudgetSelect");
const csmClose = document.getElementById("csmClose");

// Load saved settings
const savedTurnCap = localStorage.getItem("iris.chatTurnCap");
const savedPerTurnBudget = localStorage.getItem("iris.perTurnBudget");
if (savedTurnCap) {
  turnCapSlider.value = savedTurnCap;
  turnCapValue.textContent = `${savedTurnCap} turns`;
}
if (savedPerTurnBudget) {
  perTurnBudgetSelect.value = savedPerTurnBudget;
}

function toggleChatSettingsMenu(ev) {
  ev?.stopPropagation();
  const isHidden = chatSettingsMenu?.hasAttribute("hidden");
  if (isHidden) {
    chatSettingsMenu?.removeAttribute("hidden");
    chatSettingsBtn?.setAttribute("aria-expanded", "true");
    chatTopSetupBtn?.setAttribute("aria-expanded", "true");
    ws?.send(JSON.stringify({ type: "skills_list" }));
  } else {
    chatSettingsMenu?.setAttribute("hidden", "");
    chatSettingsBtn?.setAttribute("aria-expanded", "false");
    chatTopSetupBtn?.setAttribute("aria-expanded", "false");
  }
}

function closeChatSettingsMenu() {
  chatSettingsMenu?.setAttribute("hidden", "");
  chatSettingsBtn?.setAttribute("aria-expanded", "false");
  chatTopSetupBtn?.setAttribute("aria-expanded", "false");
}

/** Turn the release watch on or off on the host. The About sheet shows the new switch when the host answers. */
function setReleaseWatch(enabled) {
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    setStatusMsg("Not connected to the computer yet.");
    return;
  }
  ws.send(JSON.stringify({ type: "release_watch", enabled }));
}

/** Ask the host for the workspace briefing. Its card shows in the chat when it arrives. */
function requestWorkspaceBriefing() {
  if (ws?.readyState !== WebSocket.OPEN) {
    setStatusMsg("Connect to host first.", true);
    return;
  }
  briefingDismissed = false;
  ws.send(JSON.stringify({ type: "morning_briefing" }));
}

// The workspace briefing lives in Coding Setup, with the rest of the coding controls.
document.getElementById("codingBriefingBtn")?.addEventListener("click", () => {
  closeChatSettingsMenu();
  requestWorkspaceBriefing();
});

document.getElementById("addCodingSkillBtn")?.addEventListener("click", () => {
  const name = window.prompt?.("New skill slug (e.g. api-tester):");
  if (!name?.trim()) return;
  const desc = window.prompt?.("Short description:") || "Custom skill";
  const instructions = window.prompt?.("Skill markdown instructions:") || "";
  if (!instructions.trim()) return;
  ws?.send(JSON.stringify({ type: "skill_save", name: name.trim(), description: desc, instructions }));
});

chatSettingsBtn?.addEventListener("click", toggleChatSettingsMenu);
chatTopSetupBtn?.addEventListener("click", toggleChatSettingsMenu);

turnCapSlider?.addEventListener("input", () => {
  const val = turnCapSlider.value;
  turnCapValue.textContent = `${val} turns`;
  localStorage.setItem("iris.chatTurnCap", val);
});

perTurnBudgetSelect?.addEventListener("change", () => {
  localStorage.setItem("iris.perTurnBudget", perTurnBudgetSelect.value);
});

csmClose?.addEventListener("click", closeChatSettingsMenu);

// Close menu when clicking outside
document.addEventListener("click", (ev) => {
  if (chatSettingsMenu && !chatSettingsMenu.hasAttribute("hidden")) {
    const isInside =
      chatSettingsMenu.contains(ev.target) ||
      chatSettingsBtn?.contains(ev.target) ||
      chatTopSetupBtn?.contains(ev.target);
    if (!isInside) {
      chatSettingsMenu.setAttribute("hidden", "");
      chatSettingsBtn?.setAttribute("aria-expanded", "false");
      chatTopSetupBtn?.setAttribute("aria-expanded", "false");
    }
  }
});
document.getElementById("revertTurnBtn")?.addEventListener("click", () => {
  if (!lastSnapshotId || ws?.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify({ type: "revert_turn", id: lastSnapshotId }));
  setStatusMsg("Reverting last turn…");
});
document.addEventListener("click", (ev) => {
  const btn = ev.target?.closest?.("[data-copy-code]");
  if (!btn) return;
  const codeEl = btn.closest("pre, .mdMermaidWrap")?.querySelector("code");
  const text = codeEl?.textContent || "";
  if (!text) return;
  void navigator.clipboard?.writeText(text).then(() => {
    const prev = btn.textContent;
    btn.textContent = "Copied";
    setTimeout(() => {
      btn.textContent = prev;
    }, 1200);
  });
});
document.addEventListener("keydown", (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
    ev.preventDefault();
    openCommandPalette([
      { label: "Settings", run: openSettings },
      { label: "Costs & Leaderboard", run: () => openCostsSheet("leaderboard") },
      { label: "Background Tasks", run: () => ws?.send(JSON.stringify({ type: "tasks_list" })) },
      { label: "Search All Threads", run: openThreadSearch },
      { label: "Natural Schedule Builder", run: () => showScheduleBuilderSheet({ onParse: (phrase) => { ws?.send(JSON.stringify({ type: "schedule_parse", phrase })); return null; } }) },
      { label: "Export Audit Log (CSV)", run: () => ws?.send(JSON.stringify({ type: "audit_export", format: "csv" })) },
      { label: "Workflow Canvas", run: () => showWorkflowCanvasSheet([], { onSave: (graph) => ws?.send(JSON.stringify({ type: "workflow_save", graph })) }) },
      { label: "Code intelligence", run: () => showCodeIntelSheet({ send: (m) => ws?.send(JSON.stringify(m)) }) },
      { label: "Multi-Model Arena", run: () => showArenaSheet({ onVote: (winnerModel, loserModel) => ws?.send(JSON.stringify({ type: "arena_vote", winnerModel, loserModel })) }) },
    ]);
  }
});
/** Asks the host which agents can branch a chat, once. The reply's branch button needs the answer when a chat renders. */
let branchCapsAsked = false;
function askBranchCapsOnce() {
  if (branchCaps || branchCapsAsked || ws?.readyState !== WebSocket.OPEN) return;
  branchCapsAsked = true;
  ws.send(JSON.stringify({ type: "branch_caps" }));
}

document.addEventListener("click", (ev) => {
  const branchFromBtn = ev.target?.closest?.("[data-branch-from]");
  if (branchFromBtn) {
    ev.stopPropagation();
    const target = branchTargetOf(
      {
        branch: {
          leg: branchFromBtn.getAttribute("data-branch-leg"),
          atMessageId: branchFromBtn.getAttribute("data-branch-from"),
        },
      },
      branchCaps,
    );
    if (target && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "branch_chat", leg: target.leg, atMessageId: target.atMessageId }));
    } else {
      setStatusMsg(branchStatus(null));
    }
    return;
  }
  const rewindBtn = ev.target?.closest?.("[data-rewind-turn]");
  if (rewindBtn) {
    ev.stopPropagation();
    const id = rewindBtn.getAttribute("data-rewind-turn");
    if (id && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "revert_turn", id }));
      setStatusMsg(`Rewinding to pre-turn snapshot ${id}…`);
    }
    return;
  }
  const acceptBtn = ev.target?.closest?.("[data-hunk-accept]");
  if (acceptBtn) {
    ev.stopPropagation();
    const card = acceptBtn.closest(".toolCard");
    if (card) card.classList.add("is-accepted");
    acceptBtn.textContent = "✓ Accepted";
    return;
  }
  const followBtn = ev.target?.closest?.("[data-followup]");
  if (followBtn) {
    ev.stopPropagation();
    const text = followBtn.getAttribute("data-followup");
    if (text && promptBox) {
      promptBox.value = text;
      document.getElementById("send")?.click();
    }
    return;
  }
  const editForkBtn = ev.target?.closest?.("[data-edit-fork]");
  if (editForkBtn) {
    ev.stopPropagation();
    const raw = editForkBtn.closest(".msg")?.dataset?.rawBody || "";
    if (promptBox) {
      promptBox.value = raw;
      promptBox.focus();
      setStatusMsg("Loaded prompt for edit/fork.");
    }
    return;
  }
  const regenBtn = ev.target?.closest?.("[data-regen-msg]");
  if (regenBtn) {
    ev.stopPropagation();
    const msgs = [...document.querySelectorAll("#items .msg.human")];
    const lastPrompt = msgs[msgs.length - 1]?.dataset?.rawBody || "";
    if (lastPrompt && promptBox) {
      promptBox.value = lastPrompt;
      document.getElementById("send")?.click();
    }
    return;
  }
  const artBtn = ev.target?.closest?.("[data-open-artifact]");
  if (artBtn) {
    ev.stopPropagation();
    const rawText = artBtn.closest(".msg")?.dataset?.rawBody || "";
    const art = extractRenderableArtifact(rawText) || { lang: "markdown", code: rawText };
    openArtifactPane({
      key: activeChatId || "default",
      title: "Artifact & Export",
      lang: art.lang,
      code: art.code,
      rawText,
      onExport: (format, title, content) => {
        ws?.send(JSON.stringify({ type: "export_reply", format, title, content }));
        setStatusMsg(`Exporting ${format.toUpperCase()}…`);
      },
    });
    return;
  }
  const revertBtn = ev.target?.closest?.("[data-hunk-revert]");
  if (revertBtn) {
    ev.stopPropagation();
    const path = revertBtn.getAttribute("data-hunk-revert");
    if (path && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "diff_revert_file", path }));
      revertBtn.textContent = "Reverted";
      setStatusMsg(`Reverting ${path}…`);
    }
  }
});

syncLiveModeUi();
startKeepAwake();
globalThis.__IRIS_PHONE_BOOT__ = true;
paintOpenFiles();

promptEl?.addEventListener("input", () => {
  const text = promptEl.value || "";
  if (text.startsWith("/") && !slashCommands && ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "slash_commands" }));
  }
  // Which agents can branch a chat is read when a slash command is started, not on the pairing path.
  if (text === "/" && ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "branch_caps" }));
  }
  paintSlashPreview(document.getElementById("slashPreview"), text, slashCommands || []);
});

/** Opens the glossary sheet. The command list is asked for once; the sheet repaints when it arrives. */
function openGlossary() {
  if (!slashCommands && ws?.readyState === WebSocket.OPEN) {
    glossaryWaiting = true;
    ws.send(JSON.stringify({ type: "slash_commands" }));
  }
  glossaryWaiting = !slashCommands;
  openSheet(glossaryHtml(slashCommands || []));
}

// Back button (Android/browser popstate & Mouse Back button 3).
// A chatbot returns to the bot list. At the root, the first press asks for a second press before the app leaves.
let exitArmedAt = null;
let exitHintTimer = 0;
let lastBackAt = 0;
function clearExitArm() {
  exitArmedAt = null;
  window.clearTimeout(exitHintTimer);
  const hint = document.getElementById("exitHint");
  if (hint) hint.hidden = true;
}
function showExitHint() {
  const hint = document.getElementById("exitHint");
  if (hint) hint.hidden = false;
  window.clearTimeout(exitHintTimer);
  exitHintTimer = window.setTimeout(clearExitArm, EXIT_ARM_MS);
}
const innerBack = window.irisBack;
window.irisBack = () => {
  // Android can deliver the same press twice (the page and the activity). Count it once.
  const now = Date.now();
  if (now - lastBackAt < 50) return true;
  lastBackAt = now;
  const preview = document.getElementById("irisImgPreview");
  if (preview) {
    preview.remove();
    clearExitArm();
    return true;
  }
  if (botsTab.consumeBack()) {
    clearExitArm();
    return true;
  }
  if (typeof innerBack === "function" && innerBack()) {
    clearExitArm();
    return true;
  }
  const next = nextExitArm(exitArmedAt, Date.now());
  exitArmedAt = next.armedAt;
  if (next.leave) {
    clearExitArm();
    return false;
  }
  showExitHint();
  return true;
};

function handleIrisBackNavigation() {
  if (window.irisBack()) return;
  if (document.querySelector("#sheet.open")) {
    closeSheet();
  } else if (getMode && getMode().mode && getMode().mode !== "chat") {
    setMode("chat");
  }
}

window.addEventListener("popstate", () => {
  // The sheet's own listener (shell.js) has already stepped a menu back while one is open, so do not step it twice.
  if (!document.querySelector("#sheet.open")) handleIrisBackNavigation();
  try {
    history.pushState({ irisNav: true }, "");
  } catch {
    /* ignore */
  }
});
window.addEventListener("mouseup", (ev) => {
  if (ev.button === 3) {
    ev.preventDefault();
    handleIrisBackNavigation();
  }
});
try {
  history.pushState({ irisNav: true }, "");
} catch {
  /* ignore */
}
