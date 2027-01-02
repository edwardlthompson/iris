import { ciAlertCopy } from "./ci-alert.js";
import { exportFileName, installExportNames } from "./export-file-name.js";
import {
  applyChatLimitsDom,
  CHAT_TURN_CAP_KEY,
  normalizeChatTurnCap,
  normalizePerTurnBudget,
  PER_TURN_BUDGET_KEY,
} from "./chat-limits-model.js";
import { legChangeMessage, legChangeNote } from "./leg-disconnect-model.js";
import { loadQueue, saveQueue } from "./queue-store.js";
import { createProofReceiptStore } from "./proof-receipt.js";
import { bindFeedTab } from "./feed-tab.js";
import { dispatchOpenUIAction } from "./openui-actions.js";
import {
  trackerCredentialsHtml,
  trackerCredentialsMessage,
  trackerSaveResultText,
} from "./tracker-credentials-form.js";
import {
  bugbotFixMsg,
  bugbotHtml,
  bugbotReviewMsg,
  consentGiveMsg,
  consentRevokeMsg,
  consentStatusHtml,
  consentStatusMsg,
  deployWatchAddMsg,
  deployWatchHtml,
  deployWatchListMsg,
  projectChecksShellHtml,
  securityHtml,
  securityPostMsg,
  securityScanMsg,
  specApproveMsg,
  specCreateMsg,
  specDetailHtml,
  specEditMsg,
  specGetMsg,
  specListHtml,
  specListMsg,
} from "./project-checks-sheet.js";

// FU-02 / FU-06: each reply fills only its own section, so what the owner has typed in a form survives a reply.
function setProjectCheckSection(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

// The project checks sheet: specs, the reviewer fix, the security scan, deploy watches and meeting consent.
function openProjectChecks() {
  const body = openSheet(projectChecksShellHtml());
  const send = (msg) => ws?.send(JSON.stringify(msg));
  const field = (root, name) => root?.querySelector(`[data-pc-field="${name}"]`);
  body?.addEventListener("click", (ev) => {
    if (ev.target?.closest?.("[data-close]")) return closeSheet();
    const el = ev.target?.closest?.("[data-pc]");
    if (!el) return;
    const act = el.dataset.pc;
    if (act === "spec-open") return send(specGetMsg(el.dataset.slug));
    if (act === "spec-create") {
      const box = body.querySelector("#pcNewSpec");
      return send(specCreateMsg(field(box, "slug")?.value, field(box, "title")?.value));
    }
    if (act === "spec-save") {
      const box = body.querySelector("#pcSpec");
      return send(specEditMsg(el.dataset.slug, field(box, "requirements")?.value, field(box, "design")?.value));
    }
    if (act === "spec-approve") return send(specApproveMsg(el.dataset.slug, el.dataset.stage));
    if (act === "review") {
      setProjectCheckSection("pcReview", `<p class="hint">Reviewing the diff…</p>`);
      return send(bugbotReviewMsg());
    }
    if (act === "fix") {
      let finding = null;
      try {
        finding = JSON.parse(el.dataset.finding || "null");
      } catch {
        finding = null;
      }
      return finding ? send(bugbotFixMsg(finding)) : setStatusMsg("That finding could not be read.", true);
    }
    if (act === "scan") {
      setProjectCheckSection("pcSecurity", `<p class="hint">Scanning…</p>`);
      return send(securityScanMsg());
    }
    if (act === "post") {
      // Posting puts the findings on the pull request, so the owner confirms once more here.
      if (window.confirm("Post these findings as a comment on the pull request?")) send(securityPostMsg());
      return undefined;
    }
    if (act === "deploy-add") {
      const box = body.querySelector("#pcDeployAdd");
      return send(deployWatchAddMsg(field(box, "url")?.value, field(box, "repo")?.value));
    }
    if (act === "consent-give") {
      const box = body.querySelector("#pcConsent");
      return send(
        consentGiveMsg({
          meetingId: field(box, "meetingId")?.value,
          title: field(box, "title")?.value,
          everyoneNotified: field(box, "everyoneNotified")?.checked,
          keepAudio: field(box, "keepAudio")?.checked,
        }),
      );
    }
    if (act === "consent-check" || act === "consent-revoke") {
      const id = field(body.querySelector("#pcConsent"), "meetingId")?.value;
      return send(act === "consent-check" ? consentStatusMsg(id) : consentRevokeMsg(id));
    }
    return undefined;
  });
  send(specListMsg());
  send(deployWatchListMsg());
}
import { createVoiceEngines } from "./voice-engines-controller.js";
import { deliverVoiceReply } from "./voice-reply-route.js";
import {
  bindShell,
  closeSheet,
  openSheet,
  setBotsUnread,
  setTabUnread,
  getTabUnread,
  setConnOk,
  setGateOpen,
  setMode,
  showFiles,
  getMode,
  setComposerCollapsed,
  setStatusMsg,
  setStatusWithBadge,
  setUnread,
  redrawMenu,
} from "./shell.js";
import { coAuthorBadgeHtml } from "./commit-receipt-model.js";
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
import { attachComposerAutocomplete } from "./slash-autocomplete.js";
import { createVoiceCodingLoop } from "./voice-coding.js";
import { branchStatus, branchTargetOf, canBranch } from "./branch-chat.js";
import { bindImagesTab } from "./images-tab.js";
import { glossaryHtml } from "./glossary-sheet.js";
import { setKeepAwakeEnabled, startKeepAwake } from "./wake-lock.js";
import { renderActionBar, renderQuestions, renderQueue } from "./bars-ui.js";
import { runCardBusy, stopStatusText } from "./run-card-model.js";
import { botApprovalSheetHtml } from "./bot-approval-sheet.js";
import { showDiffReviewSheet, showRewindHunksSheet } from "./diff-sheet.js";
import { extractRenderableArtifact, openArtifactPane, triggerBase64Download } from "./artifact-pane.js";
import { showTasksSheet } from "./tasks-sheet.js";
import { createKeepAlive } from "./keepalive.js";
import { keepStoragePersistent } from "./persist-storage.js";
import { showGlobalSearchSheet } from "./chat-ux.js";
import { openCommandPalette } from "./command-palette.js";
import { showMobileShellSheet } from "./mobile-shell.js";
import { showScheduleBuilderSheet, showScheduleHistorySheet } from "./schedule-nl-ui.js";
import { showArenaSheet, showWorkflowCanvasSheet } from "./arena-ui.js";
import { deliverCodeIntelResult, showCodeIntelSheet } from "./code-intel-sheet.js";
import { deliverToolResult, showToolsSheet } from "./tools-sheet.js";
import { deliverRulesResult, showRulesSheet } from "./rules-sheet.js";
import {
  autoCommitLabel,
  autoCommitMessage,
  fastModeLabel,
  fastModeMessage,
  keepGoingLabel,
  keepGoingMessage,
} from "./goal-model.js";
import { monitorNotice, subagentNotice } from "./monitor-model.js";
import { ownerAnswerMessage, ownerQuestionChoices, ownerQuestionSheetHtml } from "./owner-question-model.js";
import { workflowResultSheetHtml, workflowRunMessage } from "./workflow-model.js";
import { prReviewMessage, prReviewSheetHtml } from "./pr-review-model.js";
import {
  botMemoryChooserHtml,
  botMemoryDeleteMessage,
  botMemoryListMessage,
  botMemorySheetHtml,
} from "./bot-memory-model.js";
import {
  botSecretDeleteMessage,
  botSecretSaveMessage,
  botSecretsChooserHtml,
  botSecretsListMessage,
  botSecretsSheetHtml,
} from "./bot-secrets-model.js";
import { arenaResultView, arenaRunMessage } from "./arena-model.js";

function esc(s) {
  return String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
}

// Goal mode (A-028): the host's last word on whether a coding turn keeps going until its check passes.
let keepGoingOn = false;
let autoCommitOn = false; // auto-commit of verified edits (A-055), off unless the owner turns it on
let fastOn = false; // fast model where the list has one (A-098), off unless the owner turns it on
// True while the owner has asked for the workflow canvas and its list has not come back yet (A-042).
let wantWorkflowSheet = false;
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
  markFirstCloudWarningShown,
  needsFirstCloudWarning,
  saveCloudMode,
  unreachableAction,
} from "./cloud-mode-model.js";
import { loadCloudDailyCap, saveCloudDailyCap, stopAndSwitchNotice } from "./cloud-budget-model.js";
import {
  appendOfflineCloudTurn,
  clearSyncedOfflineTurns,
  clearVault,
  getVaultStatus,
  isCloudKeySyncEnabled,
  loadOfflineCloudQueue,
  loadSyncedCloudKeys,
  runOfflineCloudChat,
  saveKeysToVault,
  setCloudKeySyncEnabled,
} from "./cloud-direct-chat.js";
import { showImportSheet } from "./import-sheet.js";
import { bindAudioTab } from "./audio-tab.js";
import { renderGroupsSheetHtml, renderPagesSheetHtml } from "./bot-collab-ui.js";
import { deletePromptTemplate, filterPromptLibrary, loadPromptLibrary, upsertPromptTemplate } from "./prompt-library.js";
import { renderMeetingSheetHtml } from "./meeting-recorder.js";
import { createWakeWordListener } from "./wake-word.js";
import { renderSkillManagerHtml } from "./skill-manager.js";
import { cacheThreadSnapshot, clearOfflineCache, listCachedThreads, readCachedThread } from "./offline-cache.js";
import {
  applyThemePreset,
  getActiveThemePreset,
  loadCustomThemeVars,
  renderThemePresetsSheetHtml,
  saveCustomThemeVars,
} from "./theme-plugins.js";
import {
  renderCommitmentsHtml,
  renderDlqAndHeldHtml,
  renderScheduleCalendarHtml,
} from "./schedule-ops-ui.js";
import { isAppLockEnabled, setAppLockPin, showAppLockGate } from "./app-lock.js";
import { listSavedHosts, removeHostProfile, saveHostProfile } from "./hosts-store.js";
import { startQrScanner } from "./qr-pair.js";
import { attachVimMode } from "./vim-mode.js";
import { renderBriefingCard, shouldAlertTurnEvent } from "./briefing-card.js";
import { renderPreviewPane } from "./preview-ui.js";
import { loadRepoPreset, saveRepoPreset } from "./repo-switcher.js";
import {
  consumePendingUnpair,
  ensureNativeLink,
  isAndroidSpeech,
  isNativeApp,
  isNativeLinkRunning,
  nativeSpeakBriefing,
  nativeVpnActive,
  pairedRungs,
  readNativePair,
  startNativeLink,
  stopNativeLink,
  syncNativeBriefingTtsPrefs,
  activeDesktopWindow,
  focusDesktopWindow,
} from "./native-link.js";
import { nodePlatformInfo, nodeActionMatches } from "./node-platform.js";
import { NODE_UI_ACTIONS, runNodeUiAction } from "./node-actions-ui.js";
import { REMOTE_REPLY_MS, remoteRowFor, vpnNotice } from "./onboarding-state.js";
import { hapticKindFor, playHaptic } from "./haptics.js";
import { walkFromLastGood } from "./rung-walk.js";
import { isTunnelRung, rungLabel, rungOrder, rungTimeoutMs } from "./rung-order.js";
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
import { deviceLabelFromAgent } from "./devices-model.js";
import {
  devicesShellHtml,
  dismissPairApprovalPopup,
  renderDevices,
  setActiveInvite,
  showPairApprovalPopup,
} from "./devices-sheet.js";
import {
  addressRung,
  createGistPoller,
  etagForBuild,
  fetchGistAddress,
  newerAddress,
  withTunnelRung,
} from "./tunnel-address.js";
import { escalatePayload, escalateTargetIndex } from "./escalate-ui.js";
import { turnOptionsHtml } from "./turn-options.js";
import { formatTurnDateTime, renderChat, setRunBusy, setRunStage } from "./chat-ui.js";
import { firstUnreadChatIndex, lineVisibleIn, markUnseenDivider } from "./chat-new-line.js";
import { firstUnseenIndex, loadChatSeen, markChatSeen, saveChatSeen } from "./chat-unseen.js";
import {
  AUDIO_READ_KEY,
  FEED_READ_KEY,
  FILES_READ_KEY,
  LIVE_READ_KEY,
  MEDIA_READ_KEY,
  chatReadKey,
  loadReadState,
  markThreadRead,
  mergeReadStates,
  newerLocalMarks,
  saveReadState,
} from "./read-state.js";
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
import { normalizeWorkspaceName, openFileToReload } from "./files-live.js";
import {
  TTS_ON_KEY,
  isBriefingSpeechBot,
  latestSpeechEntry,
  maybeSpeakUnreadBriefingSpeech,
  newsSpeechEntryKey,
  readAloudOnForBot,
  ttsSettings,
} from "./bot-voice.js";
import {
  clearLiveStream,
  getNotifyChannels,
  liveFeedLastId,
  markLiveUnreadBoundary,
  pushAgentEvents,
  renderLiveEditPane,
  showStreamHistory,
} from "./live-edit-ui.js";
import { renderNextActionsBubble } from "./quick-chips.js";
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
  DEFAULT_SOURCE_ORDER,
  LEG_ORDER_AUTO_KEY,
  LEG_ORDER_KEY,
  cleanSourceOrder,
} from "./routing-source-order-model.js";
import {
  autoModelForPreset,
  isManual,
  modelShortLabel,
  renderUsageBar,
  showAddWizard,
  showHistorySheet,
  showLegsSheet,
  finishLocalInstallModal,
  showLocalInstallModal,
  updateWizardStatus,
  showModelSheet,
  showPresetSheet,
  showRepoSheet,
  showUsageSheet,
} from "./tools-ui.js";
import {
  hasVisibleUsageProducts,
  loadCachedUsage,
  saveCachedUsage,
  summarizeUsageMeters,
} from "./usage-cache.js";
import { createCelebrator } from "./celebrate.js";
import { showUserProfileSheet } from "./profile-sheet.js";
import { createLadder } from "./ladder-view.js";
import { openLadderPlanSheet, repaintLadderPlanSheet } from "./ladder-plan-view.js";
import { aboutLabel, setAboutReleaseWatch, showAboutSheet, startUpdates } from "./update-ui.js";
import { APP_VERSION, UI_VERSION } from "./app-version.js";
import { deliverLiveLadderSnapshot, needsHostSnapshot, setLadderSnapshotRequester } from "./ladder-live.js";
import { isDesktopShell } from "./native-link.js";
import { installErrorCapture, pendingBannerEntry } from "./error-report.js";
import { bindErrorBanner, openErrorReportSheet } from "./error-report-ui.js";
import { loadMediaKey, mediaKeyPublicB64 } from "./media-seal.js";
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
errorBanner.show(pendingBannerEntry(localStorage, { currentVersion: APP_VERSION, maxAgeMs: 60 * 60 * 1000 }));
document.addEventListener("iris:report-error", () => openErrorReportSheet({ onReport: sendClientError }));

const pendingSttCleanups = new Map();
let sttCleanupSeq = 0;
function requestSttCleanup(text) {
  const raw = String(text || "").trim();
  if (!raw || ws?.readyState !== WebSocket.OPEN) {
    return Promise.resolve({ text: raw, raw, changed: false, method: "none" });
  }
  const reqId = `sc-${++sttCleanupSeq}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingSttCleanups.delete(reqId);
      resolve({ text: raw, raw, changed: false, method: "none" });
    }, 5500);
    pendingSttCleanups.set(reqId, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    ws.send(JSON.stringify({ type: "stt_cleanup", reqId, text: raw }));
  });
}

bindVoice({ cleanup: requestSttCleanup });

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

installExportNames(document);

const form = document.getElementById("pair-form");
const codeEl = document.getElementById("gateInput");
const hostEl = document.getElementById("host");
const emptyEl = document.getElementById("empty");
const itemsEl = document.getElementById("items");
const usageBar = document.getElementById("usageBar");
const promptEl = document.getElementById("text");
const vimController = attachVimMode(promptEl, document.getElementById("vimStatus"), {
  onSend: () => document.getElementById("send")?.click(),
});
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
/** The agents still running in their own apps when Stop was pressed. The status line names them. */
let stillRunningAfterStop = [];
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
let lastVaultStatus = { count: Object.keys(loadSyncedCloudKeys(localStorage)).length, backedBy: "browser-storage" };
void getVaultStatus(localStorage).then((s) => {
  if (s && typeof s.count === "number") lastVaultStatus = s;
});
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
function openCloudPluginsSheet(plugins = []) {
  const rows = plugins
    .map(
      (p) =>
        `<div class="card" style="padding:10px;margin:8px 0;border:1px solid var(--line,#333);border-radius:10px">
          <b>${esc(p.label)}</b> <span class="hint">(${esc(p.gapId)}) · ${p.configured ? "Configured ✓" : "Not configured"}</span>
          <p class="hint" style="margin:4px 0">${esc(p.docsNote)}</p>
          <input type="password" data-cp-key="${esc(p.id)}" placeholder="${esc(p.envKey)}" style="width:100%;margin:4px 0;box-sizing:border-box" autocomplete="off" />
          ${p.extraEnvKey ? `<input type="url" data-cp-url="${esc(p.id)}" value="${esc(p.extraValue || p.defaultBaseUrl)}" placeholder="${esc(p.extraLabel || "Base URL")}" style="width:100%;margin:4px 0;box-sizing:border-box" />` : ""}
          <div style="display:flex;gap:8px;margin-top:6px">
            <button type="button" class="opt on" data-cp-save="${esc(p.id)}">Save</button>
            ${p.configured ? `<button type="button" class="opt" data-cp-del="${esc(p.id)}">Remove</button>` : ""}
          </div>
        </div>`,
    )
    .join("");
  openSheet(
    `<h3>Cloud Agent Plugins</h3><p class="hint">Optional remote coding APIs (encrypted in host OS keychain and mirrored to Android Keystore).</p>${rows || `<p class="hint">Connect to your PC host to manage plug-in keys.</p>`}<button type="button" class="opt" data-close="1" style="margin-top:8px">Close</button>`,
    { key: "cloud-plugins", redraw: () => openCloudPluginsSheet(plugins) },
  );
  const sh = document.getElementById("sheet");
  if (!sh) return;
  sh.onclick = (ev) => {
    const saveBtn = ev.target.closest("[data-cp-save]");
    const delBtn = ev.target.closest("[data-cp-del]");
    if (ev.target.closest("[data-close]")) return closeSheet();
    if (saveBtn) {
      const vendor = saveBtn.dataset.cpSave;
      const apiKey = sh.querySelector(`[data-cp-key="${vendor}"]`)?.value?.trim() || "";
      const extraUrl = sh.querySelector(`[data-cp-url="${vendor}"]`)?.value?.trim() || "";
      ws?.send(JSON.stringify({ type: "cloud_plugins_save", vendor, apiKey, ...(extraUrl ? { extraUrl } : {}) }));
    } else if (delBtn) {
      ws?.send(JSON.stringify({ type: "cloud_plugins_delete", vendor: delBtn.dataset.cpDel }));
    }
  };
}
function openCloudModePicker() {
  void getVaultStatus(localStorage).then((s) => {
    if (s && typeof s.count === "number") lastVaultStatus = s;
  });
  showCloudModeSheet(cloudMode, (next) => setCloudMode(next), false, {
    enabled: isCloudKeySyncEnabled(localStorage),
    keyCount: lastVaultStatus.count,
    backedBy: lastVaultStatus.backedBy,
    onToggle: () => {
      const nextEnabled = setCloudKeySyncEnabled(localStorage, !isCloudKeySyncEnabled(localStorage));
      if (nextEnabled && ws && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: "cloud_keys_sync" }));
      } else if (!nextEnabled) {
        void clearVault(localStorage).then(() => {
          lastVaultStatus = { count: 0, backedBy: lastVaultStatus.backedBy };
        });
      }
      return { enabled: nextEnabled, keyCount: nextEnabled ? lastVaultStatus.count : 0 };
    },
    onClearKeys: async () => {
      await clearVault(localStorage);
      lastVaultStatus = { count: 0, backedBy: lastVaultStatus.backedBy };
      return { keyCount: 0 };
    },
    onOpenPlugins: () => {
      if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: "cloud_plugins_list" }));
      else openCloudPluginsSheet([]);
    },
  });
}
document.getElementById("cloudPill")?.addEventListener("click", openCloudModePicker);
document.getElementById("cloudBanner")?.addEventListener("click", openCloudModePicker);
document.addEventListener("iris:cloud-mode", openCloudModePicker);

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
  if (action === "cloud") {
    showUnreachable("PC host unreachable. Auto mode is routing chat directly via synced cloud keys.", false);
    return;
  }
  showUnreachable(UNREACHABLE_PROMPT, true);
}
document.getElementById("unreachableSwitch")?.addEventListener("click", () => {
  setCloudMode("cloud");
  const keyCount = Object.keys(loadSyncedCloudKeys(localStorage)).length;
  showUnreachable(
    keyCount > 0
      ? "Cloud mode is on. Chat uses synced cloud keys directly until the PC host returns."
      : "Cloud mode is on, but no synced keys are stored yet. Reconnect once with key sync enabled.",
    false,
  );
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
  // The host's busy flag counts as well, so a repaint cannot hide a run the host still reports as going.
  setRunBusy(runCardBusy({ userStopped, holdRun, hostBusy: Boolean(lastChatMsg?.busy) }));
}

let planSteps = [];
let planDismissedSig = localStorage.getItem("iris.planDismissedSig") || "";
let lastCheckpoint = null;
let cachedBots = [];
const requestedBriefingSpeechIds = new Set();

/**
 * Opens a bot's saved origins with their field names, a Delete per origin, and the add form (A-085). The host never sends
 * a value back, so none is shown; the add form is the only place a value is typed.
 */
function showBotSecretsSheet(msg) {
  const botId = String(msg?.botId ?? "");
  const origins = Array.isArray(msg?.origins) ? msg.origins : [];
  const bot = cachedBots.find((b) => b?.id === botId);
  const body = openSheet(botSecretsSheetHtml({ botId, botName: bot?.name, origins }), { key: "bot-secrets" });
  body?.querySelectorAll("[data-bs-del]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const entry = origins[Number(btn.dataset.bsDel)];
      const m = entry ? botSecretDeleteMessage(botId, entry.origin) : null;
      if (m) ws?.send(JSON.stringify(m));
    }),
  );
  body?.querySelector("[data-bs-save]")?.addEventListener("click", () => {
    const typed = (sel) => body.querySelector(sel)?.value ?? "";
    const m = botSecretSaveMessage(botId, typed("[data-bs-origin]"), {
      username: typed("[data-bs-user]"),
      password: typed("[data-bs-pass]"),
      token: typed("[data-bs-token]"),
    });
    if (m) ws?.send(JSON.stringify(m));
  });
}

/** Opens a bot's memory lines, each with a Delete control (A-065). The host answers a delete with the list again. */
function showBotMemorySheet(msg) {
  const botId = String(msg?.botId ?? "");
  const bot = cachedBots.find((b) => b?.id === botId);
  const lines = Array.isArray(msg?.lines) ? msg.lines : [];
  const lineRows = lines
    .map(
      (ln, i) =>
        `<div style="display:flex;gap:6px;align-items:center;margin:4px 0">` +
        `<input class="uxInput" data-bm-val="${i}" value="${esc(String(ln))}" style="flex:1">` +
        `<button type="button" class="botsBtn" data-bm-save="${i}" title="Save edit">💾</button>` +
        `<button type="button" class="botsBtn" data-bm-del="${i}" title="Delete">🗑</button></div>`,
    )
    .join("");
  const extra =
    `<div style="margin-top:10px;border-top:1px solid var(--border,#334);padding-top:8px">` +
    `<div style="display:flex;gap:6px;flex-wrap:wrap">` +
    `<button type="button" class="opt uxInlineBtn" data-id-doc="SOUL.md">SOUL.md</button>` +
    `<button type="button" class="opt uxInlineBtn" data-id-doc="USER.md">USER.md</button>` +
    `<button type="button" class="opt uxInlineBtn" data-id-doc="IDENTITY.md">IDENTITY.md</button>` +
    `<button type="button" class="opt uxInlineBtn" data-id-doc="DREAMS.md">DREAMS.md</button>` +
    `<button type="button" class="opt uxInlineBtn" id="bmConsolidate">✨ Consolidate Dreams</button>` +
    `<button type="button" class="opt uxInlineBtn" id="bmExportJson">⬇ Export JSON</button>` +
    `</div></div>`;
  const body = openSheet(
    `<h3>🧠 Memory: ${esc(bot?.name || botId)}</h3>` +
      (lineRows || `<p class="hint">No memory lines saved yet.</p>`) +
      extra +
      `<button type="button" class="opt" id="bmCloseBtn" style="margin-top:8px">Close</button>`,
    { key: "bot-memory" },
  );
  body?.querySelector("#bmCloseBtn")?.addEventListener("click", () => closeSheet());
  body?.querySelectorAll("[data-bm-save]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.bmSave);
      const inp = body.querySelector(`[data-bm-val="${i}"]`);
      const text = inp?.value?.trim() || "";
      if (text) ws?.send(JSON.stringify({ type: "bot_memory_update", botId, index: i, text }));
    }),
  );
  body?.querySelectorAll("[data-bm-del]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const m = botMemoryDeleteMessage(botId, Number(btn.dataset.bmDel));
      if (m) ws?.send(JSON.stringify(m));
    }),
  );
  body?.querySelectorAll("[data-id-doc]").forEach((btn) =>
    btn.addEventListener("click", () => {
      ws?.send(JSON.stringify({ type: "identity_doc_get", name: btn.dataset.idDoc }));
    }),
  );
  body?.querySelector("#bmConsolidate")?.addEventListener("click", () => {
    ws?.send(JSON.stringify({ type: "identity_dreams_consolidate", botId }));
  });
  body?.querySelector("#bmExportJson")?.addEventListener("click", () => {
    const blob = new Blob([JSON.stringify({ botId, lines }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFileName(`${(bot?.name || botId).toLowerCase().replace(/[^a-z0-9]+/g, "-")}-memory.json`);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
}
let cachedSchedules = [];

const botsTab = createBotsTab(document.getElementById("botsView"), {
  onKitchenMsg: (payload) => {
    if (ws?.readyState === WebSocket.OPEN && payload?.type) ws.send(JSON.stringify(payload));
  },
  onSttCleanup: requestSttCleanup,
  onReadMark: (threadKey, lastReadAt) => sendReadMark(threadKey, lastReadAt),
  onLoadThread: (id) => ws?.send(JSON.stringify({ type: "bot_thread", id })),
  // Picking a bot asks the host for its conversation, so the thread is ready when the bot opens.
  onSelectBot: (id) => ws?.send(JSON.stringify({ type: "bot_thread", id })),
  onClearThread: (id) => ws?.send(JSON.stringify({ type: "bot_thread_clear", id })),
  onStopBot: (id) => ws?.send(JSON.stringify({ type: "bot_stop", id })),
  onSteerBot: (botId, text) => {
    if (ws?.readyState !== WebSocket.OPEN) {
      setStatusMsg("Host disconnected — could not queue steer note.", true);
      return;
    }
    ws.send(JSON.stringify({ type: "bot_steer", botId, text }));
    setStatusMsg("Queuing mid-turn steer note…");
  },
  onDigestLoad: () => {
    if (ws?.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: "chief_of_staff_digest", limit: 25 }));
    ws.send(JSON.stringify({ type: "bot_findings_list", limit: 25 }));
  },
  onVoiceLiveLoad: () => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "voice_live_status" }));
  },
  onVoiceLiveSet: (mode) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "voice_live_set", mode }));
  },
  onVoteBot: (id, idx, vote) => ws?.send(JSON.stringify({ type: "bot_feedback", id, idx, vote })),
  onOpenMemory: (botId) => ws?.send(JSON.stringify({ type: "bot_memory_list", botId })),
  onOpenSecrets: (botId) => ws?.send(JSON.stringify({ type: "bot_secrets_list", botId })),
  onOpenKb: (botId) => ws?.send(JSON.stringify({ type: "bot_kb_list", botId })),
  onAudioOverview: (botId, title, summary) => {
    setStatusMsg("Generating 2-host Audio Overview…");
    ws?.send(JSON.stringify({ type: "bot_audio_overview", botId, title, summary }));
  },
  onOpenGroups: () => ws?.send(JSON.stringify({ type: "bot_groups_list" })),
  onOpenPages: () => ws?.send(JSON.stringify({ type: "bot_pages_list" })),
  onOpenSkills: () => {
    skillMgrEditing = null;
    skillMgrQuery = "";
    paintSkillManager("Loading skills…");
    ws?.send(JSON.stringify({ type: "skills_detailed_list" }));
  },
  onOpenPrompts: (onInsert) => {
    const paint = (query = "") => {
      const items = filterPromptLibrary(loadPromptLibrary(), query);
      const rows = items
        .map(
          (p) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0"><b>${esc(p.title)}</b> ` +
            `<small>${esc((p.tags || []).join(", "))}</small>` +
            `<div class="hint">${esc(p.text.slice(0, 120))}</div>` +
            `<div style="display:flex;gap:6px;margin-top:4px"><button type="button" class="smBtn" data-pl-use="${esc(p.id)}">Use</button>` +
            `<button type="button" class="smBtn" data-pl-del="${esc(p.id)}">🗑</button></div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>💡 Prompt Library</h3>` +
          `<input id="plSearchIn" class="uxInput" placeholder="Search prompts…" value="${esc(query)}" style="margin:6px 0">` +
          `<div>${rows || `<p class="hint">No matching templates.</p>`}</div>` +
          `<details style="margin-top:8px"><summary class="hint" style="cursor:pointer">+ Add template</summary>` +
          `<input id="plNewTitle" class="uxInput" placeholder="Title" style="margin:4px 0">` +
          `<input id="plNewTags" class="uxInput" placeholder="Tags (comma-separated)" style="margin:4px 0">` +
          `<textarea id="plNewText" class="uxInput" rows="3" placeholder="Prompt text (supports {{var}})"></textarea>` +
          `<button type="button" class="opt" id="plSaveBtn" style="margin-top:4px">Save Template</button></details>` +
          `<button type="button" class="opt" id="plCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#plCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#plSearchIn")?.addEventListener("change", (ev) => paint(ev.target.value));
      body?.querySelectorAll("[data-pl-use]").forEach((b) =>
        b.addEventListener("click", () => {
          const hit = loadPromptLibrary().find((x) => x.id === b.dataset.plUse);
          if (hit) {
            onInsert?.(hit.text);
            closeSheet();
          }
        }),
      );
      body?.querySelectorAll("[data-pl-del]").forEach((b) =>
        b.addEventListener("click", () => {
          deletePromptTemplate(b.dataset.plDel);
          paint(query);
        }),
      );
      body?.querySelector("#plSaveBtn")?.addEventListener("click", () => {
        const title = body.querySelector("#plNewTitle")?.value?.trim();
        const text = body.querySelector("#plNewText")?.value?.trim();
        const tags = body.querySelector("#plNewTags")?.value?.trim() || "";
        if (!title || !text) return;
        upsertPromptTemplate({ title, tags, text });
        paint(query);
      });
    };
    paint();
  },
  onOpenMeeting: () => {
    const body = openSheet(renderMeetingSheetHtml());
    body?.querySelector("#mtgCloseBtn")?.addEventListener("click", () => closeSheet());
    body?.querySelector("#mtgSumBtn")?.addEventListener("click", () => {
      const title = body.querySelector("#mtgTitleIn")?.value?.trim() || "Meeting Notes";
      const transcript = body.querySelector("#mtgTransIn")?.value || "";
      ws?.send(JSON.stringify({ type: "meeting_summarize", title, transcript }));
    });
  },
  onToggleWakeWord: () => {
    if (!window.__irisWakeWord) {
      window.__irisWakeWord = createWakeWordListener({
        onWake: () => setStatusMsg('Heard "Hey Iris" — tap Call or Dictate 🎙'),
      });
    }
    if (window.__irisWakeWord.isRunning()) {
      window.__irisWakeWord.stop();
      setStatusMsg("Wake word paused.");
    } else {
      const ok = window.__irisWakeWord.start();
      setStatusMsg(ok ? 'Listening for "Hey Iris" 🎙' : "Wake word unavailable on this browser.", !ok);
    }
  },
  onBranchBot: (id, idx) => ws?.send(JSON.stringify({ type: "bot_branch", id, idx })),
  onExportReply: (bot, entry) => {
    const rawText = String(entry?.text || "");
    const art = extractRenderableArtifact(rawText) || { lang: "markdown", code: rawText };
    openArtifactPane({
      key: bot.id,
      title: `${bot.name} · Export`,
      lang: art.lang,
      code: art.code,
      rawText,
      onExport: (format, title, content) => {
        ws?.send(JSON.stringify({ type: "export_reply", format, title, content }));
        setStatusMsg(`Exporting ${format.toUpperCase()}…`);
      },
    });
  },
  onQuickExport: (bot, entry, format, svg, title) => {
    const label = format === "xlsx" ? "Excel" : format.toUpperCase();
    ws?.send(
      JSON.stringify({
        type: "export_reply",
        format,
        title: title || bot.name || "Iris Export",
        content: String(entry?.text || ""),
        ...(svg ? { svg } : {}),
      }),
    );
    setStatusMsg(`Exporting ${label}…`);
  },
  onSearchThreads: () => openThreadSearch(),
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
  onRunBot: (id, text, images = [], model = undefined, temporary = false, opts = {}) => {
    ws?.send(
      JSON.stringify({
        type: "bot_run",
        id,
        text,
        images,
        ...(model ? { model } : {}),
        ...(temporary ? { temporary: true } : {}),
        ...(opts?.files?.length ? { files: opts.files } : {}),
        ...(opts?.sourcesOnly ? { sourcesOnly: true } : {}),
        ...(opts?.deepResearch ? { deepResearch: true } : {}),
      }),
    );
    setStatusMsg(temporary ? "Bot is thinking (temporary)…" : "Bot is thinking…");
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
  onLedgerList: () => ws?.send(JSON.stringify({ type: "ledger_list" })),
  onLedgerAction: (action, id) => {
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "ledger_action", action, id }));
  },
  onOpenUIAction: (verb, payload) => {
    const res = dispatchOpenUIAction(verb, payload, {
      send: (m) => {
        if (m.type === "bot_thread") {
          setMode("bots");
          botsTab.selectBot(m.id);
          return;
        }
        if (m.type === "open_bot_settings") {
          setMode("bots");
          botsTab.openBotSettings?.(m.id, m.field || "");
          return;
        }
        const out = m.type === "approval_reply" ? { type: "approval", id: m.id, decision: m.decision } : m;
        if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(out));
      },
    });
    if (!res.ok) setStatusMsg(res.reason, true);
  },
  onNotice: (text, err) => setStatusMsg(text, err),
  onMcpInspect: () => ws?.send(JSON.stringify({ type: "mcp_tools_inspect" })),
  onProjectChecks: () => openProjectChecks(),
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
    onImportSession: (raw) => {
      if (!hostOpen()) return;
      if (!raw.trim()) return setStatusMsg("Paste a .jsonl or JSON chat session first.", true);
      ws.send(JSON.stringify({ type: "session_import", raw }));
      setStatusMsg("Importing chat session…");
    },
    onScanSessions: () => {
      if (!hostOpen()) return;
      ws.send(JSON.stringify({ type: "session_scan_external" }));
      setStatusMsg("Scanning local chat sessions…");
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

/** Whether the action bar last showed the end-of-turn line. When this changes, the chat handler repaints the bar. */
let footerEndedPainted = false;

function paintQueue() {
  saveQueue(localStorage, queued);
  refreshRunPin();
  footerEndedPainted = turnHasEnded();
  renderQueue(
    queueBar,
    {
      queued,
      busy: false,
      runners: activeRunners,
      planSteps,
      lastCheckpoint,
      endOfTurn: footerEndedPainted,
      receipt: proofReceiptStore.latest(),
    },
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
      if (act.action === "turnMenu") {
        openTurnOptions();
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
// The Model Ladder asks for the host's snapshot over this link. A link that is not open answers false, so nothing waits.
setLadderSnapshotRequester(() => {
  if (!needsHostSnapshot({ desktop: isDesktopShell(), capacitor: Boolean(globalThis.Capacitor) })) return false;
  if (!ws || ws.readyState !== 1) return false;
  ws.send(JSON.stringify({ type: "ladder_snapshot" }));
  return true;
});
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
let usage = loadCachedUsage(localStorage);
let usageStatusError = "";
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
/** Owner-configured routing source order (S90-07..S90-14). The host keeps the copy that counts. */
let legOrder = (() => {
  try {
    return cleanSourceOrder(JSON.parse(localStorage.getItem(LEG_ORDER_KEY) || "null"));
  } catch {
    return [...DEFAULT_SOURCE_ORDER];
  }
})();
/** True when Iris picks sources automatically; false when manual legOrder is active (S91-03). */
let legOrderAuto = (() => {
  try {
    const raw = localStorage.getItem(LEG_ORDER_AUTO_KEY);
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    /* ignore storage errors */
  }
  return legOrder.join() === DEFAULT_SOURCE_ORDER.join();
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
// Cross-device read state (#112), synced via PC host `read_mark` / `read_state` with localStorage offline cache.
let readState = loadReadState(localStorage);
function sendReadMark(threadKey, lastReadAt = Date.now()) {
  const next = markThreadRead(readState, threadKey, lastReadAt);
  if (next === readState) return;
  readState = next;
  saveReadState(readState, localStorage);
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type: "read_mark", threadKey, lastReadAt: readState[threadKey] }));
  }
}
function applyIncomingReadState(remote) {
  const ahead = newerLocalMarks(readState, remote);
  const merged = mergeReadStates(readState, remote);
  if (merged !== readState) {
    readState = merged;
    saveReadState(readState, localStorage);
    botsTab.applyReadState?.(readState);
  }
  if (ws?.readyState === WebSocket.OPEN) {
    for (const m of ahead) {
      ws.send(JSON.stringify({ type: "read_mark", threadKey: m.threadKey, lastReadAt: m.lastReadAt }));
    }
  }
}
let chatSeen = loadChatSeen(localStorage);
let newLineSession = { chat: null, at: -1, markedFor: null };
let chatReadScrollBound = false;
function tryMarkActiveChatRead(scroller = document.getElementById("list")) {
  const key = activeChatId || "unified";
  if (newLineSession.chat !== key || !(newLineSession.at >= 0)) return;
  if (newLineSession.markedFor === newLineSession.at) return;
  const line = scroller?.querySelector?.(".chatNewLine");
  if (line && lineVisibleIn(scroller, line)) {
    newLineSession.markedFor = newLineSession.at;
    sendReadMark(chatReadKey(key), Date.now());
  }
}
const proofReceiptStore = createProofReceiptStore();
/** Draws the chat, puts the New line above the first unread item (#113), and marks read only once visible. */
function drawChat(items, itemsEl, emptyEl, opts) {
  renderChat(items, itemsEl, emptyEl, { ...(opts || {}) });
  const key = activeChatId || "unified";
  const rKey = chatReadKey(key);
  const hasTs = Array.isArray(items) && items.some((it) => Number(it?.ts ?? it?.at ?? 0) > 0);
  if (newLineSession.chat !== key) {
    const at = hasTs
      ? firstUnreadChatIndex(items, readState[rKey])
      : firstUnseenIndex(chatSeen[key], items.length);
    newLineSession = { chat: key, at, markedFor: null };
  }
  markUnseenDivider(itemsEl, items, newLineSession.at, opts);
  const seen = markChatSeen(chatSeen, key, items.length);
  if (seen !== chatSeen) {
    chatSeen = seen;
    saveChatSeen(localStorage, chatSeen);
  }
  const scroller = document.getElementById("list");
  if (scroller && !chatReadScrollBound) {
    chatReadScrollBound = true;
    scroller.addEventListener("scroll", () => tryMarkActiveChatRead(scroller), { passive: true });
  }
  if (newLineSession.at < 0) {
    if (hasTs) {
      const latestTs = items.reduce((m, it) => Math.max(m, Number(it?.ts ?? it?.at ?? 0) || 0), 0);
      if (latestTs > (readState[rKey] ?? 0)) sendReadMark(rKey, latestTs);
    }
  } else {
    tryMarkActiveChatRead(scroller);
  }
}
// Search asks the host for the chat list first. This flag marks that the next history reply belongs to Search.
let pendingSearch = false;
let lastSearchHistory = [];
let pendingBotSearchHits = [];
function openThreadSearch() {
  if (ws?.readyState !== WebSocket.OPEN) {
    setStatusMsg("Connect to host first.", true);
    return;
  }
  pendingSearch = true;
  pendingBotSearchHits = cachedBots.map((b) => ({
    id: `bot:${b.id}`,
    botId: b.id,
    title: `🤖 ${b.name}`,
    project: b.folder || "Bot",
    snippet: "",
  }));
  ws.send(JSON.stringify({ type: "history" }));
  ws.send(JSON.stringify({ type: "bot_search", query: "" }));
}
/** A chat picked in Search opens the way a chat picked in History does. */
function openChatFromSearch(id) {
  if (typeof id === "string" && id.startsWith("bot:")) {
    const botId = id.slice(4);
    document.getElementById("tabBots")?.click();
    botsTab.selectBot(botId);
    return;
  }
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
  if (Array.isArray(prefs.legOrder)) {
    legOrder = cleanSourceOrder(prefs.legOrder);
    localStorage.setItem(LEG_ORDER_KEY, JSON.stringify(legOrder));
  }
  if (typeof prefs.legOrderAuto === "boolean") {
    legOrderAuto = prefs.legOrderAuto;
    localStorage.setItem(LEG_ORDER_AUTO_KEY, legOrderAuto ? "1" : "0");
  } else if (Array.isArray(prefs.legOrder)) {
    legOrderAuto = legOrder.join() === DEFAULT_SOURCE_ORDER.join();
  }
  refreshUsage();
  syncChips();
showAppLockGate();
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

function pushLegOrder() {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "prefs", legOrder }));
}

function pushLegOrderAuto() {
  if (ws?.readyState === 1) ws.send(JSON.stringify({ type: "prefs", legOrderAuto }));
}

function activeModelId() {
  return isManual(preset)
    ? pickedModel
    : autoModelForPreset(preset, lastAutoModel, activeLeg, models);
}

function syncChips() {}

function activeSourceOrder() {
  return legOrderAuto ? DEFAULT_SOURCE_ORDER : legOrder;
}

function openUsageMetersSheet() {
  usageSheetOpen = true;
  showUsageSheet(usage, {
    statusError: usageStatusError,
    sourceOrder: activeSourceOrder(),
    onLeaderboard: () => openCostsSheet("leaderboard"),
    onRefresh: () => {
      ws?.send(JSON.stringify({ type: "status" }));
      ws?.send(JSON.stringify({ type: "github_auth_status" }));
    },
  });
  ws?.send(JSON.stringify({ type: "status" }));
  ws?.send(JSON.stringify({ type: "github_auth_status" }));
}

function refreshUsage() {
  const isPaired =
    Boolean(ws && ws.readyState === WebSocket.OPEN) ||
    Boolean(localStorage.getItem("iris.deviceToken"));
  renderUsageBar(usageBar, usage, {
    paired: isPaired,
    statusError: usageStatusError,
    sourceOrder: activeSourceOrder(),
    onOpen: () => openUsageMetersSheet(),
  });
  // Auto-repaint the usage sheet when fresh status arrives and it is still open
  if (usageSheetOpen) {
    if (document.querySelector("#sheet.open .uSheetCard, #sheet.open [data-usage-refresh]")) {
      showUsageSheet(usage, {
        statusError: usageStatusError,
        sourceOrder: activeSourceOrder(),
        onLeaderboard: () => openCostsSheet("leaderboard"),
        onRefresh: () => ws?.send(JSON.stringify({ type: "status" })),
      });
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
  const ctxEl = document.getElementById("chatContextMeter");
  if (ctxEl) {
    const agPct = Number(payload.antigravityContextPct ?? payload.quota?.antigravity?.contextPct ?? legs.find((l) => l.id === activeLeg)?.contextPct);
    if (Number.isFinite(agPct) && agPct >= 0) {
      ctxEl.textContent = `Ctx ${Math.round(agPct)}%`;
      ctxEl.hidden = false;
    } else {
      ctxEl.hidden = true;
    }
  }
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
  if (hasVisibleUsageProducts(payload.usage)) {
    usage = payload.usage;
    usageStatusError = "";
    saveCachedUsage(localStorage, usage);
  }
  // Do not let host credit-best overwrite the tier→model mapping.
  if (payload.pickedModel && isManual(preset)) pickedModel = payload.pickedModel;
  syncChips();
showAppLockGate();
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

/** Runs the last prompt again on a stronger model. The turn options menu runs it. */
function runOnStrongerModel() {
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
}

/** The chat is mid-run: the host reports it busy, or this phone sent a prompt whose final reply has not landed. */
function chatIsBusy(m) {
  return userStopped ? false : Boolean(m?.busy) || holdRun;
}

/** True once the host is idle and the chat's last item is a reply. Then the action bar shows the end-of-turn line. */
function turnHasEnded() {
  const items = lastChatMsg?.items || [];
  const last = items[items.length - 1];
  return Boolean(last) && last.k !== "human" && last.k !== "tool" && !chatIsBusy(lastChatMsg);
}

/** The last prompt this chat sent, read from the page. The turn options menu runs it again. */
function lastPromptText() {
  const human = [...document.querySelectorAll("#items .msg.human")];
  return human[human.length - 1]?.dataset?.rawBody || "";
}

/** Sends the last prompt again as a new turn. The turn options menu runs it. */
function runLastPromptAgain() {
  const prompt = lastPromptText();
  if (!prompt || !promptEl) return;
  promptEl.value = prompt;
  document.getElementById("send")?.click();
}

/** Opens the turn options menu for the turn that just ended: its checks, its one undo, the next steps and the retries. */
function openTurnOptions() {
  const receipt = proofReceiptStore.latest();
  openSheet(
    turnOptionsHtml({
      receipt,
      turnId: receipt?.turnId ? String(receipt.turnId) : "",
      checkpointId: lastCheckpoint?.id ? String(lastCheckpoint.id) : "",
      escalate: escalateTargetIndex(lastChatMsg?.items || [], false) >= 0,
      followUps: true,
      regen: Boolean(lastPromptText()),
    }),
    { key: "turn-options", redraw: openTurnOptions },
  );
}

/** Undoes one turn's file changes: the turn's own snapshot when it has one, else the checkpoint from before it. */
function undoThisTurn(turnId, checkpointId) {
  if (ws?.readyState !== WebSocket.OPEN) {
    setStatusMsg("Not connected to the host. Try again when Iris reconnects.", true);
    return;
  }
  if (turnId) {
    ws.send(JSON.stringify({ type: "undo_turn", turnId }));
    setStatusMsg(`Undoing turn ${turnId}…`);
  } else if (checkpointId) {
    ws.send(JSON.stringify({ type: "rewind", id: checkpointId }));
    lastCheckpoint = null;
    paintQueue();
    setStatusMsg("Rewinding to checkpoint…");
  }
  closeSheet();
}

/** Build the full renderChat option set once so every re-render uses the same handlers. */
function chatRenderOptions(msg) {
  const m = msg || {};
  const activeLabel =
    m.activeLabel || modelShortLabel(lastAutoModel || pickedModel || "Agent");
  askBranchCapsOnce();
  return {
    canBranchItem: (it) => Boolean(branchTargetOf(it, branchCaps)),
    // Up from the moment the prompt is sent until the final reply (turn_complete clears holdRun).
    busy: chatIsBusy(m),
    busySince: m.busySince || null,
    activity: m.activity || "",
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

let pmModeSetting = (() => {
  try {
    const saved = localStorage.getItem("iris.pmMode");
    if (saved === "on" || saved === "1") return "on";
    if (saved === "off" || saved === "0") return "off";
    return "auto";
  } catch {
    return "auto";
  }
})();

function paintPmModeBtn() {
  const btn = document.getElementById("chatPmModeBtn");
  if (!btn) return;
  const label = pmModeSetting === "on" ? "On" : pmModeSetting === "off" ? "Off" : "Auto";
  btn.textContent = `PM: ${label}`;
  btn.classList.toggle("on", pmModeSetting === "on");
  btn.setAttribute("aria-pressed", pmModeSetting === "on" ? "true" : "false");
}

function togglePmMode() {
  pmModeSetting = pmModeSetting === "auto" ? "on" : pmModeSetting === "on" ? "off" : "auto";
  try {
    localStorage.setItem("iris.pmMode", pmModeSetting);
  } catch {
    /* ignore */
  }
  paintPmModeBtn();
  const note =
    pmModeSetting === "auto"
      ? "PM: Auto — Stage 1 enables PM for complex or cross-app prompts."
      : pmModeSetting === "on"
        ? "PM: On — Project Manager tools enabled for every coding prompt."
        : "PM: Off — direct coding chat only.";
  setStatusMsg(note);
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
  renderNextActionsBubble(document.getElementById("nextBubble"), []);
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
showAppLockGate();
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
    pmMode: pmModeSetting,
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
  else {
    const plannerM = localStorage.getItem("iris.plannerModel") || "";
    const executorM = localStorage.getItem("iris.executorModel") || "";
    const pairPick = usePlan || activeMode === "plan" ? plannerM : executorM;
    if (pairPick) payload.model = pairPick;
  }
  const wsOpen = Boolean(ws && ws.readyState === 1);
  if (!wsOpen && (cloudMode === "cloud" || cloudMode === "auto")) {
    void (async () => {
      const chatItems = Array.isArray(lastChatMsg?.items) ? [...lastChatMsg.items] : [];
      const nowTs = Date.now();
      chatItems.push({ k: "human", role: "user", program: "You", body: text, text, time: formatTurnDateTime(nowTs), ts: nowTs });
      lastChatMsg = { ...(lastChatMsg || { id: activeChatId || "unified", activeLabel: "Cloud Direct" }), items: chatItems };
      drawChat(chatItems, itemsEl, emptyEl, chatRenderOptions(lastChatMsg));
      if (needsFirstCloudWarning(cloudMode)) {
        markFirstCloudWarningShown();
        setStatusMsg("First cloud run this session — billing your cloud account.");
      }
      setRunStage("Calling cloud API directly…");
      try {
        const res = await runOfflineCloudChat({
          storage: localStorage,
          items: chatItems.slice(0, -1),
          prompt: text,
          preferredModel: isManual(preset) ? pickedModel : "",
        });
        const turn = {
          id: `offline_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          prompt: text,
          reply: res.text,
          provider: res.provider,
          model: res.model,
          tokens: res.tokens,
          costUsd: res.costUsd,
          ts: Date.now(),
          chatId: activeChatId || "unified",
        };
        appendOfflineCloudTurn(localStorage, turn);
        chatItems.push({
          k: "assistant",
          role: "assistant",
          program: "Cloud Direct",
          body: res.text,
          text: res.text,
          model: `${res.provider}/${res.model}`,
          time: formatTurnDateTime(turn.ts),
          ts: turn.ts,
        });
        lastChatMsg = { ...lastChatMsg, activeLabel: `${res.provider}/${res.model}`, items: chatItems };
        drawChat(chatItems, itemsEl, emptyEl, chatRenderOptions(lastChatMsg));
        setStatusMsg(`Offline Cloud · ${res.provider}/${res.model}`);
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        const failTs = Date.now();
        chatItems.push({
          k: "assistant",
          role: "assistant",
          program: "Cloud Direct",
          body: `⚠️ Offline Cloud error: ${errMsg}`,
          text: `⚠️ Offline Cloud error: ${errMsg}`,
          time: formatTurnDateTime(failTs),
          ts: failTs,
        });
        lastChatMsg = { ...lastChatMsg, items: chatItems };
        drawChat(chatItems, itemsEl, emptyEl, chatRenderOptions(lastChatMsg));
        setStatusMsg(`Offline Cloud failed`);
      } finally {
        holdRun = false;
        sending = false;
        setRunStage("");
        paintQueue();
      }
    })();
    void playHaptic("send");
    return;
  }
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
  void clearVault(localStorage);
  lastVaultStatus = { count: 0, backedBy: lastVaultStatus.backedBy };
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
showAppLockGate();
      pushPrefs();
    },
    onUnlockManual: () => {
      preset = "manual";
      localStorage.setItem("iris.preset", "manual");
      syncChips();
showAppLockGate();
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

const SYNCED_UI_KEYS = new Set([
  "iris.theme",
  "iris.preset",
  "iris.model",
  "iris.textSize",
  "iris.sounds",
  "iris.keepAwake",
  "iris.mode",
  "iris.codeDual",
  "iris.favoriteRepos",
  "iris.repoPresets",
  "iris.cloudMode",
  "iris.vimMode",
  "iris.autoCommit",
  "iris.fastMode",
  "iris.keepGoing",
  CHAT_TURN_CAP_KEY,
  PER_TURN_BUDGET_KEY,
]);
let applyingRemoteSettings = false;
const rawSetItem = Storage.prototype.setItem;
Storage.prototype.setItem = function (key, value) {
  rawSetItem.call(this, key, value);
  if (!applyingRemoteSettings && this === localStorage && SYNCED_UI_KEYS.has(String(key))) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify({ type: "ui_settings_save", patch: { [String(key)]: String(value) } }));
    }
  }
};

function applySyncedUiSettings(settings) {
  if (!settings || typeof settings !== "object") return;
  applyingRemoteSettings = true;
  try {
    let changed = false;
    let nextTurnCap = null;
    let nextBudget = null;
    for (const [k, v] of Object.entries(settings)) {
      if (!SYNCED_UI_KEYS.has(k) || typeof v !== "string") continue;
      let val = v;
      if (k === CHAT_TURN_CAP_KEY) {
        val = normalizeChatTurnCap(v);
        if (val === null) continue;
        nextTurnCap = val;
      } else if (k === PER_TURN_BUDGET_KEY) {
        val = normalizePerTurnBudget(v);
        if (val === null) continue;
        nextBudget = val;
      }
      if (localStorage.getItem(k) !== val) {
        rawSetItem.call(localStorage, k, val);
        changed = true;
      }
    }
    if (nextTurnCap !== null || nextBudget !== null) {
      applyChatLimitsDom(document, { turnCap: nextTurnCap, perTurnBudget: nextBudget });
    }
    if (!changed) return;
    const t = settings["iris.theme"];
    if (t && THEMES[t]) document.documentElement.dataset.theme = t;
    const p = settings["iris.preset"];
    if (p && typeof preset !== "undefined") {
      preset = p;
      syncChips?.();
    }
    const ts = settings["iris.textSize"];
    if (ts) document.documentElement.style.setProperty("--iris-font-scale", ts);
    const m = settings["iris.mode"];
    if (m && getMode().mode !== m) {
      setMode(m);
      if (m === "images") openImagesTab();
      else if (m === "audio") openAudioTab();
      else if (m === "bots") refreshBotsTabData();
    } else if (m === "images" && !imagesTab) {
      openImagesTab();
    } else if (m === "audio" && !audioTab) {
      openAudioTab();
    }
  } finally {
    applyingRemoteSettings = false;
  }
}

// Whether the host is this PC's own console. Only then does Settings offer Devices.
let isPcConsole = false;
// The open Devices sheet's body, while it is open. The sheet asks the host again every two seconds.
let devicesBody = null;
let cachedDevices = [];
let deviceRole = "admin";
let allowedBotIds = null;
const devicesSend = (obj) => ws?.send(JSON.stringify(obj));

function preferredInviteHost() {
  const rungs = savedRungs();
  const tun = rungs.find((r) => typeof r?.ws === "string" && r.ws.startsWith("wss://"));
  return tun?.ws || localStorage.getItem("iris.ws") || hostEl?.value || "ws://127.0.0.1:7842";
}

function devicesOpts() {
  const publicWebUrl =
    /^https:\/\//i.test(window.location?.origin || "") && !/localhost|127\.0\.0\.1/.test(window.location.hostname)
      ? window.location.origin
      : "";
  return { bots: cachedBots, hostWs: preferredInviteHost(), publicWebUrl };
}

function openDevicesSheet() {
  const body = openSheet(devicesShellHtml());
  if (!body) return;
  devicesBody = body;
  body.querySelector("[data-dev-close]")?.addEventListener("click", () => closeSheet());
  renderDevices(
    body,
    { devices: cachedDevices, code: null, pending: [], invites: [] },
    devicesSend,
    Date.now(),
    { ...devicesOpts(), forceInviteRender: true },
  );
  devicesSend({ type: "devices_list" });
  const timer = setInterval(() => {
    if (!body.isConnected) {
      clearInterval(timer);
      if (devicesBody === body) devicesBody = null;
      return;
    }
    devicesSend({ type: "devices_list" });
  }, 2000);
}

function applyPaired(msg) {
  isPcConsole = msg.pcConsole === true;
  deviceRole = typeof msg.deviceRole === "string" ? msg.deviceRole : "admin";
  allowedBotIds = Array.isArray(msg.allowedBotIds) ? msg.allowedBotIds : null;
  document.body?.classList.toggle("guest-mode", deviceRole === "bot_guest");
  if (usageBar) usageBar.hidden = deviceRole === "bot_guest";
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
  syncNativeBriefingTtsPrefs({
    mode: localStorage.getItem(TTS_ON_KEY) || "",
    channel: ttsSettings().channel,
    voice: ttsSettings().deviceVoice,
  });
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
  if (deviceRole === "bot_guest") {
    setMode("bots");
    if (allowedBotIds?.[0]) botsTab.selectBot(allowedBotIds[0]);
    ws?.send(JSON.stringify({ type: "kitchen_state_get" }));
    applySnap(msg);
    return;
  }
  if (
    getMode().mode === "images" ||
    document.getElementById("imagesView")?.classList.contains("on") ||
    document.getElementById("tabImages")?.classList.contains("on")
  ) {
    openImagesTab();
  }
  if (
    getMode().mode === "audio" ||
    document.getElementById("audioView")?.classList.contains("on") ||
    document.getElementById("tabAudio")?.classList.contains("on")
  ) {
    openAudioTab();
  }
  applySnap(msg);
}

function bindSocket(socket) {
  ws = socket;
  setCliSender((msg) => ws?.send(JSON.stringify(msg)));
  setConnOk(true);
  hideUnreachable();
  // The host answers each ping. An idle tunnel socket that stops answering is given up after about a minute and reconnected
  // at once (Dec 2026: a dropped idle socket left the page on "Reconnecting…"). The socket here is already paired.
  const keepAlive = createKeepAlive({
    send: (msg) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
    },
    onDead: () => {
      if (ws !== socket) return;
      socket.close(4000, "silent");
      gone();
    },
  });
  keepAlive.start();
  ws.addEventListener("message", (ev) => {
    let msg;
    try {
      msg = JSON.parse(String(ev.data));
    } catch {
      return;
    }
    keepAlive.heard();
    if (msg.type === "pong") {
      keepAlive.pong();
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
      // This phone's public key for sealed pictures (media-seal.js). The host seals each picture to it. Only the public half goes out.
      ws?.send(JSON.stringify({ type: "media_key", publicKey: mediaKeyPublicB64(loadMediaKey()) }));
      if (msg.uiSettings && Object.keys(msg.uiSettings).length > 0) {
        applySyncedUiSettings(msg.uiSettings);
      } else if (msg.uiSettings) {
        const seed = {};
        for (const k of SYNCED_UI_KEYS) {
          const v = localStorage.getItem(k);
          if (v !== null) seed[k] = v;
        }
        if (Object.keys(seed).length > 0) {
          ws?.send(JSON.stringify({ type: "ui_settings_save", patch: seed }));
        }
      }
      if (msg.chatUsage) hydrateChatUsage(msg.chatUsage);
      refreshChatUsagePill();
      applyPaired(msg);
      refreshBotsTabData();
  if (deviceRole === "bot_guest") {
    setMode("bots");
    if (allowedBotIds?.[0]) botsTab.selectBot(allowedBotIds[0]);
    ws?.send(JSON.stringify({ type: "kitchen_state_get" }));
    applySnap(msg);
    return;
  }
      if (isCloudKeySyncEnabled(localStorage)) {
        ws?.send(JSON.stringify({ type: "cloud_keys_sync" }));
      }
      const pendingOffline = loadOfflineCloudQueue(localStorage);
      if (pendingOffline.length > 0) {
        ws?.send(JSON.stringify({ type: "cloud_offline_sync", turns: pendingOffline }));
      }
    } else if (msg.type === "cloud_keys_synced") {
      if (isCloudKeySyncEnabled(localStorage) && msg.keys) {
        void saveKeysToVault(msg.keys, localStorage).then((st) => {
          if (st && typeof st.count === "number") lastVaultStatus = st;
        });
      }
    } else if (msg.type === "cloud_plugins_list_result") {
      openCloudPluginsSheet(msg.plugins || []);
    } else if (msg.type === "cloud_offline_synced") {
      clearSyncedOfflineTurns(localStorage, msg.ids || []);
    } else if (msg.type === "setup_result") {
      setStatusMsg(msg.detail || "Setting up leg");
    } else if (msg.type === "cli_status_result") {
      receiveCliStatus(msg);
    } else if (msg.type === "cli_progress") {
      receiveCliProgress(msg);
    } else if (msg.type === "cli_install_result") {
      receiveCliInstallResult(msg);
    } else if (msg.type === "leg_disconnect_result") {
      receiveLegChangeResult(msg);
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
      if (typeof msg.goal === "boolean") keepGoingOn = msg.goal;
      if (typeof msg.autoCommit === "boolean") autoCommitOn = msg.autoCommit;
      if (typeof msg.fast === "boolean") fastOn = msg.fast;
    } else if (msg.type === "skills_detailed_result") {
      cachedSkillsDetailed = Array.isArray(msg.skills) ? msg.skills : [];
      if (skillMgrOpen) paintSkillManager();
    } else if (msg.type === "skill_detail") {
      const sk = msg.skill;
      if (skillMgrOpen && sk) {
        skillMgrEditing = {
          isNew: false,
          name: sk.slug || sk.name || "",
          description: cachedSkillsDetailed.find((x) => x.name === (sk.slug || sk.name))?.description || "",
          content: sk.content || "",
        };
        paintSkillManager();
      }
    } else if (msg.type === "skill_deps_result") {
      const note = msg.ok
        ? `Dependencies OK ✓${msg.permissions?.length ? ` · Permissions: ${msg.permissions.join(", ")}` : ""}`
        : `Missing — bins: ${(msg.missingBins || []).join(", ") || "none"} · env: ${(msg.missingEnv || []).join(", ") || "none"}`;
      if (skillMgrOpen) paintSkillManager(note);
      else setStatusMsg(note, !msg.ok);
    } else if (msg.type === "skill_security_result") {
      const note = msg.ok
        ? "Security scan passed ✓ (0 high-severity findings)"
        : `Blocked: ${(msg.findings || []).map((f) => `${f.severity}:${f.id}`).join(", ")}`;
      if (skillMgrOpen) paintSkillManager(note);
      else setStatusMsg(note, !msg.ok);
    } else if (msg.type === "skill_bundle_exported") {
      if (msg.ok && msg.bundle) {
        const blob = new Blob([JSON.stringify(msg.bundle, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        const fileName = exportFileName(`${msg.bundle.slug}.iris-skill.json`);
        a.download = fileName;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        if (skillMgrOpen) paintSkillManager(`Exported ${fileName} ✓`);
      }
    } else if (msg.type === "skill_bundle_imported") {
      if (Array.isArray(msg.skills)) cachedSkillsDetailed = msg.skills;
      paintSkillManager(msg.ok ? `Imported "${msg.slug}" ✓` : msg.error || "Import failed");
    } else if (msg.type === "skills_result" || msg.type === "skill_saved" || msg.type === "skill_deleted") {
      if (Array.isArray(msg.skills)) {
        botsTab.setSkills(msg.skills);
        const wrap = document.getElementById("chatSkillsList");
        const countEl = document.getElementById("codingSkillsCount");
        let sel = [];
        try { sel = JSON.parse(localStorage.getItem("iris.codingSkills") || "[]"); } catch { sel = []; }
        if (countEl) {
          const activeCount = msg.skills.filter((s) => sel.includes(s.name)).length;
          countEl.textContent = activeCount > 0 ? `(${activeCount} on · ${msg.skills.length})` : `(${msg.skills.length})`;
        }
        if (wrap) {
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
    } else if (msg.type === "read_state") {
      applyIncomingReadState(msg.state);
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
      if (refreshingFile && normalizeWorkspaceName(msg.name) === normalizeWorkspaceName(refreshingFile)) {
        // A live reload: repaint in place, quietly, and only if the reader still has that file open.
        refreshingFile = null;
        if (normalizeWorkspaceName(workspaceFileView().name) === normalizeWorkspaceName(msg.name)) {
          showWorkspaceFile(msg, { keepScroll: true });
        }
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
      if (files.length && getMode() !== "files" && getMode() !== "dual" && getMode() !== "triple") {
        setTabUnread("files", files.length);
      }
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
      const { view, name } = workspaceFileView();
      if (view === "file" && name && ws) {
        const hit = (msg.events || []).some(
          (ev) =>
            ev?.kind === "edit" &&
            ev.file &&
            openFileToReload({ view, openName: name, changed: [{ name: ev.file }] }),
        );
        if (hit) {
          refreshingFile = name;
          ws.send(JSON.stringify({ type: "file", name }));
        }
      }
    } else if (
      typeof msg.type === "string" &&
      (msg.type.startsWith("image_") || msg.type.startsWith("studio_"))
    ) {
      imagesTab?.handle(msg);
      // Same words in every mode: no prompt, engine or picture on the lock screen.
      if (msg.type === "image_done" || msg.type === "image_recipe_done" || msg.type === "image_error") {
        if (getMode() !== "images") setTabUnread("images", getTabUnread("images") + 1);
        if ((msg.type === "image_done" || msg.type === "image_recipe_done") && document.hidden)
          notifyShade("Iris", imageNoticeBody());
      }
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
      const openV = workspaceFileView();
      if (openV.view === "file" && openV.name && ws && ws.readyState === 1) {
        const openBase = openV.name.split(/[/\\]/).pop()?.toLowerCase() || "";
        const evs = Array.isArray(msg.events) ? msg.events : [];
        const touched =
          (msg.file && String(msg.file).toLowerCase().endsWith(openBase)) ||
          evs.some((ev) => String(ev?.file || ev?.target || "").toLowerCase().includes(openBase));
        if (touched && Date.now() - lastLiveFileRefreshAt > 1200) {
          lastLiveFileRefreshAt = Date.now();
          refreshingFile = openV.name;
          ws.send(JSON.stringify({ type: "file", name: openV.name }));
        }
      }
      renderLiveEditPane(document.getElementById("paneLiveView"), msg, {
        pinnedFile: pinnedLiveFile,
        onReadMark: (ts) => sendReadMark(LIVE_READ_KEY, ts),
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
      stillRunningAfterStop = Array.isArray(msg.stillRunning) ? msg.stillRunning : [];
      if (lastChatMsg) lastChatMsg = { ...lastChatMsg, busy: false };
      paintQueue();
      setStatusMsg(stopStatusText(stillRunningAfterStop));
    } else if (msg.type === "next_actions_update") {
      renderNextActionsBubble(document.getElementById("nextBubble"), msg.actions || [], {
        onPick: (action) => {
          if (action?.prompt) sendPrompt(action.prompt);
        },
      });
    } else if (msg.type === "turn_failover") {
      const channels = getNotifyChannels();
      if (shouldAlertTurnEvent("turn_failover", { channels })) {
        const dest = msg.to ? `→ ${msg.to}` : "no backup left";
        notifyShade("Iris · Failover", `${msg.from || "Leg"} ${dest}: ${msg.reason || "switching model"}`);
        playHaptic(hapticKindFor("turn_failover"));
      }
      if (getMode() === "bots" || getMode() === "images" || getMode() === "audio" || getMode() === "feed") {
        setTabUnread("chat", getTabUnread("chat") + 1);
      }
    } else if (msg.type === "turn_complete") {
      const wasStopped = userStopped || msg.stopReason === "cancelled";
      holdRun = false;
      sawBusy = false;
      sending = false;
      holdSince = 0;
      idlePollCount = 0;
      // The turn is over on the host too, so the last host reading no longer keeps the run card up.
      if (lastChatMsg) lastChatMsg = { ...lastChatMsg, busy: false };
      paintQueue();
      // Cloud mode: this turn may have spent cloud money, so ask for today's total again (the near-cap notice reads it).
      if (cloudMode === "cloud") ws?.send(JSON.stringify({ type: "budget_get" }));
      if (document.getElementById("feedView")?.classList.contains("active") && ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "feed_page" }));
      }
      // After Stop, keep the latch until a chat poll shows the host idle, so a busy flap cannot
      // bounce the card or flush the kept queue into the still-draining cancelled turn.
      if (wasStopped) {
        userStopped = true;
        setStatusMsg(stopStatusText(stillRunningAfterStop));
        stillRunningAfterStop = [];
      } else {
        userStopped = false;
        flushQueue();
        if (Array.isArray(msg.nextActions)) {
          renderNextActionsBubble(document.getElementById("nextBubble"), msg.nextActions, {
            onPick: (action) => {
              if (action?.prompt) sendPrompt(action.prompt);
            },
          });
        }
        if (getMode() !== "chat" && getMode() !== "dual" && getMode() !== "triple") {
          setTabUnread("chat", getTabUnread("chat") + 1);
        }
        if (
          shouldAlertTurnEvent("turn_complete", {
            quietActive: Boolean(lastBudgetSummary?.config?.quietHours?.enabled),
            channels: getNotifyChannels(),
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
      const prevRepoPath = lockedRepo?.path || "";
      paintRepo(msg.lock);
      if (prevRepoPath && msg.lock?.path && prevRepoPath !== msg.lock.path) {
        browseRepoPath = "";
        lastChatMsg = null;
        drawChat([], itemsEl, emptyEl, chatRenderOptions({}));
        clearLiveStream();
        lastLiveData = null;
        ws?.send(JSON.stringify({ type: "stream_history", limit: 2 }));
        ws?.send(liveRequest());
        ws?.send(JSON.stringify({ type: "file_index" }));
      }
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
showAppLockGate();
            }
            ws?.send(JSON.stringify({ type: "repo_lock", path }));
          },
          onClone: (slug) => {
            setStatusMsg(`Cloning ${slug}…`);
            ws?.send(JSON.stringify({ type: "repo_clone", slug }));
          },
          onCreate: ({ name, description, private: isPrivate }) => {
            setStatusMsg(`Creating repo ${name}…`);
            ws?.send(JSON.stringify({ type: "repo_create", name, description, private: isPrivate }));
          },
          onRepoAction: (act) => {
            if (act === "code-intel") showCodeIntelSheet({ send: (m) => ws?.send(JSON.stringify(m)) });
            else if (act === "tools") showToolsSheet({ send: (m) => ws?.send(JSON.stringify(m)) });
            else if (act === "rules") showRulesSheet({ send: (m) => ws?.send(JSON.stringify(m)) });
            else if (act === "pr-review") ws?.send(JSON.stringify(prReviewMessage()));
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
      if (lastCheckpoint?.id && itemsEl) {
        const users = itemsEl.querySelectorAll(".msg.user");
        const lastUser = users[users.length - 1];
        if (lastUser && !lastUser.querySelector("[data-rewind-cp]")) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "smBtn ghost";
          btn.setAttribute("data-rewind-cp", lastCheckpoint.id);
          btn.title = "Rewind files & mark chat from this message";
          btn.textContent = "↺ Rewind";
          lastUser.appendChild(btn);
        }
      }
      paintQueue();
    } else if (msg.type === "side_question_result") {
      const outEl = document.getElementById("sideQOut");
      if (outEl) {
        outEl.innerHTML = msg.ok
          ? `<div class="hint" style="margin-bottom:4px">Answered by ${esc(String(msg.model || "").replace(/^pool:/, ""))}</div><div style="white-space:pre-wrap">${esc(String(msg.answer || ""))}</div>`
          : `<div class="hint">${esc(String(msg.error || "Failed"))}</div>`;
      } else {
        setStatusMsg(msg.answer ? `Side Q: ${msg.answer.slice(0, 90)}` : "Side Q complete.");
      }
    } else if (msg.type === "diff_review") {
      showDiffReviewSheet(msg, {
        onRevert: (path) => ws?.send(JSON.stringify({ type: "diff_revert_file", path })),
        onCommit: (message) => ws?.send(JSON.stringify({ type: "diff_commit", message })),
        onHunks: (id) => ws?.send(JSON.stringify({ type: "rewind_hunks", id })),
        onRewind: (id) => {
          ws?.send(JSON.stringify({ type: "rewind", id }));
          setStatusMsg("Rewinding to checkpoint…");
        },
        onDeck: () => {
          resetKept();
          ws?.send(JSON.stringify({ type: "diff_hunks" }));
        },
      });
    } else if (msg.type === "rewind_hunks_result") {
      showRewindHunksSheet(msg, {
        onRevert: ({ id, path, index, fingerprint }) =>
          ws?.send(JSON.stringify({ type: "rewind_hunk_revert", id, path, index, fingerprint, confirm: true })),
      });
    } else if (msg.type === "rewind_hunk_revert_result") {
      setStatusMsg(msg.message || (msg.ok ? "Hunk reverted." : "The hunk was not reverted."), !msg.ok);
      // Re-list the hunks, so a reverted row disappears and the rest stay armed-free.
      if (msg.ok && msg.checkpointId) ws?.send(JSON.stringify({ type: "rewind_hunks", id: msg.checkpointId }));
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
      setStatusWithBadge(msg.message || (msg.ok ? "Done" : "Failed"), coAuthorBadgeHtml(msg.coAuthors), !msg.ok);
    } else if (msg.type === "bots_list") {
      cachedBots = Array.isArray(msg.bots) ? msg.bots : [];
      botsTab.setBots(cachedBots, msg.saved || null);
      for (const b of cachedBots) {
        if (b?.id && isBriefingSpeechBot(b.name) && !requestedBriefingSpeechIds.has(b.id)) {
          requestedBriefingSpeechIds.add(b.id);
          ws?.send(JSON.stringify({ type: "bot_thread", id: b.id }));
        }
      }
    } else if (msg.type === "schedules_list") {
      cachedSchedules = Array.isArray(msg.schedules) ? msg.schedules : [];
      botsTab.setSchedules(cachedSchedules);
    } else if (msg.type === "routines_list") {
      botsTab.setRoutines(Array.isArray(msg.routines) ? msg.routines : []);
    } else if (msg.type === "ledger_result") {
      botsTab.setLedger(Array.isArray(msg.rows) ? msg.rows : [], msg.audit ?? null);
      if (msg.error) setStatusMsg(msg.error, true);
    } else if (msg.type === "bot_steer_queued") {
      botsTab.setSteerPending?.(msg.botId, msg.pending);
      setStatusMsg(msg.queued ? `Steer queued (${msg.pending}) for next step.` : "Empty steer note ignored.");
    } else if (msg.type === "chief_of_staff_digest_result") {
      botsTab.setDigest?.({ digest: String(msg.digest || "") });
    } else if (msg.type === "bot_findings") {
      botsTab.setDigest?.({ items: Array.isArray(msg.items) ? msg.items : [] });
    } else if (msg.type === "voice_live_status_result") {
      botsTab.setVoiceLiveStatus?.(msg);
      if (msg.ok) setStatusMsg(`Voice engine: ${msg.resolved || msg.mode}`);
    } else if (msg.type === "replit_leg") {
      replitState = msg;
      replitError = msg.ok === false && msg.error ? String(msg.error) : "";
      if (replitError) setStatusMsg(replitError, true);
      else if ("ok" in msg && msg.ok) setStatusMsg("Saved Replit workspace handoff.");
      if (document.getElementById("sheet")?.classList.contains("open") && document.querySelector("[data-replit-panel]")) {
        paintLegs();
      }
    } else if (msg.type === "stt_cleanup_result") {
      const cb = msg.reqId ? pendingSttCleanups.get(msg.reqId) : null;
      if (cb) {
        pendingSttCleanups.delete(msg.reqId);
        cb(msg);
      }
    } else if (msg.type === "feed_page_result") {
      ensureFeedTab()?.setPage(msg, Boolean(msg.append));
      if (getMode() !== "feed" && Number.isFinite(Number(msg.unreadCount))) {
        setTabUnread("feed", Number(msg.unreadCount));
      }
    } else if (msg.type === "feed_open_thread") {
      const targetBot = cachedBots.find((b) => b.id === msg.actor || b.name === msg.actor);
      if (targetBot) {
        setMode("bots");
        botsTab.selectBot(targetBot.id);
      } else {
        setMode("chat");
      }
    } else if (msg.type === "feed_action_result") {
      if (!msg.ok && msg.error) setStatusMsg(msg.error, true);
    } else if (msg.type === "feed_comment_result") {
      if (!msg.ok && msg.error) setStatusMsg(msg.error, true);
      else setStatusMsg("Comment sent.");
    } else if (msg.type === "ladder_snapshot") {
      deliverLiveLadderSnapshot(msg.snapshot ?? null);
    } else if (msg.type === "bot_ladder") {
      botsTab.setModels(Array.isArray(msg.ladder) ? msg.ladder : []);
    } else if (msg.type === "bot_thread") {
      botsTab.setThread(msg.id, msg.entries, Boolean(msg.speak));
      cacheThreadSnapshot(msg.id, msg.name || msg.id, msg.entries);
      const threadBot = cachedBots.find((b) => b?.id === msg.id);
      if (threadBot && isBriefingSpeechBot(threadBot.name)) {
        if (isAndroidSpeech() && readAloudOnForBot(threadBot.name)) {
          const entry = latestSpeechEntry(msg.entries);
          if (entry) {
            const key = newsSpeechEntryKey(msg.id, entry);
            const settings = ttsSettings();
            void nativeSpeakBriefing({
              botId: msg.id,
              key,
              text: String(entry.text || "").trim(),
              channel: settings.channel,
              voice: settings.deviceVoice,
            }).then((out) => {
              // Older APKs without speakBriefing fall back to the web speech helper.
              if (out === null) {
                maybeSpeakUnreadBriefingSpeech({ botId: msg.id, botName: threadBot.name, entries: msg.entries });
              }
            });
          }
        } else {
          maybeSpeakUnreadBriefingSpeech({ botId: msg.id, botName: threadBot.name, entries: msg.entries });
        }
      }
      // A thread from a request carries the reply still being written. A broadcast without it leaves that reply alone.
      if ("live" in msg) botsTab.setLive(msg.id, msg.live ?? null);
    } else if (msg.type === "briefing_speech") {
      const botName = msg.name || cachedBots.find((b) => b?.id === msg.botId)?.name || "";
      if (isAndroidSpeech()) {
        if (readAloudOnForBot(botName || "News Bot")) {
          const settings = ttsSettings();
          void nativeSpeakBriefing({
            botId: msg.botId,
            key: msg.key,
            text: msg.text,
            channel: settings.channel,
            voice: settings.deviceVoice,
          });
        }
      } else {
        maybeSpeakUnreadBriefingSpeech({
          botId: msg.botId,
          botName: botName || "News Bot",
          entries: [{ role: "schedule", kind: "speech", speech: true, text: msg.text, at: msg.at }],
        });
      }
    } else if (msg.type === "bot_temp_entry") {
      botsTab.appendTempEntry?.(msg.id, msg.entry);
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
      if (!document.body.classList.contains("bots-only")) setBotsUnread(getTabUnread("bots") + 1);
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
    } else if (deliverVoiceReply(msg, { voices: voiceEngines, audio: audioTab })) {
      // The engine list reply reaches the Voices sheet and the Audio tab (voice-reply-route.js).
    } else if (voiceEngines.handle(msg)) {
      // Install and progress messages are handled in voice-engines-controller.js.
    } else if (msg.type === "local_models_result") {
      // The catalog models first, then every other AA-scored open-weight model (listed for size and fit only).
      lastLocalModels = [...(msg.models || []), ...(msg.aaModels || [])];
      if (document.querySelector("#sheet.open [data-leg]")) paintLegs();
    } else if (msg.type === "local_model_install_done" || msg.type === "local_model_uninstall_done") {
      setStatusMsg(msg.ok ? msg.message || "Done." : msg.message || "Local model action failed.", !msg.ok);
      // An install window that is still open takes the host's answer: it stops, drops Cancel, and says how the pull ended.
      if (msg.type === "local_model_install_done") finishLocalInstallModal(msg);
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
    } else if (ownerQuestionChoices(msg)) {
      // The host asks a question with ask_owner (A-036). The choices are the buttons, and the answer goes back as an approval.
      const choices = ownerQuestionChoices(msg);
      openSheet(ownerQuestionSheetHtml(msg, choices));
      renderActionBar(actionBar, choices, (label) => {
        ws.send(JSON.stringify(ownerAnswerMessage(msg, label)));
        renderActionBar(actionBar, []);
        closeSheet();
      });
      setStatusMsg(String(msg.question).trim().slice(0, 300));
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
      lastSearchHistory = msg.conversations || [];
      showGlobalSearchSheet([...pendingBotSearchHits, ...lastSearchHistory], openChatFromSearch);
    } else if (msg.type === "bot_search_result") {
      pendingBotSearchHits = Array.isArray(msg.hits) ? msg.hits : [];
      if (document.getElementById("globalSearchIn")) {
        showGlobalSearchSheet([...pendingBotSearchHits, ...lastSearchHistory], openChatFromSearch);
      }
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
      // The action bar's end-of-turn line appears once the host is idle and the reply is in.
      if (turnHasEnded() !== footerEndedPainted) paintQueue();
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
showAppLockGate();
      }
      if (hasVisibleUsageProducts(msg.usage)) {
        usage = msg.usage;
        usageStatusError = "";
        saveCachedUsage(localStorage, usage);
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
    } else if (msg.type === "revert_turn_result" || msg.type === "undo_turn_result") {
      setStatusMsg(msg.message || (msg.ok ? "Restored pre-turn checkpoint." : "Undo failed."), !msg.ok);
      if (msg.ok) {
        lastSnapshotId = null;
        proofReceiptStore.clear();
        paintQueue();
        refreshRevertTurnBtn();
        ws.send(JSON.stringify({ type: "changes" }));
      }
    } else if (msg.type === "overrule_decision_result") {
      setStatusMsg(msg.message || (msg.ok ? "Decision overruled." : "Overrule failed."), !msg.ok);
      if (msg.ok && msg.rerunPrompt && promptEl) {
        promptEl.value = msg.rerunPrompt;
        document.getElementById("send")?.click();
      }
    } else if (msg.type === "supervisor_receipt") {
      proofReceiptStore.ingest(msg);
      paintQueue();
      if (msg.receipt && lastChatMsg && Array.isArray(lastChatMsg.items) && lastChatMsg.items.length > 0) {
        itemsEl.dataset.sig = "";
        drawChat(lastChatMsg.items, itemsEl, emptyEl, chatRenderOptions(lastChatMsg));
      }
    } else if (msg.type === "lsp_query_result") {
      deliverCodeIntelResult(msg);
    } else if (msg.type === "tool_query_result") {
      deliverToolResult(msg);
    } else if (msg.type === "workflow_list_result") {
      // The canvas opens when the owner asks for it, and again after a save so the new flow shows (A-042).
      if (wantWorkflowSheet) {
        wantWorkflowSheet = false;
        showWorkflowCanvasSheet(Array.isArray(msg.workflows) ? msg.workflows : [], {
          onSave: (graph) => {
            wantWorkflowSheet = true;
            ws?.send(JSON.stringify({ type: "workflow_save", graph }));
          },
          onRun: (id) => {
            const run = workflowRunMessage(id);
            if (!run) return;
            setStatusMsg("Running workflow…");
            ws?.send(JSON.stringify(run));
          },
        });
      }
    } else if (msg.type === "workflow_run_result") {
      const html = workflowResultSheetHtml(msg);
      if (html) openSheet(html);
    } else if (msg.type === "pr_review_comments_result") {
      openSheet(prReviewSheetHtml(msg));
    } else if (msg.type === "bot_memory") {
      showBotMemorySheet(msg);
    } else if (msg.type === "bot_secrets") {
      showBotSecretsSheet(msg);
    } else if (msg.type === "user_profile") {
      lastUserProfile = msg.profile || null;
      if (wantUserProfileSheet) {
        wantUserProfileSheet = false;
        renderUserProfileSheet(lastUserProfile);
      } else {
        redrawMenu("user-profile");
      }
    } else if (msg.type === "ui_settings") {
      applySyncedUiSettings(msg.settings);
    } else if (msg.type === "connection_doctor_result") {
      const body = openSheet(
        `<h3>🩺 Connection Doctor</h3>` +
          `<pre class="artifactCode" style="max-height:50vh">${JSON.stringify(msg, null, 2)}</pre>` +
          `<button type="button" class="opt" id="cdClose">Close</button>`,
      );
      body?.querySelector("#cdClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "mesh_status_result") {
      const body = openSheet(
        `<h3>🕸 Mesh / Tailscale Status</h3>` +
          `<pre class="artifactCode" style="max-height:50vh">${JSON.stringify(msg, null, 2)}</pre>` +
          `<button type="button" class="opt" id="msClose">Close</button>`,
      );
      body?.querySelector("#msClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "wake_on_lan_result") {
      setStatusMsg(msg.ok ? "Wake-on-LAN packet sent ✓" : msg.error || "Wake-on-LAN failed", !msg.ok);
    } else if (msg.type === "studio_pro_result") {
      if (msg.action === "enhance" && msg.prompt) {
        const p = document.getElementById("imgPrompt");
        if (p) p.value = msg.prompt;
        setStatusMsg(msg.recommendedModel ? `Enhanced prompt ✓ (recommended: ${msg.recommendedModel})` : "Enhanced prompt ✓");
      } else if (msg.action === "civitai_search") {
        const items = Array.isArray(msg.items) ? msg.items : [];
        const rows = items
          .map(
            (m) =>
              `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0"><b>${esc(m.name || m.id)}</b> <small>${esc(m.type || "")}</small>` +
              `<button type="button" class="smBtn" data-civ-lora="&lt;lora:${esc(m.name || m.id)}:0.8&gt;" style="margin-left:8px">+ Use LoRA</button></div>`,
          )
          .join("");
        const body = openSheet(
          `<h3>🔎 Civitai Results</h3>` +
            `<div>${rows || `<p class="hint">No matching models returned.</p>`}</div>` +
            `<button type="button" class="opt" id="civResClose">Close</button>`,
        );
        body?.querySelector("#civResClose")?.addEventListener("click", () => closeSheet());
        body?.querySelectorAll("[data-civ-lora]").forEach((b) =>
          b.addEventListener("click", () => {
            const inp = document.getElementById("stLora");
            if (inp) inp.value = b.getAttribute("data-civ-lora") || "";
            closeSheet();
          }),
        );
      } else if (msg.action === "upscale_creative") {
        setStatusMsg("Creative upscale spec ready ✓");
      }
    } else if (msg.type === "workflow_import_comfy_result") {
      const body = openSheet(
        `<h3>📥 ComfyUI Workflow Import</h3>` +
          `<pre class="artifactCode">${JSON.stringify(msg, null, 2)}</pre>` +
          `<button type="button" class="opt" id="comfyResClose">Close</button>`,
      );
      body?.querySelector("#comfyResClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "team_board_result") {
      const tasks = Array.isArray(msg.tasks) ? msg.tasks : [];
      const rows = tasks
        .map(
          (t) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:8px">` +
            `<div><strong>${esc(t.title)}</strong><div class="hint">${esc(t.status)}${t.owner ? ` · ${esc(t.owner)}` : ""}</div></div>` +
            `<div style="display:flex;gap:4px">` +
            (t.status === "open" ? `<button type="button" class="smBtn" data-tb-claim="${esc(t.id)}">Claim</button>` : "") +
            (t.status !== "done" ? `<button type="button" class="smBtn" data-tb-done="${esc(t.id)}">Done</button>` : "✅") +
            `</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>📋 Team Task Board</h3>` +
          `<div style="display:flex;gap:6px;margin:8px 0"><input id="tbNewIn" class="uxInput" placeholder="Add shared task…">` +
          `<button type="button" class="opt" id="tbAddBtn">Add</button></div>` +
          `<div>${rows || `<p class="hint">No shared tasks yet.</p>`}</div>` +
          `<button type="button" class="opt" id="tbCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#tbCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#tbAddBtn")?.addEventListener("click", () => {
        const title = body.querySelector("#tbNewIn")?.value?.trim();
        if (title) ws?.send(JSON.stringify({ type: "team_board_add", title }));
      });
      body?.querySelectorAll("[data-tb-claim]").forEach((b) =>
        b.addEventListener("click", () => ws?.send(JSON.stringify({ type: "team_board_claim", id: b.dataset.tbClaim, owner: "owner" }))),
      );
      body?.querySelectorAll("[data-tb-done]").forEach((b) =>
        b.addEventListener("click", () => ws?.send(JSON.stringify({ type: "team_board_done", id: b.dataset.tbDone }))),
      );
    } else if (msg.type === "plugin_list_result") {
      const plugins = Array.isArray(msg.plugins) ? msg.plugins : [];
      const rows = plugins
        .map(
          (p) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0;display:flex;justify-content:space-between;align-items:center">` +
            `<div><strong>${esc(p.name)}</strong> <span class="hint">v${esc(p.version)}</span></div>` +
            `<button type="button" class="smBtn" data-pl-toggle="${esc(p.name)}" data-pl-next="${p.enabled ? "0" : "1"}">${p.enabled ? "Enabled ✓" : "Disabled"}</button>` +
            `</div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🔌 Plugins</h3>` +
          `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">` +
          `<button type="button" class="opt" id="plInstallBtn">+ Install JSON</button>` +
          `<button type="button" class="opt" id="plSearchBtn">🔎 Installed Bundles</button>` +
          `<button type="button" class="opt" id="plRegBtn">🌐 Registry URL</button></div>` +
          `<div>${rows || `<p class="hint">No plugins installed in ~/.iris/plugins yet.</p>`}</div>` +
          `<button type="button" class="opt" id="plCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#plCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#plInstallBtn")?.addEventListener("click", () => {
        const rawJson = window.prompt?.("Paste .iris-plugin.json or .cursor-plugin/plugin.json:");
        if (rawJson?.trim()) ws?.send(JSON.stringify({ type: "plugin_install_json", rawJson }));
      });
      body?.querySelector("#plSearchBtn")?.addEventListener("click", () => {
        ws?.send(JSON.stringify({ type: "plugin_search", query: "" }));
      });
      body?.querySelector("#plRegBtn")?.addEventListener("click", () => {
        const url = window.prompt?.("Enter public HTTPS plugin registry JSON URL:");
        if (url?.trim()) ws?.send(JSON.stringify({ type: "plugin_registry_fetch", url: url.trim() }));
      });
      body?.querySelectorAll("[data-pl-toggle]").forEach((b) =>
        b.addEventListener("click", () =>
          ws?.send(JSON.stringify({ type: "plugin_toggle", name: b.dataset.plToggle, enabled: b.dataset.plNext === "1" })),
        ),
      );
    } else if (msg.type === "plugin_install_result") {
      setStatusMsg(msg.ok ? `Installed plugin ${msg.manifest?.name || ""} ✓` : msg.error || "Plugin install failed.", !msg.ok);
      if (msg.ok) ws?.send(JSON.stringify({ type: "plugin_list" }));
    } else if (msg.type === "plugin_search_result") {
      const plugins = Array.isArray(msg.plugins) ? msg.plugins : [];
      const rows = plugins
        .map((p) => {
          const perm = p.permissions || {};
          return (
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<div style="display:flex;justify-content:space-between;align-items:center;gap:6px">` +
            `<span><b>${esc(p.name)}</b> <small>[${esc(p.format)}] v${esc(p.version)} ${p.securityOk ? "🛡 OK" : "⚠ blocked"} · risk:${esc(perm.riskLevel || "low")}</small></span>` +
            `<button type="button" class="smBtn" data-ps-rm="${esc(p.name)}">Uninstall</button></div>` +
            `<div class="hint">${esc(p.description || "")} · skills:${perm.skills ?? 0} hooks:${perm.hooks ?? 0} mcp:${perm.mcpServers ?? 0} · sha256:${esc(String(p.sha256 || "").slice(0, 12))}</div></div>`
          );
        })
        .join("");
      const body = openSheet(
        `<h3>🧩 Installed Plugin Bundles (${plugins.length})</h3>` +
          (rows || `<p class="hint">No bundles installed yet.</p>`) +
          `<button type="button" class="opt" id="psCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#psCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelectorAll("[data-ps-rm]").forEach((b) =>
        b.addEventListener("click", () =>
          ws?.send(JSON.stringify({ type: "plugin_uninstall", name: b.dataset.psRm })),
        ),
      );
    } else if (msg.type === "plugin_registry_result") {
      const entries = Array.isArray(msg.entries) ? msg.entries : [];
      const updates = Array.isArray(msg.updates) ? msg.updates : [];
      const rows = entries
        .map(
          (e) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<b>${esc(e.name)}</b> <small>v${esc(e.version)}</small>` +
            `<div class="hint">${esc(e.description || "")}${e.sha256 ? ` · sha256:${esc(e.sha256.slice(0, 12))}` : ""}</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🌐 Plugin Registry (${entries.length})</h3>` +
          (msg.error ? `<p class="hint" style="color:#f87171">${esc(msg.error)}</p>` : "") +
          (updates.length ? `<p class="hint">Updates available: ${esc(updates.map((u) => `${u.name} ${u.installed}→${u.latest}`).join(", "))}</p>` : "") +
          (rows || `<p class="hint">No entries found.</p>`) +
          `<button type="button" class="opt" id="prCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#prCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "push_subs_result") {
      const subs = Array.isArray(msg.subs) ? msg.subs : [];
      const rows = subs
        .map(
          (s) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0;display:flex;justify-content:space-between;align-items:center;gap:6px">` +
            `<span><b>${esc(s.label)}</b> <small>[${esc(s.provider)}]</small><div class="hint">${esc(s.endpoint)}</div></span>` +
            `<button type="button" class="smBtn" data-push-rm="${esc(s.id)}">Remove</button></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🔔 Self-Hosted Push Alerts</h3>` +
          (msg.error ? `<p class="hint" style="color:#f87171">${esc(msg.error)}</p>` : "") +
          `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
          `<input id="puLblIn" class="uxInput" placeholder="Label (e.g. Pixel ntfy)" style="display:block;width:100%;box-sizing:border-box;margin:4px 0">` +
          `<select id="puProvIn" class="uxInput" style="display:block;width:100%;box-sizing:border-box;margin:4px 0"><option value="ntfy">ntfy</option><option value="unifiedpush">UnifiedPush</option><option value="webpush">WebPush Relay</option></select>` +
          `<input id="puUrlIn" class="uxInput" placeholder="https://ntfy.sh/your-topic" style="display:block;width:100%;box-sizing:border-box;margin:4px 0">` +
          `<input id="puTokIn" type="password" class="uxInput" placeholder="Optional Bearer token" style="display:block;width:100%;box-sizing:border-box;margin:4px 0">` +
          `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">` +
          `<button type="button" class="opt" id="puSaveBtn">+ Save Endpoint</button>` +
          `<button type="button" class="opt" id="puTestBtn">Send Test Alert</button></div></div>` +
          `<div>${rows || `<p class="hint">No push endpoints configured yet.</p>`}</div>` +
          `<button type="button" class="opt" id="puCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#puCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#puSaveBtn")?.addEventListener("click", () => {
        const endpoint = body.querySelector("#puUrlIn")?.value?.trim();
        if (!endpoint) return;
        ws?.send(
          JSON.stringify({
            type: "push_sub_save",
            label: body.querySelector("#puLblIn")?.value?.trim() || "Push Endpoint",
            provider: body.querySelector("#puProvIn")?.value || "ntfy",
            endpoint,
            authToken: body.querySelector("#puTokIn")?.value || "",
          }),
        );
      });
      body?.querySelector("#puTestBtn")?.addEventListener("click", () => {
        ws?.send(JSON.stringify({ type: "push_sub_test" }));
      });
      body?.querySelectorAll("[data-push-rm]").forEach((b) =>
        b.addEventListener("click", () =>
          ws?.send(JSON.stringify({ type: "push_sub_delete", id: b.dataset.pushRm })),
        ),
      );
    } else if (msg.type === "push_test_result") {
      setStatusMsg(`Push test: ${msg.sent || 0} sent, ${msg.failed || 0} failed`, (msg.failed || 0) > 0);
    } else if (msg.type === "schedule_calendar_result") {
      const body = openSheet(renderScheduleCalendarHtml(msg.report, msg.held, msg.dlqCount));
      body?.querySelector("#calCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#calSnoozeAllBtn")?.addEventListener("click", () => {
        ws?.send(JSON.stringify({ type: "schedule_snooze", minutes: 60 }));
      });
      body?.querySelector("#calDlqBtn")?.addEventListener("click", () => {
        ws?.send(JSON.stringify({ type: "routine_dlq_list" }));
      });
      body?.querySelector("#calDigestBtn")?.addEventListener("click", () => {
        ws?.send(JSON.stringify({ type: "rollup_digest_get", kind: "evening" }));
      });
      body?.querySelectorAll("[data-cal-resume]").forEach((b) =>
        b.addEventListener("click", () =>
          ws?.send(JSON.stringify({ type: "schedule_resume_held", id: b.dataset.calResume })),
        ),
      );
    } else if (msg.type === "commitments_result") {
      const body = openSheet(renderCommitmentsHtml(msg.items));
      body?.querySelector("#cmCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#cmAddBtn")?.addEventListener("click", () => {
        const text = body.querySelector("#cmIn")?.value?.trim();
        if (text) ws?.send(JSON.stringify({ type: "commitment_extract", text }));
      });
      body?.querySelectorAll("[data-cm-done]").forEach((b) =>
        b.addEventListener("click", () =>
          ws?.send(JSON.stringify({ type: "commitment_done", id: b.dataset.cmDone })),
        ),
      );
    } else if (msg.type === "routine_dlq_result") {
      const body = openSheet(renderDlqAndHeldHtml(msg.items, msg.held));
      body?.querySelector("#dhCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelectorAll("[data-dh-resume]").forEach((b) =>
        b.addEventListener("click", () =>
          ws?.send(JSON.stringify({ type: "schedule_resume_held", id: b.dataset.dhResume })),
        ),
      );
      body?.querySelectorAll("[data-dlq-pop]").forEach((b) =>
        b.addEventListener("click", () =>
          ws?.send(JSON.stringify({ type: "routine_dlq_pop", id: b.dataset.dlqPop })),
        ),
      );
    } else if (msg.type === "rollup_digest_result") {
      const body = openSheet(
        `<h3>📰 Rollup Digest</h3><pre style="white-space:pre-wrap;font-size:12px;max-height:55vh;overflow:auto">${esc(msg.digest?.markdown || "")}</pre>` +
          `<button type="button" class="opt" id="rdCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#rdCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "schedule_snoozed") {
      setStatusMsg(`Snoozed ${msg.count || 0} schedule(s) for 1h ✓`);
    } else if (msg.type === "schedule_muted") {
      setStatusMsg(`${msg.muted ? "Muted" : "Unmuted"} ${msg.count || 0} schedule(s) ✓`);
    } else if (msg.type === "ci_finished") {
      // The host sends this only while no snooze or mute holds it back (PK-1). Native Android shows its own line.
      const copy = ciAlertCopy(msg);
      setStatusMsg(copy.title);
      notifyShade(copy.title, copy.body);
    } else if (msg.type === "schedule_dry_run_result" || msg.type === "schedule_resume_result") {
      setStatusMsg(msg.text || "Done", !msg.ok);
    } else if (msg.type === "first_run_probe_result") {
      const checks = Array.isArray(msg.checks) ? msg.checks : [];
      const rows = checks
        .map(
          (c) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<b>${c.ok ? "✅" : "⚠️"} ${esc(c.label)}</b> <small class="hint">${esc(c.detail)}</small>` +
            (!c.ok && c.fix ? `<div class="hint" style="margin-top:3px">${esc(c.fix)}</div>` : "") +
            `</div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🩺 First-Run Doctor</h3>` +
          `<div style="max-height:55vh;overflow:auto">${rows}</div>` +
          `<button type="button" class="opt" id="frdCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#frdCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "devices") {
      cachedDevices = Array.isArray(msg.devices) ? msg.devices : [];
      if (devicesBody?.isConnected) {
        renderDevices(devicesBody, msg, devicesSend, Date.now(), devicesOpts());
      } else if (
        (isPcConsole || deviceRole === "admin") &&
        Array.isArray(msg.pending) &&
        msg.pending.length > 0
      ) {
        showPairApprovalPopup(msg.pending[0], devicesSend, { onOpenDevices: openDevicesSheet });
      }
    } else if (msg.type === "pair_approval_requested") {
      if (isPcConsole || deviceRole === "admin") {
        notifyShade(
          "Iris · Device Pairing Request",
          `${msg.label || "A device"} is waiting for approval.`,
        );
        showPairApprovalPopup(msg, devicesSend, { onOpenDevices: openDevicesSheet });
        if (devicesBody?.isConnected) devicesSend({ type: "devices_list" });
      }
    } else if (msg.type === "pair_approval_resolved") {
      dismissPairApprovalPopup(msg.id);
      if (devicesBody?.isConnected) devicesSend({ type: "devices_list" });
    } else if (msg.type === "pair_invite_created") {
      setActiveInvite(msg.invite, preferredInviteHost());
      if (devicesBody?.isConnected) {
        renderDevices(
          devicesBody,
          { devices: cachedDevices, code: null, pending: [], invites: msg.invites || [] },
          devicesSend,
          Date.now(),
          { ...devicesOpts(), forceInviteRender: true },
        );
        devicesSend({ type: "devices_list" });
      }
    } else if (msg.type === "pair_invite_revoked") {
      setActiveInvite(null);
      if (devicesBody?.isConnected) devicesSend({ type: "devices_list" });
    } else if (msg.type === "device_disconnected") {
      setStatusMsg(msg.closed ? "Device disconnected ✓" : "Device was not connected.");
      if (devicesBody?.isConnected) devicesSend({ type: "devices_list" });
    } else if (msg.type === "kitchen_state") {
      botsTab.setKitchenState?.(msg);
    } else if (msg.type === "kitchen_price_ingest_result") {
      botsTab.setKitchenNotice?.(`Parsed ${msg.addedCount || 0} price item(s) ✓`);
    } else if (msg.type === "kitchen_barcode_result") {
      botsTab.setKitchenNotice?.(msg.ok ? `Found: ${msg.name}${msg.brand ? ` (${msg.brand})` : ""}` : msg.error || "Not found.");
      const pn = document.querySelector("#kpPantryName");
      if (msg.ok && pn) pn.value = [msg.brand, msg.name].filter(Boolean).join(" ").slice(0, 80);
    } else if (msg.type === "kitchen_recipe_import_result") {
      botsTab.setKitchenNotice?.(msg.ok ? "Recipe imported to Cookbook ✓" : msg.error || "Import failed.");
    } else if (msg.type === "kitchen_ha_sync_result") {
      botsTab.setKitchenNotice?.(msg.ok ? `Sent ${msg.pushed}/${msg.total} items to Home Assistant ✓` : msg.error || "HA sync failed.");
    } else if (msg.type === "kitchen_timer_alert") {
      const label = `${msg.title || "Kitchen Timer"}: ${msg.stepText || "Time's up!"}`;
      setStatusMsg(`⏰ ${label}`);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification("⏰ Kitchen Timer", { body: label });
        } catch {
          /* ignore */
        }
      }
    } else if (msg.type === "device_removed" || msg.type === "pair_decided" || msg.type === "pair_code") {
      // A change on the host: ask again so the open sheet shows it.
      if (devicesBody?.isConnected) devicesSend({ type: "devices_list" });
    } else if (msg.type === "device_scopes_result") {
      const scopes = Array.isArray(msg.scopes) ? msg.scopes : [];
      const roles = ["bot_guest", "viewer", "approver", "executor", "admin"];
      const defaultBotId = cachedBots.find((b) => /chef/i.test(String(b?.name || "")))?.id || cachedBots[0]?.id || "";
      const botNameOf = (id) => cachedBots.find((b) => b.id === id)?.name || id;
      const botOptions = (selId = defaultBotId) =>
        cachedBots.length
          ? cachedBots
              .map((b) => `<option value="${esc(b.id)}"${b.id === selId ? " selected" : ""}>${esc(b.name)}</option>`)
              .join("")
          : `<option value="">No bots yet</option>`;
      const sendScope = (deviceId, role, label, botId) => {
        const payload = { type: "device_scope_set", deviceId, role, label };
        if (role === "bot_guest" && botId) payload.allowedBotIds = [botId];
        ws?.send(JSON.stringify(payload));
      };
      const rows = scopes
        .map((d) => {
          const isGuest = d.role === "bot_guest";
          const curBot = Array.isArray(d.allowedBotIds) ? d.allowedBotIds[0] || defaultBotId : defaultBotId;
          const badge = isGuest && d.allowedBotIds?.length ? `bot_guest · ${d.allowedBotIds.map(botNameOf).join(", ")}` : d.role;
          return (
            `<div class="dsRow">` +
            `<div class="dsMeta"><b>${esc(d.label || d.deviceId)}</b> <small class="hint">[${esc(badge)}]</small></div>` +
            `<div class="dsControls">` +
            `<select class="uxInput dsSel" data-ds-role="${esc(d.deviceId)}" data-ds-lbl="${esc(d.label || d.deviceId)}">` +
            roles.map((r) => `<option value="${r}"${d.role === r ? " selected" : ""}>${r}</option>`).join("") +
            `</select>` +
            `<select class="uxInput dsSel" data-ds-bot="${esc(d.deviceId)}"${isGuest ? "" : " hidden"}>${botOptions(curBot)}</select>` +
            `<button type="button" class="uxInlineBtn dsRevoke" data-ds-revoke="${esc(d.deviceId)}">Revoke</button>` +
            `</div></div>`
          );
        })
        .join("");
      const pairedOpts = cachedDevices
        .map((d) => `<option value="${esc(d.id)}">${esc(d.label || d.id)}</option>`)
        .join("");
      const pairedChips = cachedDevices.length
        ? `<div class="dsQuick">${cachedDevices
            .map(
              (d) =>
                `<button type="button" class="uxInlineBtn" data-ds-pick="${esc(d.id)}" data-ds-pick-lbl="${esc(d.label || d.id)}">${esc(d.label || d.id)}</button>`,
            )
            .join("")}</div>`
        : "";
      const body = openSheet(
        `<h3>🔐 Device Scopes</h3>` +
          `<p class="hint">Use <b>bot_guest</b> to share a single bot (like Chef Bot) with no access to code, settings, or other bots. Pick a paired device below or check <b>Devices</b> for its ID. Tap <b>Revoke</b> to cut access instantly.</p>` +
          (pairedChips ? `<div class="hint">Paired devices (tap to select):</div>${pairedChips}` : "") +
          `<div class="dsAdd">` +
          `<input id="dsIdIn" list="dsDevOpts" class="uxInput" placeholder="Device ID (or pick above)">` +
          `<datalist id="dsDevOpts">${pairedOpts}</datalist>` +
          `<select id="dsRoleIn" class="uxInput">${roles.map((r) => `<option value="${r}"${r === "bot_guest" ? " selected" : ""}>${r}</option>`).join("")}</select>` +
          `<select id="dsBotIn" class="uxInput">${botOptions(defaultBotId)}</select>` +
          `<button type="button" class="uxPrimaryBtn" id="dsAddBtn">Set</button></div>` +
          `<div>${rows || `<p class="hint">No explicit device scopes configured (existing devices default to admin).</p>`}</div>` +
          `<button type="button" class="opt" id="dsCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelectorAll("[data-ds-pick]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const idIn = body.querySelector("#dsIdIn");
          if (idIn) idIn.value = btn.dataset.dsPick || "";
        }),
      );
      const roleIn = body?.querySelector("#dsRoleIn");
      const botIn = body?.querySelector("#dsBotIn");
      roleIn?.addEventListener("change", () => {
        if (botIn) botIn.hidden = roleIn.value !== "bot_guest";
      });
      body?.querySelector("#dsCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#dsAddBtn")?.addEventListener("click", () => {
        const deviceId = body.querySelector("#dsIdIn")?.value?.trim();
        const role = roleIn?.value || "bot_guest";
        const botId = botIn?.value || defaultBotId;
        if (deviceId) sendScope(deviceId, role, deviceId, botId);
      });
      body?.querySelectorAll("[data-ds-role]").forEach((sel) =>
        sel.addEventListener("change", () => {
          const id = sel.dataset.dsRole;
          const bSel = body.querySelector(`[data-ds-bot="${id}"]`);
          if (bSel) bSel.hidden = sel.value !== "bot_guest";
          sendScope(id, sel.value, sel.dataset.dsLbl, bSel?.value || defaultBotId);
        }),
      );
      body?.querySelectorAll("[data-ds-bot]").forEach((bSel) =>
        bSel.addEventListener("change", () => {
          const id = bSel.dataset.dsBot;
          const rSel = body.querySelector(`[data-ds-role="${id}"]`);
          if (rSel?.value === "bot_guest") sendScope(id, "bot_guest", rSel.dataset.dsLbl, bSel.value);
        }),
      );
      body?.querySelectorAll("[data-ds-revoke]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const id = btn.dataset.dsRevoke;
          if (!id) return;
          ws?.send(JSON.stringify({ type: "device_remove", id }));
          btn.closest(".dsRow")?.remove();
          setStatusMsg("Device access revoked ✓");
        }),
      );
    } else if (msg.type === "backup_exported") {
      const a = msg.archive;
      const json = JSON.stringify(a || {});
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = exportFileName("iris-backup.json");
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5_000);
      setStatusMsg(`Backup exported (${a?.fileCount || 0} files) ✓`);
    } else if (msg.type === "backup_restored") {
      setStatusMsg(msg.ok ? `Backup restored (${msg.restored || 0} files) ✓` : msg.error || "Restore failed.", !msg.ok);
    } else if (msg.type === "sync_state_result" || msg.type === "sync_state_updated") {
      if (msg.state?.themePreset) applyThemePreset(msg.state.themePreset);
    } else if (msg.type === "custom_modes_result") {
      const modes = Array.isArray(msg.modes) ? msg.modes : [];
      const rows = modes
        .map(
          (m) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0;display:flex;justify-content:space-between;align-items:center">` +
            `<div><strong>${esc(m.name)}</strong><div class="hint">${esc((m.allowedTools || []).join(", ") || "All tools")}</div></div>` +
            `<button type="button" class="smBtn" data-cm-del="${esc(m.id)}">🗑</button></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🧩 Custom Modes</h3>` +
          `<input id="cmName" class="uxInput" placeholder="Mode name (e.g. Strict Auditor)" style="margin:6px 0">` +
          `<input id="cmTools" class="uxInput" placeholder="Allowed tools (comma-sep, e.g. read_file,grep_search)" style="margin:6px 0">` +
          `<textarea id="cmPrompt" class="uxInput" rows="2" placeholder="System prompt…"></textarea>` +
          `<div style="display:flex;gap:8px;margin:8px 0"><button type="button" class="opt" id="cmSave">+ Save mode</button>` +
          `<button type="button" class="opt" id="cmClose">Close</button></div>` +
          `<div>${rows || `<p class="hint">No custom modes yet.</p>`}</div>`,
      );
      body?.querySelector("#cmClose")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#cmSave")?.addEventListener("click", () => {
        const name = body.querySelector("#cmName")?.value?.trim();
        if (!name) return;
        const allowedTools = (body.querySelector("#cmTools")?.value || "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
        const systemPrompt = body.querySelector("#cmPrompt")?.value || "";
        ws?.send(JSON.stringify({ type: "custom_modes_save", name, systemPrompt, allowedTools }));
      });
      body?.querySelectorAll("[data-cm-del]").forEach((b) =>
        b.addEventListener("click", () => ws?.send(JSON.stringify({ type: "custom_modes_delete", id: b.dataset.cmDel }))),
      );
    } else if (msg.type === "step_checkpoints_result") {
      const steps = Array.isArray(msg.steps) ? msg.steps : [];
      const turnCps = Array.isArray(msg.turnCheckpoints) ? msg.turnCheckpoints : [];
      const turnSnaps = Array.isArray(msg.turnSnapshots) ? msg.turnSnapshots : [];
      const turnRows = [...turnSnaps.map((s) => ({ id: s.id, label: s.label || s.id, kind: "snapshot" })), ...turnCps.map((c) => ({ id: c.id, label: c.message || c.id, kind: "git" }))]
        .map(
          (t) =>
            `<div class="uxSplitRow" style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<div><strong>${esc(t.label)}</strong><div class="hint">${esc(t.id)} · ${esc(t.kind)}</div></div>` +
            `<button type="button" class="opt" data-cp-rewind="${esc(t.id)}">↺ Revert</button></div>`,
        )
        .join("");
      const rows = steps
        .map(
          (s) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<strong>${esc(s.tool)}</strong> <span class="hint">${esc(s.target)}</span></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>⏱ Turn & Step Checkpoints</h3>` +
          `<h4>Turn Checkpoints</h4>` +
          `<div>${turnRows || `<p class="hint">No turn checkpoints recorded yet.</p>`}</div>` +
          `<h4>Step Checkpoints</h4>` +
          `<div>${rows || `<p class="hint">No tool-step checkpoints recorded yet.</p>`}</div>` +
          `<button type="button" class="opt" id="scClose" style="margin-top:8px">Close</button>`,
      );
      body?.querySelectorAll("[data-cp-rewind]").forEach((btn) =>
        btn.addEventListener("click", () => {
          const id = btn.getAttribute("data-cp-rewind");
          if (!id) return;
          ws?.send(JSON.stringify({ type: "rewind", id }));
          closeSheet();
          setStatusMsg(`Rewinding to ${id}…`);
        }),
      );
      body?.querySelector("#scClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "session_scan_external_result") {
      const box = document.getElementById("importSessionList");
      const list = Array.isArray(msg.sessions) ? msg.sessions : [];
      if (box) {
        box.innerHTML = list.length
          ? list
              .map(
                (s) =>
                  `<div class="uxSplitRow" style="margin:4px 0">` +
                  `<span><b>${esc(s.title)}</b> <small>(${esc(s.source)})</small></span>` +
                  `<button type="button" class="opt" data-import-file="${esc(s.path)}" data-import-title="${esc(s.title)}">Import</button>` +
                  `</div>`,
              )
              .join("")
          : `<p class="hint">No ~/.claude/projects/*.jsonl sessions found.</p>`;
        box.querySelectorAll("[data-import-file]").forEach((b) =>
          b.addEventListener("click", () => {
            ws?.send(
              JSON.stringify({
                type: "session_import",
                filePath: b.getAttribute("data-import-file"),
                title: b.getAttribute("data-import-title"),
              }),
            );
          }),
        );
      }
    } else if (msg.type === "session_import_result") {
      if (msg.ok) {
        const count = (msg.imported || []).reduce((n, s) => n + (s.messageCount || 0), 0);
        setStatusMsg(`Imported ${(msg.imported || []).length} session(s) (${count} messages) ✓`);
      } else {
        setStatusMsg(msg.error || "Import failed", true);
      }
    } else if (msg.type === "audio_generated" || msg.type === "voice_list_result") {
      audioTab?.onMessage(msg);
    } else if (msg.type === "bot_groups" || msg.type === "bot_group_thread") {
      const groups = msg.type === "bot_groups" ? msg.groups || [] : window.__irisGroups || [];
      window.__irisGroups = groups;
      const activeId = msg.groupId || groups[0]?.id || "";
      const messages = msg.type === "bot_group_thread" ? msg.messages || [] : [];
      const body = openSheet(
        renderGroupsSheetHtml({ groups, bots: cachedBots, activeGroupId: activeId, messages }),
      );
      body?.querySelector("#grpCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#grpPick")?.addEventListener("change", (ev) => {
        ws?.send(JSON.stringify({ type: "bot_group_messages", groupId: ev.target.value }));
      });
      body?.querySelector("#grpSendBtn")?.addEventListener("click", () => {
        const gid = body.querySelector("#grpPick")?.value || activeId;
        const text = body.querySelector("#grpMsgIn")?.value?.trim();
        if (gid && text) ws?.send(JSON.stringify({ type: "bot_group_send", groupId: gid, text }));
      });
      body?.querySelector("#grpCreateBtn")?.addEventListener("click", () => {
        const name = body.querySelector("#grpNewName")?.value?.trim();
        const botIds = [...body.querySelectorAll("[data-grp-bot]:checked")].map((x) => x.dataset.grpBot);
        if (name && botIds.length) ws?.send(JSON.stringify({ type: "bot_group_save", name, botIds }));
      });
    } else if (msg.type === "bot_pages" || msg.type === "bot_page") {
      const pages = msg.pages || window.__irisPages || [];
      window.__irisPages = pages;
      const body = openSheet(renderPagesSheetHtml({ pages, activePage: msg.page || null }));
      body?.querySelector("#pageCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelectorAll("[data-page-open]").forEach((b) =>
        b.addEventListener("click", () => {
          ws?.send(JSON.stringify({ type: "bot_page_read", slug: b.dataset.pageOpen }));
        }),
      );
      body?.querySelector("#pageSaveBtn")?.addEventListener("click", () => {
        const slug = body.querySelector("#pageSlugIn")?.value?.trim();
        const content = body.querySelector("#pageBodyIn")?.value || "";
        if (slug) {
          ws?.send(JSON.stringify({ type: "bot_page_write", slug, content }));
          setStatusMsg(`Saved page ${slug} ✓`);
        }
      });
    } else if (msg.type === "meeting_summary_result") {
      const body = openSheet(
        renderMeetingSheetHtml({ title: msg.title, markdown: msg.markdown }),
      );
      body?.querySelector("#mtgCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#mtgSumBtn")?.addEventListener("click", () => {
        ws?.send(
          JSON.stringify({
            type: "meeting_summarize",
            title: body.querySelector("#mtgTitleIn")?.value?.trim() || "Meeting Notes",
            transcript: body.querySelector("#mtgTransIn")?.value || "",
          }),
        );
      });
    } else if (msg.type === "identity_doc_result") {
      const docName = String(msg.name || "SOUL.md");
      const body = openSheet(
        `<h3>📄 ${esc(docName)}</h3>` +
          `<textarea id="idDocText" class="uxInput" rows="12" style="font-family:monospace;font-size:12px">${esc(msg.content || "")}</textarea>` +
          `<div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="opt" id="idDocSave">Save</button>` +
          `<button type="button" class="opt" id="idDocClose">Close</button></div>`,
      );
      body?.querySelector("#idDocClose")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#idDocSave")?.addEventListener("click", () => {
        ws?.send(JSON.stringify({ type: "identity_doc_save", name: docName, content: body.querySelector("#idDocText")?.value || "" }));
        setStatusMsg(`Saved ${docName} ✓`);
        closeSheet();
      });
    } else if (msg.type === "bot_audio_overview_result") {
      const src = msg.base64 ? `data:${esc(msg.mimeType || "audio/wav")};base64,${msg.base64}` : "";
      const body = openSheet(
        `<h3>🎙 Audio Overview</h3>` +
          `<p class="hint">Engine: ${esc(msg.engine || "tts")}</p>` +
          (src
            ? `<audio controls src="${src}" style="width:100%;margin:8px 0"></audio>` +
              `<a class="opt" href="${src}" data-export-name="audio-overview.wav">⬇ Download WAV</a>`
            : "") +
          `<pre style="white-space:pre-wrap;font-size:12px;max-height:40vh;overflow:auto;margin-top:8px">${esc(msg.script || "")}</pre>` +
          `<button type="button" class="opt" id="aoClose" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#aoClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "bot_global_search_result") {
      const hits = Array.isArray(msg.hits) ? msg.hits : [];
      const rows = hits
        .map(
          (h) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0"><b>${esc(h.title)}</b> <small>[${esc(h.kind)}]</small><div class="hint">${esc(h.snippet || "")}</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🔎 Global Bot Search</h3>` +
          (rows || `<p class="hint">No matching entries found.</p>`) +
          `<button type="button" class="opt" id="gsClose">Close</button>`,
      );
      body?.querySelector("#gsClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "mcp_tools_result") {
      const body = openSheet(
        `<h3>🔌 MCP Tools (Lazy-Loaded)</h3>` +
          `<p class="hint">MCP server tools stay unloaded until inspected or called by an agent.</p>` +
          `<pre style="white-space:pre-wrap;font-size:12px;max-height:220px;overflow:auto;border:1px solid var(--border,#334);padding:8px;border-radius:8px">${esc(msg.text || "No MCP servers configured.")}</pre>` +
          `<h4>OAuth PKCE Exchange (HTTP MCP)</h4>` +
          `<div style="display:grid;gap:6px">` +
          `<select id="mcpOAuthConn"><option value="gmail">Gmail</option><option value="calendar">Calendar</option><option value="drive">Drive</option><option value="slack">Slack</option><option value="notion">Notion</option><option value="linear">Linear</option></select>` +
          `<input id="mcpOAuthClient" placeholder="Client ID" />` +
          `<input id="mcpOAuthCode" placeholder="Authorization code (after authorize)" />` +
          `<div style="display:flex;gap:6px"><button type="button" class="opt" id="mcpOAuthStart">1. Authorize</button><button type="button" class="opt" id="mcpOAuthEx">2. Exchange Token</button></div>` +
          `</div>` +
          `<div id="tcBox">${trackerCredentialsHtml(null)}</div>` +
          `<button type="button" class="opt" id="mcpClose" style="margin-top:8px">Close</button>`,
      );
      let lastVerifier = "";
      body?.querySelector("#mcpOAuthStart")?.addEventListener("click", () => {
        const id = body.querySelector("#mcpOAuthConn")?.value || "gmail";
        const clientId = body.querySelector("#mcpOAuthClient")?.value || "iris-client";
        ws?.send(JSON.stringify({ type: "connector_auth_url", id, clientId, redirectUri: "http://127.0.0.1:8787/oauth/cb" }));
      });
      body?.querySelector("#mcpOAuthEx")?.addEventListener("click", () => {
        const id = body.querySelector("#mcpOAuthConn")?.value || "gmail";
        const clientId = body.querySelector("#mcpOAuthClient")?.value || "iris-client";
        const code = body.querySelector("#mcpOAuthCode")?.value || "";
        if (!code.trim()) return setStatusMsg("Paste the authorization code first.", true);
        ws?.send(JSON.stringify({ type: "connector_auth_exchange", id, code, codeVerifier: lastVerifier || "pkce", clientId, redirectUri: "http://127.0.0.1:7842/oauth/cb" }));
      });
      body?.querySelector("#mcpClose")?.addEventListener("click", () => closeSheet());
      // FU-03: one delegated listener, so the form can be repainted after each reply without losing the buttons.
      body?.addEventListener("click", (ev) => {
        const saveBtn = ev.target?.closest?.("[data-tc-save]");
        const clearBtn = ev.target?.closest?.("[data-tc-clear]");
        const source = saveBtn?.dataset?.tcSave || clearBtn?.dataset?.tcClear;
        if (!source) return;
        const scope = body.querySelector(`[data-tc-source="${source}"]`);
        const msg = trackerCredentialsMessage(source, (name) => scope?.querySelector(`[data-tc-field="${name}"]`)?.value ?? "", {
          clear: Boolean(clearBtn),
        });
        if (msg) ws?.send(JSON.stringify(msg));
      });
      ws?.send(JSON.stringify({ type: "tracker_credentials_status" }));
    } else if (msg.type === "tracker_credentials_status_result" || msg.type === "tracker_credentials_save_result") {
      // FU-03: repaint the form from the host's status. A secret is never sent back, so none is shown.
      const box = document.getElementById("tcBox");
      if (box) box.innerHTML = trackerCredentialsHtml(msg.status ?? msg);
      if (msg.type === "tracker_credentials_save_result") setStatusMsg(trackerSaveResultText(msg), !msg.ok);
    } else if (msg.type === "spec_list_result") {
      setProjectCheckSection("pcSpecs", specListHtml(msg.slugs));
    } else if (msg.type === "spec_result") {
      if (msg.spec) {
        setProjectCheckSection("pcSpec", specDetailHtml(msg.spec, msg.next));
        ws?.send(JSON.stringify(specListMsg()));
      } else setStatusMsg(msg.error || "That spec could not be read.", true);
    } else if (msg.type === "bugbot_review_result") {
      setProjectCheckSection("pcReview", bugbotHtml(msg));
    } else if (msg.type === "bugbot_fix_result") {
      setStatusMsg(msg.text || (msg.ok ? "Fix started." : "The fix did not run."), !msg.ok);
    } else if (msg.type === "security_scan_result") {
      setProjectCheckSection("pcSecurity", securityHtml(msg));
    } else if (msg.type === "security_scan_post_result") {
      setStatusMsg(msg.ok ? "Posted to the pull request." : msg.error || "The comment was not posted.", !msg.ok);
    } else if (msg.type === "deploy_watch_result") {
      if (!msg.ok) setStatusMsg(msg.error || "Deploy watches did not load.", true);
      else if (Array.isArray(msg.watches)) setProjectCheckSection("pcDeploy", deployWatchHtml(msg.watches));
      else ws?.send(JSON.stringify(deployWatchListMsg()));
    } else if (msg.type === "meeting_consent_result") {
      setProjectCheckSection("pcConsentStatus", consentStatusHtml(msg));
    } else if (msg.type === "connector_auth_done") {
      setStatusMsg(msg.ok ? `OAuth connected: ${msg.connectorId} ✓` : msg.error || "OAuth failed", !msg.ok);
    } else if (msg.type === "inflight_runs_result") {
      const runs = Array.isArray(msg.runs) ? msg.runs : [];
      const rows = runs
        .map(
          (r) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<div><strong>${esc(String(r.prompt || "").slice(0, 120))}</strong></div>` +
            `<div class="hint">${(r.stepsCompleted || []).length} steps completed · ${esc(r.updatedAt || "")}</div>` +
            `<div style="display:flex;gap:6px;margin-top:6px">` +
            `<button type="button" class="opt" data-ir-resume="${esc(r.id)}">▶ Resume</button>` +
            `<button type="button" class="opt" data-ir-dismiss="${esc(r.id)}">Dismiss</button>` +
            `</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>⏯ Interrupted Runs</h3>` +
          `<div>${rows || `<p class="hint">No interrupted runs saved.</p>`}</div>` +
          `<button type="button" class="opt" id="irClose" style="margin-top:8px">Close</button>`,
      );
      body?.querySelectorAll("[data-ir-resume]").forEach((b) =>
        b.addEventListener("click", () => {
          const id = b.getAttribute("data-ir-resume");
          const run = runs.find((x) => x.id === id);
          if (!run) return;
          ws?.send(JSON.stringify({ type: "inflight_run_dismiss", id }));
          closeSheet();
          const done = (run.stepsCompleted || []).slice(-6).join("; ");
          sendPrompt(`Resume interrupted task:\n${run.prompt}${done ? `\n\nAlready completed steps: ${done}` : ""}`);
        }),
      );
      body?.querySelectorAll("[data-ir-dismiss]").forEach((b) =>
        b.addEventListener("click", () => {
          ws?.send(JSON.stringify({ type: "inflight_run_dismiss", id: b.getAttribute("data-ir-dismiss") }));
        }),
      );
      body?.querySelector("#irClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "shell_history_result") {
      const rows = (Array.isArray(msg.entries) ? msg.entries : [])
        .map(
          (e) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<code>${esc(e.command || "")}</code> <span class="hint">${e.ok ? "✓" : "✗"}</span></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🐚 Shell History</h3><div>${rows || `<p class="hint">No shell commands recorded yet.</p>`}</div>` +
          `<button type="button" class="opt" id="shHistClose" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#shHistClose")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "worktrees_result") {
      const rows = (Array.isArray(msg.worktrees) ? msg.worktrees : [])
        .map(
          (w) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<strong>${esc(w.branch || "detached")}</strong><div class="hint">${esc(w.path || "")}</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🌿 Git Worktrees</h3><div>${rows || `<p class="hint">No worktrees found.</p>`}</div>` +
          `<div style="display:flex;gap:8px;margin-top:8px">` +
          `<button type="button" class="opt" id="wtPruneBtn">Prune stale</button>` +
          `<button type="button" class="opt" id="wtCloseBtn">Close</button></div>`,
      );
      body?.querySelector("#wtPruneBtn")?.addEventListener("click", () => ws?.send(JSON.stringify({ type: "worktrees_prune" })));
      body?.querySelector("#wtCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "traces_result") {
      const rows = (Array.isArray(msg.traces) ? msg.traces : [])
        .map(
          (t) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<strong>${esc(t.name || "span")}</strong> <span class="hint">${Math.round(Number(t.durationMs || 0))}ms</span></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>📈 Execution Traces (OTel)</h3><div>${rows || `<p class="hint">No trace spans recorded yet.</p>`}</div>` +
          `<button type="button" class="opt" id="trCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#trCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "eval_regression_result") {
      const rows = (Array.isArray(msg.models) ? msg.models : [])
        .map(
          (m) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<strong>${esc(m.model)}</strong> · ${esc(m.passRate)}% pass (${esc(m.runs)} runs) · $${esc(m.avgCostUsd)} avg</div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🧪 Eval Regressions</h3><div>${rows || `<p class="hint">No eval history recorded yet.</p>`}</div>` +
          `<button type="button" class="opt" id="evCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#evCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "goal_run_result") {
      const rows = (Array.isArray(msg.runs) ? msg.runs : [])
        .map(
          (g) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<strong>${esc(g.objective)}</strong><div class="hint">${esc(g.status)} · pass ${esc(g.passCount)}/${esc(g.maxPasses)} · $${esc(g.spentUsd)}/$${esc(g.budgetUsd)}</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🎯 Goal Runs</h3><div>${rows || `<p class="hint">No goal runs yet. Try /goal &lt;objective&gt;.</p>`}</div>` +
          `<button type="button" class="opt" id="glCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#glCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "loop_result") {
      const rows = (Array.isArray(msg.jobs) ? msg.jobs : [])
        .map(
          (j) =>
            `<div class="uxSplitRow" style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<div><code>${esc(j.command)}</code><div class="hint">every ${Math.round(j.intervalMs / 1000)}s · runs: ${esc(j.runs)}</div></div>` +
            `<button type="button" class="smBtn" data-loop-stop="${esc(j.id)}">Stop</button></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🔁 Active Loops</h3><div>${rows || `<p class="hint">No loops active. Try /loop 60s &lt;cmd&gt;.</p>`}</div>` +
          `<button type="button" class="opt" id="lpCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelectorAll("[data-loop-stop]").forEach((b) =>
        b.addEventListener("click", () => ws?.send(JSON.stringify({ type: "loop_stop", id: b.dataset.loopStop }))),
      );
      body?.querySelector("#lpCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "workspace_packages_result") {
      const rows = (Array.isArray(msg.packages) ? msg.packages : [])
        .map(
          (p) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<strong>${esc(p.name)}</strong> <span class="hint">${p.hasTestScript ? "has tests" : "no test script"}</span></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>📦 Workspace Packages</h3><div>${rows || `<p class="hint">No monorepo packages found.</p>`}</div>` +
          `<button type="button" class="opt" id="wpCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#wpCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "subagents_result") {
      const rows = (Array.isArray(msg.threads) ? msg.threads : [])
        .map(
          (s) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<strong>${esc(s.id)} · ${esc(s.role)}</strong> <span class="hint">${esc(s.status)}</span>` +
            `<div class="hint" style="margin-top:4px">${esc(String(s.output || "").slice(0, 180))}</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>🧵 Subagent Threads</h3><div>${rows || `<p class="hint">No persisted subagent threads yet.</p>`}</div>` +
          `<button type="button" class="opt" id="saCloseBtn" style="margin-top:8px">Close</button>`,
      );
      body?.querySelector("#saCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "statusline_result") {
      const text = String(msg.text || "(empty)");
      setStatusMsg(text);
      const body = openSheet(
        `<h3>📊 Statusline</h3>` +
          `<pre style="white-space:pre-wrap;padding:10px;border:1px solid var(--border,#334);border-radius:8px;font-family:monospace">${esc(text)}</pre>` +
          `<div style="display:flex;gap:8px;margin-top:8px">` +
          `<button type="button" class="opt" id="slCopyBtn">Copy</button>` +
          `<button type="button" class="opt" id="slCloseBtn">Close</button></div>`,
      );
      body?.querySelector("#slCopyBtn")?.addEventListener("click", () => {
        void navigator.clipboard?.writeText(text);
      });
      body?.querySelector("#slCloseBtn")?.addEventListener("click", () => closeSheet());
    } else if (msg.type === "schedule_history_result") {
      showScheduleHistorySheet(msg.entries || [], {
        schedules: cachedSchedules,
        onRunNow: (botId) => {
          const sched = cachedSchedules.find((s) => s.botId === botId || s.id === botId);
          if (sched) ws?.send(JSON.stringify({ type: "schedule_run_now", id: sched.id }));
          setStatusMsg("Running scheduled bot…");
        },
        onSnooze: (botId) => {
          ws?.send(JSON.stringify({ type: "schedule_snooze", id: botId, minutes: 60 }));
          setStatusMsg("Snoozed schedule for 1h ✓");
        },
        onToggleMute: (schedId, muted) => {
          ws?.send(JSON.stringify({ type: "schedule_mute", id: schedId, muted }));
          setStatusMsg(muted ? "Muted schedule 🔇" : "Unmuted schedule 🔔");
        },
      });
    } else if (msg.type === "bot_kb_result") {
      const botId = msg.botId;
      const botName = cachedBots.find((b) => b.id === botId)?.name || botId;
      const rows = (msg.items || [])
        .map(
          (it) =>
            `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
            `<div style="display:flex;justify-content:space-between;align-items:center"><strong>${esc(it.title)}</strong>` +
            `<button type="button" class="botsBtn" data-kb-del="${esc(it.id)}">🗑</button></div>` +
            `<div class="hint">${esc(String(it.text || "").slice(0, 140))}</div></div>`,
        )
        .join("");
      const body = openSheet(
        `<h3>📚 Knowledge Base: ${esc(botName)}</h3>` +
          `<input id="kbTitleIn" class="uxInput" placeholder="Title (e.g. Q4 Report)" style="margin:6px 0">` +
          `<textarea id="kbTextIn" class="uxInput" rows="3" placeholder="Paste knowledge text or notes…"></textarea>` +
          `<div style="display:flex;gap:8px;margin:8px 0"><button type="button" class="opt" id="kbAddBtn">+ Add to KB</button>` +
          `<button type="button" class="opt" id="kbCloseBtn">Close</button></div>` +
          `<div id="kbList">${rows || `<p class="hint">No knowledge chunks indexed yet. Attach files in chat or add notes above.</p>`}</div>`,
      );
      body?.querySelector("#kbCloseBtn")?.addEventListener("click", () => closeSheet());
      body?.querySelector("#kbAddBtn")?.addEventListener("click", () => {
        const title = body.querySelector("#kbTitleIn")?.value?.trim() || "Note";
        const text = body.querySelector("#kbTextIn")?.value?.trim() || "";
        if (!text) return;
        ws?.send(JSON.stringify({ type: "bot_kb_add", botId, title, text, source: "manual" }));
      });
      body?.querySelectorAll("[data-kb-del]").forEach((b) =>
        b.addEventListener("click", () => {
          ws?.send(JSON.stringify({ type: "bot_kb_delete", botId, id: b.dataset.kbDel }));
        }),
      );
    } else if (msg.type === "arena_result") {
      const view = arenaResultView(msg);
      if (view?.error) setStatusMsg(view.error);
      else if (view) {
        showArenaSheet({
          prompt: view.prompt,
          a: view.a,
          b: view.b,
          onVote: (winnerModel, loserModel) =>
            ws?.send(JSON.stringify({ type: "arena_vote", winnerModel, loserModel })),
        });
      }
    } else if (msg.type === "subagent_done") {
      // A background subagent ended (A-043). Its answer is read later with subagent_status.
      const notice = subagentNotice(msg);
      if (notice) notifyShade(notice.title, notice.body);
    } else if (msg.type === "shell_monitor") {
      // A shell monitor (A-029) reports a matching output line or a session's end. The shade notice carries the words.
      const notice = monitorNotice(msg);
      if (notice) notifyShade(notice.title, notice.body);
    } else if (msg.type === "repo_rules_result" || msg.type === "repo_rules_saved") {
      deliverRulesResult(msg);
    } else if (msg.type === "tasks_list_result") {
      showTasksSheet(msg.tasks || [], {
        onKill: (id) => ws.send(JSON.stringify({ type: "task_kill", id })),
        onRefresh: () => ws.send(JSON.stringify({ type: "tasks_list" })),
      });
    } else if (msg.type === "export_reply_result") {
      if (msg.ok && msg.dataBase64) {
        const fname = msg.fileName || "iris-export";
        const isTauri = Boolean(
          window.__TAURI__ ||
            window.__TAURI_INTERNALS__ ||
            window.location?.hostname === "tauri.localhost" ||
            window.location?.protocol === "tauri:",
        );
        saveBotDocument(
          { filename: fname, mime: msg.mime, base64: msg.dataBase64 },
          globalThis,
          {
            onHostSave: ({ filename, base64 }) => {
              ws?.send(JSON.stringify({ type: "document_save_desktop", filename, base64 }));
            },
          },
        )
          .then((status) =>
            setStatusMsg(
              status === "cancelled" ? "Export cancelled." : `Saved ${fname}`,
            ),
          )
          .catch((err) => {
            if (isTauri) {
              setStatusMsg(`Save failed: ${err?.message || err}`, true);
              return;
            }
            triggerBase64Download(fname, msg.mime, msg.dataBase64);
            setStatusMsg(`Exported ${fname}`);
          });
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
    } else if (msg.type === "error" && msg.reason === "pc_only") {
      const msgText =
        "Device management needs the PC console (127.0.0.1) or a device explicitly granted admin scope.";
      setStatusMsg(msgText, true);
      if (devicesBody?.isConnected) {
        renderDevices(
          devicesBody,
          { devices: [], code: null, pending: [], invites: [], notice: msgText },
          devicesSend,
          Date.now(),
          devicesOpts(),
        );
      }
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
        // Once paired, always paired unless the user explicitly clicks Disconnect.
        setStatusMsg("Host rejected pairing code or fingerprint; keeping saved device pairing.", true);
        return;
      }
      if (msg.reason === "host_error" && !hasVisibleUsageProducts(usage)) {
        usageStatusError = msg.detail || msg.reason || "host error";
        refreshUsage();
      }
      setStatusMsg(msg.detail || msg.reason || "error", true);
      // Host failures used to leave the queue stuck with no turn_complete. Flush unless Stop is holding it.
      if (!userStopped) flushQueue();
    }
  });
  // Runs when the socket is gone: from its close event, or from the keep-alive when the link has died silently.
  const gone = () => {
    keepAlive.stop();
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
  };
  socket.addEventListener("close", gone);
}

let lastLocalModels = [];
let replitState = null;
let replitError = "";

/** Legs sheet. Painted again when a fresh status arrives, so it never stays on an empty first paint. */
function openLegs() {
  ws?.send(JSON.stringify({ type: "status" }));
  ws?.send(JSON.stringify({ type: "github_auth_status" }));
  ws?.send(JSON.stringify({ type: "local_models_list" }));
  ws?.send(JSON.stringify({ type: "replit_leg_status" }));
  paintLegs();
}

function paintLegs() {
  showLegsSheet(legs, {
    activeLeg,
    preset,
    localModels: lastLocalModels,
    replitState,
    replitError,
    onReplitSave: (patch) => {
      replitError = "";
      if (ws?.readyState !== WebSocket.OPEN) {
        replitError = "Host disconnected — could not save.";
        paintLegs();
        return;
      }
      ws.send(JSON.stringify({ type: "replit_leg_set", patch }));
    },
    onInstallLocal: (modelId) => {
      showLocalInstallModal(modelId, {
        onCancel: (id) => ws?.send(JSON.stringify({ type: "local_model_cancel", modelId: id })),
      });
      ws?.send(JSON.stringify({ type: "local_model_install", modelId }));
      setStatusMsg(`Installing ${modelId}…`);
    },
    onUninstallLocal: (modelId) => {
      ws?.send(JSON.stringify({ type: "local_model_uninstall", modelId }));
      setStatusMsg(`Removing ${modelId}…`);
    },
    onDisconnect: (id) => {
      ws?.send(JSON.stringify(legChangeMessage(id, true)));
      setStatusMsg(`Disconnecting ${legs.find((l) => l.id === id)?.label || id}…`);
    },
    onConnect: (id) => {
      ws?.send(JSON.stringify(legChangeMessage(id, false)));
      setStatusMsg(`Connecting ${legs.find((l) => l.id === id)?.label || id}…`);
    },
    onAdd: (id) => {
      activeLeg = id || "cursor";
      localStorage.setItem("iris.leg", activeLeg);
      syncChips();
showAppLockGate();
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

/** The host's answer to a Disconnect or Connect tap: say what happened, then ask for fresh legs so the sheet moves the row. */
function receiveLegChangeResult(msg) {
  const label = legs.find((l) => l.id === msg.leg)?.label || msg.leg || "Leg";
  setStatusMsg(legChangeNote(msg, label));
  ws?.send(JSON.stringify({ type: "status" }));
}

/** Leave the baked-in UI when the computer is serving one, or a published copy is newer. */
async function openNewerUi() {
  // Never jump the Android app off Capacitor's http://localhost origin: doing so splits localStorage
  // and breaks Capacitor.Plugins.IrisLink recovery, kicking paired phones back to the pairing screen.
  if (isNativeApp()) return false;
  if (location.port === "8787") return false;
  const shell =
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
  const color = { cyberpunk: "#07060f", hacker: "#030806", "high-contrast": "#000000", professional: "#1e1e1e" }[id];
  if (meta && color) meta.setAttribute("content", color);
  setStatusMsg(`Theme · ${THEMES[id].label}`);
}

try {
  applyThemePreset(getActiveThemePreset());
} catch {
  /* ignore */
}

// Receive shared URLs/text/files from the Android share sheet (D-011).
window.addEventListener("iris-share", (ev) => {
  const d = ev.detail || {};
  const shared = String(d.text || d.uri || "").trim();
  if (!shared) return;
  const body = openSheet(
    `<h3>📥 Shared to Iris</h3>` +
      `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0;word-break:break-word">${esc(shared)}</div>` +
      `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">` +
      `<button type="button" class="opt" id="shCopyBtn">Copy</button>` +
      `<button type="button" class="opt" id="shCloseBtn">Close</button></div>`,
  );
  body?.querySelector("#shCloseBtn")?.addEventListener("click", () => closeSheet());
  body?.querySelector("#shCopyBtn")?.addEventListener("click", () => {
    void navigator.clipboard?.writeText(shared);
    setStatusMsg("Copied shared item ✓");
    closeSheet();
  });
});

function openThemePresetsSheet() {
  const customJson = JSON.stringify(loadCustomThemeVars(), null, 2);
  const body = openSheet(renderThemePresetsSheetHtml(getActiveThemePreset(), customJson));
  if (!body) return;
  body.querySelector("#tpCloseBtn")?.addEventListener("click", () => closeSheet());
  body.querySelectorAll("[data-tp-pick]").forEach((b) =>
    b.addEventListener("click", () => {
      const id = applyThemePreset(b.dataset.tpPick);
      ws?.send(JSON.stringify({ type: "sync_state_patch", patch: { themePreset: id } }));
      openThemePresetsSheet();
    }),
  );
  body.querySelector("#tpApplyCustomBtn")?.addEventListener("click", () => {
    try {
      saveCustomThemeVars(body.querySelector("#tpVarsIn")?.value || "{}");
      applyThemePreset(getActiveThemePreset());
      setStatusMsg("Custom theme vars applied ✓");
    } catch (err) {
      setStatusMsg(err.message || "Invalid theme JSON", true);
    }
  });
}

function openBackupRestoreSheet() {
  const body = openSheet(
    `<h3>💾 Encrypted Backup &amp; Restore</h3>` +
      `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0">` +
      `<label style="display:block">Passphrase (optional — uses host key if empty)<input id="bkPassIn" type="password" class="uxInput" style="display:block;width:100%;box-sizing:border-box;margin-top:4px" placeholder="AES-256-GCM passphrase"></label>` +
      `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">` +
      `<button type="button" class="opt" id="bkExportBtn">⬇ Export Encrypted Backup</button>` +
      `<button type="button" class="opt" id="bkRestoreBtn">⬆ Restore Archive JSON</button></div></div>` +
      `<button type="button" class="opt" id="bkCloseBtn" style="margin-top:8px">Close</button>`,
  );
  if (!body) return;
  body.querySelector("#bkCloseBtn")?.addEventListener("click", () => closeSheet());
  body.querySelector("#bkExportBtn")?.addEventListener("click", () => {
    const passphrase = body.querySelector("#bkPassIn")?.value || "";
    ws?.send(JSON.stringify({ type: "backup_export", ...(passphrase ? { passphrase } : {}) }));
  });
  body.querySelector("#bkRestoreBtn")?.addEventListener("click", () => {
    const raw = window.prompt?.("Paste iris-backup.v1 JSON archive:");
    if (!raw?.trim()) return;
    try {
      const archive = JSON.parse(raw);
      const passphrase = body.querySelector("#bkPassIn")?.value || "";
      ws?.send(JSON.stringify({ type: "backup_restore", archive, ...(passphrase ? { passphrase } : {}) }));
    } catch {
      setStatusMsg("Invalid backup JSON.", true);
    }
  });
}

function openOfflineCacheSheet() {
  const items = listCachedThreads();
  const rows = items
    .map(
      (x) =>
        `<div style="border:1px solid var(--border,#334);border-radius:8px;padding:8px;margin:6px 0;display:flex;justify-content:space-between;align-items:center">` +
        `<span><b>${esc(x.title)}</b> <small class="hint">${x.count} msgs</small></span>` +
        `<button type="button" class="smBtn" data-oc-open="${esc(x.id)}">View</button></div>`,
    )
    .join("");
  const body = openSheet(
    `<h3>📦 Offline Thread Cache (${items.length})</h3>` +
      (rows || `<p class="hint">No cached threads yet. Opened bot threads cache automatically.</p>`) +
      `<div style="display:flex;gap:6px;margin-top:8px">` +
      `<button type="button" class="opt" id="ocClearBtn">🗑 Clear Cache</button>` +
      `<button type="button" class="opt" id="ocCloseBtn">Close</button></div>`,
  );
  if (!body) return;
  body.querySelector("#ocCloseBtn")?.addEventListener("click", () => closeSheet());
  body.querySelector("#ocClearBtn")?.addEventListener("click", () => {
    clearOfflineCache();
    openOfflineCacheSheet();
  });
  body.querySelectorAll("[data-oc-open]").forEach((b) =>
    b.addEventListener("click", () => {
      const snap = readCachedThread(b.dataset.ocOpen);
      if (!snap) return;
      const preview = (snap.entries || [])
        .slice(-20)
        .map((e) => `<div style="border-bottom:1px solid var(--border,#334);padding:6px 0"><b>${esc(e.role || "msg")}:</b> ${esc(String(e.text || "").slice(0, 300))}</div>`)
        .join("");
      const sub = openSheet(
        `<h3>📦 ${esc(snap.title)}</h3><div style="max-height:55vh;overflow:auto">${preview || "<p class='hint'>Empty</p>"}</div>` +
          `<button type="button" class="opt" id="ocBackBtn" style="margin-top:8px">← Back</button>`,
      );
      sub?.querySelector("#ocBackBtn")?.addEventListener("click", () => openOfflineCacheSheet());
    }),
  );
}

/** Gear sheet: repo, legs, history, new chat, routing and model all live here now. */
function openPresetPicker() {
  showPresetSheet(preset, {
    disabledTiers,
    legOrder,
    legOrderAuto,
    legs,
    models,
    onOrderAuto: (active) => {
      legOrderAuto = Boolean(active);
      localStorage.setItem(LEG_ORDER_AUTO_KEY, legOrderAuto ? "1" : "0");
      pushLegOrderAuto();
      refreshUsage();
    },
    onOrder: (next) => {
      legOrder = cleanSourceOrder(next);
      localStorage.setItem(LEG_ORDER_KEY, JSON.stringify(legOrder));
      pushLegOrder();
      refreshUsage();
    },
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
showAppLockGate();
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
    onCloudMode: openCloudModePicker,
    modelName: () => modelShortLabel(pickedModel),
    onLegs: openLegs,
    onCelebrateTest: testReleaseCelebration,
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
    onUsageMeters: () => openUsageMetersSheet(),
    usageMetersValue: () => summarizeUsageMeters(usage),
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
    onTextSize: openTextSizeSheet,
    onPlugins: () => ws?.send(JSON.stringify({ type: "plugin_list" })),
    onMcpOAuth: () => ws?.send(JSON.stringify({ type: "mcp_tools_inspect" })),
    onBotSecrets: openBotSecretsSheet,
    onBotMemory: openBotMemorySheet,
    onUserProfile: openUserProfileSheet,
    onScheduleBuilder: () =>
      showScheduleBuilderSheet({
        onParse: (phrase) => {
          ws?.send(JSON.stringify({ type: "schedule_parse", phrase }));
          return null;
        },
      }),
    onScheduleHistory: () => ws?.send(JSON.stringify({ type: "schedule_history" })),
    onWorkflowCanvas: () => {
      wantWorkflowSheet = true;
      ws?.send(JSON.stringify({ type: "workflow_list" }));
    },
    onMobileShell: () =>
      showMobileShellSheet({
        output: "Connected to Iris host.",
        onSend: (cmd) => ws?.send(JSON.stringify({ type: "shell_exec", command: cmd })),
        onRefresh: () => ws?.send(JSON.stringify({ type: "tasks_list" })),
      }),
    onQuickCapture: () => openQuickCaptureSheet(),
    onConnectionDoctor: () => ws?.send(JSON.stringify({ type: "connection_doctor" })),
    onMeshStatus: () => ws?.send(JSON.stringify({ type: "mesh_status" })),
    onWakeOnLan: openWakeOnLanSheet,
    onSavedHosts: openSavedHostsSheet,
    onScanQr: openQrPairSheet,
    onStartWithWindows: toggleStartWithWindows,
    onAppLock: openAppLockSheet,
    onAuditExport: () => ws?.send(JSON.stringify({ type: "audit_export", format: "csv" })),
    onThemePresets: openThemePresetsSheet,
    onFirstRunDoctor: () => ws?.send(JSON.stringify({ type: "first_run_probe" })),
    onDeviceScopes: isPcConsole || deviceRole === "admin" ? openDevicesSheet : undefined,
    onDevices: isPcConsole || deviceRole === "admin" ? openDevicesSheet : undefined,
    onBackupRestore: openBackupRestoreSheet,
    onOfflineCache: openOfflineCacheSheet,
    onPushAlerts: () => ws?.send(JSON.stringify({ type: "push_subs_list" })),
    onScheduleCalendar: () => ws?.send(JSON.stringify({ type: "schedule_calendar", days: 7 })),
    onCommitments: () => ws?.send(JSON.stringify({ type: "commitments_list" })),
    onDlqAndHeld: () => ws?.send(JSON.stringify({ type: "routine_dlq_list" })),
  });
}

/** The Images tab is built on first open, so pairing and start-up never wait on it. */
let imagesTab = null;
function openImagesTab() {
  sendReadMark(MEDIA_READ_KEY, Date.now());
  const root = document.getElementById("imagesView");
  if (!root || ws?.readyState !== WebSocket.OPEN) return;
  imagesTab ??= bindImagesTab({
    root,
    send: (m) => ws?.send(JSON.stringify(m.type === "image_generate" ? { ...m, ...cloudImageFields(cloudMode, loadCloudDailyCap(localStorage)) } : m)),
    threadId: activeChatId || "unified",
  });
  imagesTab.open();
}

/** The Audio tab is built on first open. */
let audioTab = null;
function openAudioTab() {
  sendReadMark(AUDIO_READ_KEY, Date.now());
  const root = document.getElementById("audioView");
  if (!root) return;
  audioTab ??= bindAudioTab({
    root,
    send: (m) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
    },
  });
  audioTab.open();
}

/** The Feed tab is built on first open (S87-16). */
let feedTab = null;
function ensureFeedTab() {
  const root = document.getElementById("feedView");
  if (!root) return null;
  feedTab ??= bindFeedTab({
    root,
    send: (m) => {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
    },
  });
  return feedTab;
}
function openFeedTab() {
  const lastSeenFeed = readState[FEED_READ_KEY] || 0;
  ensureFeedTab()?.open(lastSeenFeed);
  setTabUnread("feed", 0);
  sendReadMark(FEED_READ_KEY, Date.now());
}
document.addEventListener("iris:conn-doctor", () => {
  ws?.send(JSON.stringify({ type: "connection_doctor" }));
});
document.getElementById("tabFiles")?.addEventListener("click", () => {
  sendReadMark(FILES_READ_KEY, Date.now());
});

bindShell({
  onUnpair: unpair,
  onRestartHost: () => sendHostRestart(false),
  getConn: () => !!ws && ws.readyState === WebSocket.OPEN,
  onSettings: openSettings,
  onBotsTab: refreshBotsTabData,
  onImagesTab: openImagesTab,
  onAudioTab: openAudioTab,
  onFeedTab: openFeedTab,
  getOverflow: () => ({
    connected: !!ws && ws.readyState === WebSocket.OPEN,
    host: hostEl?.value || "",
    legs: (legs || []).map((l) => l.label || l.id || l.name).filter(Boolean),
  }),
});
syncChips();
showAppLockGate();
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
        : leg === "cursor" ? "Cursor" : "Grok Build";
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

async function restoreNativePair() {
  if (localStorage.getItem("iris.deviceToken")) return true;
  const saved = await readNativePair();
  if (!saved?.token) return false;
  localStorage.setItem("iris.deviceToken", saved.token);
  if (saved.urls.length) {
    localStorage.setItem("iris.rungs", JSON.stringify(saved.urls.map((ws) => ({ rung: "lan", ws }))));
    if (!localStorage.getItem("iris.ws")) localStorage.setItem("iris.ws", saved.urls[0]);
  }
  if (saved.gist) localStorage.setItem("iris.gist", saved.gist);
  setGateOpen(false);
  return true;
}

function reconnectNow() {
  void (async () => {
    // Shade Disconnect may have cleared the native prefs while the WebView was paused.
    if (await applyShadeDisconnectIfNeeded()) return;
    await restoreNativePair();
    const token = localStorage.getItem("iris.deviceToken") || "";
    if (!token) return;
    // Android: the native service can end while the app is away, so check it on return. Not awaited: the walk does not wait for it.
    void ensureNativeLink(savedRungs(), token, savedGist());
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    if (ws && ws.readyState >= WebSocket.CLOSING) ws = null;
    // A return to the app asks for the tunnel address now, not after the gist back-off (up to two minutes).
    gistPoller.reset();
    void resumeWalk(token);
  })();
}
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    markLiveUnreadBoundary();
    return;
  }
  reconnectNow();
  // Re-evaluate coding-chat unread divider against lastReadAt when returning to the app (#113).
  if (lastChatMsg && itemsEl && emptyEl) {
    newLineSession = { chat: null, at: -1, markedFor: null };
    drawChat(lastChatMsg.items || [], itemsEl, emptyEl, chatRenderOptions(lastChatMsg));
  }
});
window.addEventListener("online", reconnectNow);
// Asks the browser to keep the saved pairing (it lives in this app's storage). Never throws; a browser without the API skips it.
void keepStoragePersistent(navigator.storage);
window.addEventListener("iris-triple-enter", () => {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify({ type: "stream_history", limit: 2 }));
    ws.send(liveRequest());
  }
});
setInterval(() => {
  if (ws && ws.readyState === WebSocket.OPEN) setConnOk(true);
  else reconnectNow();
}, 10_000);

/** Turn-finished notification. Android WebView cannot construct Notification, so use the service worker when there is one. */
function notifyShade(title, body) {
  markUnread();
  // Native Android link up: IrisLinkService posts every turn notification itself (even in foreground).
  if (isNativeLinkRunning()) return;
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

// Why the last pairing attempt was refused. A decision by the PC holds for every address, so the walk stops on it.
let lastPairFailed = "";
const FINAL_PAIR_REASONS = new Set(["pair_denied", "pair_timeout", "code_used", "code_expired", "code_replaced"]);

async function tryPair(code, wsUrl, { silent = false, token = "", invite = "", forceCode = false, timeoutMs = 8000 } = {}) {
  const savedToken = forceCode || invite ? "" : token || localStorage.getItem("iris.deviceToken") || "";
  if (!savedToken && !invite && !/^\d{6}$/.test(code)) {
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
    let opened = await openPaired(wsUrl, code, savedToken, timeoutMs, invite);
    // Once paired, always paired unless the user explicitly clicks Disconnect.
    // On proof_mismatch with a live 6-digit code, try the code handshake without erasing the saved token.
    if (!opened.socket && opened.failed === "proof_mismatch" && savedToken && /^\d{6}$/.test(code)) {
      opened = await openPaired(wsUrl, code, "", timeoutMs);
    }
    if (!opened.socket) {
      lastPairFailed = opened.failed;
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
    if (!ws || ws.readyState !== WebSocket.OPEN) setConnOk(false);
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

/** The name this phone gives the PC: its device, or "This computer" for the PC's own window. */
function pairLabel() {
  return isDesktop() ? "This computer" : deviceLabelFromAgent(navigator.userAgent);
}

/** Connects, then runs the pairing handshake: a proof when there is a token, else the six-digit code. */
function openPaired(wsUrl, code, token, timeoutMs, invite = "") {
  const socket = new WebSocket(wsUrl);
  socket.binaryType = "arraybuffer";
  // Attach pairOver synchronously before "open" so an immediate host challenge frame can never be missed.
  const creds = invite
    ? { invite, label: pairLabel() }
    : token
      ? { token }
      : { code, label: pairLabel() };
  const pairing = pairOver(socket, creds, timeoutMs, {
    onPending: () => setStatusMsg("Waiting for approval on your computer…"),
  });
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
  lastPairFailed = "";
  // The rung that worked last time is tried first; the rest follow in their usual order (LAN, then the tunnels).
  // A PC desktop app OR a browser visiting 127.0.0.1/localhost IS the PC console: keep loopback first so it never
  // downgrades to the LAN IP and loses Devices & Access rights.
  const isLocalPcBrowser =
    isDesktop() ||
    (!isNativeApp() && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(window.location?.hostname || ""));
  const order = isLocalPcBrowser
    ? walkFromLastGood(rungs, "ws://127.0.0.1:7842")
    : walkFromLastGood(
        rungOrder(rungs, { loopback: false }),
        localStorage.getItem("iris.ws") || "",
      );
  for (const rung of order) {
    if (!rung?.ws) continue;
    if (FINAL_PAIR_REASONS.has(lastPairFailed)) break;
    activeRung = rungLabel(rung);
    if (await tryPair(code, rung.ws, { silent: true, token, timeoutMs: rungTimeoutMs(rung) })) {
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
  // The PC decided on this phone, so no other address is asked and the gist is not read.
  if (FINAL_PAIR_REASONS.has(lastPairFailed)) {
    setStatusMsg(pairFailureMessage(lastPairFailed), true);
    return false;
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
  await restoreNativePair();
  if (await openNewerUi()) return;
  const savedToken = localStorage.getItem("iris.deviceToken") || "";
  if (savedToken) setGateOpen(false);
  let code = (localStorage.getItem("iris.pairCode") || codeEl?.value || "").trim();
  let wsUrl = (localStorage.getItem("iris.ws") || hostEl?.value || "ws://127.0.0.1:7842").trim();
  // Support opening a scoped guest invite link directly (`?host=...&invite=...`).
  try {
    const qp = new URLSearchParams(window.location.search || "");
    const urlInvite = qp.get("invite") || "";
    const urlHost = qp.get("host") || "";
    if (urlInvite) {
      const targetWs = urlHost && urlHost.startsWith("ws") ? urlHost : wsUrl;
      if (hostEl) hostEl.value = targetWs;
      setStatusMsg("Pairing via invite link…");
      const ok = await tryPair("", targetWs, { invite: urlInvite, forceCode: true });
      if (ok) {
        window.history?.replaceState?.({}, "", window.location.pathname);
        return;
      }
    }
  } catch {
    /* ignore malformed query */
  }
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
      if (ladder.length && (await walkRungs(ladder, code, savedToken))) return;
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
        if (ladder.length && (await walkRungs(ladder, code, savedToken))) return;
      }
    } catch {
      /* phone server is not on this machine */
    }
  }
  if (await walkRungs(savedRungs(), code, savedToken)) return;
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
const chatPmModeBtn = document.getElementById("chatPmModeBtn");
if (chatPmModeBtn) {
  paintPmModeBtn();
  chatPmModeBtn.addEventListener("click", togglePmMode);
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
const savedTurnCap = normalizeChatTurnCap(localStorage.getItem(CHAT_TURN_CAP_KEY));
const savedPerTurnBudget = normalizePerTurnBudget(localStorage.getItem(PER_TURN_BUDGET_KEY));
applyChatLimitsDom(document, { turnCap: savedTurnCap, perTurnBudget: savedPerTurnBudget });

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

let cachedSkillsDetailed = [];
let skillMgrOpen = false;
let skillMgrQuery = "";
let skillMgrEditing = null;

function paintSkillManager(statusNote = "") {
  skillMgrOpen = true;
  const body = openSheet(
    renderSkillManagerHtml({
      skills: cachedSkillsDetailed,
      query: skillMgrQuery,
      editing: skillMgrEditing,
      statusNote,
    }),
  );
  if (!body) return;
  body.querySelector("#smCloseBtn")?.addEventListener("click", () => {
    skillMgrOpen = false;
    skillMgrEditing = null;
    closeSheet();
  });
  body.querySelector("#smSearchIn")?.addEventListener("input", (ev) => {
    skillMgrQuery = ev.target.value;
    paintSkillManager();
  });
  body.querySelector("#smNewBtn")?.addEventListener("click", () => {
    skillMgrEditing = { isNew: true, name: "", description: "", content: "" };
    paintSkillManager();
  });
  body.querySelector("#smImportBtn")?.addEventListener("click", () => {
    const raw = window.prompt?.("Paste .iris-skill.json bundle contents:");
    if (raw?.trim()) ws?.send(JSON.stringify({ type: "skill_import_bundle", json: raw }));
  });
  body.querySelectorAll("[data-sm-edit]").forEach((b) =>
    b.addEventListener("click", () => {
      ws?.send(JSON.stringify({ type: "skill_read", slug: b.dataset.smEdit }));
    }),
  );
  body.querySelectorAll("[data-sm-toggle]").forEach((b) =>
    b.addEventListener("click", () => {
      ws?.send(
        JSON.stringify({
          type: "skill_toggle_disabled",
          slug: b.dataset.smToggle,
          disabled: b.dataset.smDis === "1",
        }),
      );
    }),
  );
  body.querySelector("#smBackBtn")?.addEventListener("click", () => {
    skillMgrEditing = null;
    paintSkillManager();
  });
  body.querySelector("#smSaveBtn")?.addEventListener("click", () => {
    const name = body.querySelector("#smNameIn")?.value?.trim();
    const desc = body.querySelector("#smDescIn")?.value?.trim() || "Custom skill";
    const instructions = body.querySelector("#smBodyIn")?.value?.trim();
    if (!name || !instructions) return;
    ws?.send(JSON.stringify({ type: "skill_save", name, description: desc, instructions }));
    skillMgrEditing = null;
    ws?.send(JSON.stringify({ type: "skills_detailed_list" }));
  });
  body.querySelector("#smScanBtn")?.addEventListener("click", () => {
    ws?.send(
      JSON.stringify({
        type: "skill_scan_security",
        slug: skillMgrEditing?.name,
        content: body.querySelector("#smBodyIn")?.value || "",
      }),
    );
  });
  body.querySelector("#smDepsBtn")?.addEventListener("click", () => {
    ws?.send(JSON.stringify({ type: "skill_check_deps", slug: skillMgrEditing?.name }));
  });
  body.querySelector("#smExportBtn")?.addEventListener("click", () => {
    ws?.send(JSON.stringify({ type: "skill_export_bundle", slug: skillMgrEditing?.name }));
  });
  body.querySelector("#smDelBtn")?.addEventListener("click", () => {
    if (!skillMgrEditing?.name) return;
    ws?.send(JSON.stringify({ type: "skill_delete", name: skillMgrEditing.name, slug: skillMgrEditing.name }));
    skillMgrEditing = null;
    ws?.send(JSON.stringify({ type: "skills_detailed_list" }));
  });
}

document.getElementById("codingSkillsToggle")?.addEventListener("click", () => {
  const btn = document.getElementById("codingSkillsToggle");
  const list = document.getElementById("chatSkillsList");
  if (!btn || !list) return;
  const open = list.hasAttribute("hidden");
  if (open) {
    list.removeAttribute("hidden");
    btn.setAttribute("aria-expanded", "true");
  } else {
    list.setAttribute("hidden", "");
    btn.setAttribute("aria-expanded", "false");
  }
});

document.getElementById("addCodingSkillBtn")?.addEventListener("click", () => {
  closeChatSettingsMenu();
  skillMgrEditing = null;
  skillMgrQuery = "";
  paintSkillManager("Loading skills…");
  ws?.send(JSON.stringify({ type: "skills_detailed_list" }));
});

chatSettingsBtn?.addEventListener("click", toggleChatSettingsMenu);
chatTopSetupBtn?.addEventListener("click", toggleChatSettingsMenu);

turnCapSlider?.addEventListener("input", () => {
  const val = normalizeChatTurnCap(turnCapSlider.value);
  if (val === null) return;
  if (turnCapValue) turnCapValue.textContent = `${val} turns`;
  rawSetItem.call(localStorage, CHAT_TURN_CAP_KEY, val);
});

turnCapSlider?.addEventListener("change", () => {
  const val = normalizeChatTurnCap(turnCapSlider.value);
  if (val === null) return;
  if (turnCapValue) turnCapValue.textContent = `${val} turns`;
  localStorage.setItem(CHAT_TURN_CAP_KEY, val);
});

perTurnBudgetSelect?.addEventListener("change", () => {
  const val = normalizePerTurnBudget(perTurnBudgetSelect.value);
  if (val === null) return;
  localStorage.setItem(PER_TURN_BUDGET_KEY, val);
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
function exportCodingTranscript() {
  const msgs = Array.from(document.querySelectorAll("#feed .msg"));
  if (!msgs.length) {
    setStatusMsg("No chat messages to export yet.", true);
    return;
  }
  const lines = [`# Iris Coding Chat Transcript`, ""];
  for (const el of msgs) {
    const who = el.classList.contains("user") ? "You" : el.classList.contains("sys") ? "System" : "Iris";
    const body = el.dataset?.rawBody || el.innerText || "";
    lines.push(`## ${who}`, "", body.trim(), "");
  }
  const content = lines.join("\n");
  const filename = exportFileName(`iris-chat-${activeChatId || "main"}.md`);
  if (ws?.readyState === WebSocket.OPEN) {
    const bytes = new TextEncoder().encode(content);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    const base64 = btoa(bin);
    ws.send(JSON.stringify({ type: "document_save_desktop", filename, base64 }));
    setStatusMsg(`Saved ${filename} ✓`);
    return;
  }
  const blob = new Blob([content], { type: "text/markdown" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setStatusMsg(`Exported ${filename} ✓`);
}

function openSideQuestionSheet() {
  const body = openSheet(
    `<h3>💬 Side Question</h3>` +
      `<p class="hint">Ask a quick question without interrupting the active coding run.</p>` +
      `<input id="sideQIn" class="uxInput" placeholder="Ask anything…" aria-label="Side question">` +
      `<div style="display:flex;gap:8px;margin:8px 0">` +
      `<button type="button" class="opt" id="sideQAsk">Ask</button>` +
      `<button type="button" class="opt" id="sideQClose">Close</button></div>` +
      `<div id="sideQOut" style="max-height:45vh;overflow:auto"></div>`,
  );
  body?.querySelector("#sideQClose")?.addEventListener("click", () => closeSheet());
  body?.querySelector("#sideQAsk")?.addEventListener("click", () => {
    const q = body.querySelector("#sideQIn")?.value?.trim();
    if (!q) return;
    const out = body.querySelector("#sideQOut");
    if (out) out.innerHTML = `<p class="hint">Asking…</p>`;
    ws?.send(JSON.stringify({ type: "side_question", prompt: q }));
  });
}

function openPlannerExecutorSheet() {
  const curPlanner = localStorage.getItem("iris.plannerModel") || "";
  const curExecutor = localStorage.getItem("iris.executorModel") || "";
  const opts = (sel) =>
    `<option value="">Auto (ladder)</option>` +
    (poolModels || [])
      .map(
        (m) =>
          `<option value="${esc(m.id)}"${sel === m.id ? " selected" : ""}>${esc(m.name || m.id)}</option>`,
      )
      .join("");
  const body = openSheet(
    `<h3>🧭 Planner & Executor Models</h3>` +
      `<label style="display:block;margin:8px 0">Planner model<select id="pePlanner" class="uxInput">${opts(curPlanner)}</select></label>` +
      `<label style="display:block;margin:8px 0">Executor model<select id="peExecutor" class="uxInput">${opts(curExecutor)}</select></label>` +
      `<div style="display:flex;gap:8px;margin-top:10px">` +
      `<button type="button" class="opt" id="peSave">Save pair</button>` +
      `<button type="button" class="opt" id="peClose">Close</button></div>`,
  );
  body?.querySelector("#peClose")?.addEventListener("click", () => closeSheet());
  body?.querySelector("#peSave")?.addEventListener("click", () => {
    localStorage.setItem("iris.plannerModel", body.querySelector("#pePlanner")?.value || "");
    localStorage.setItem("iris.executorModel", body.querySelector("#peExecutor")?.value || "");
    closeSheet();
    setStatusMsg("Saved planner/executor model pair ✓");
  });
}

function openWakeOnLanSheet() {
  const body = openSheet(
    `<h3>⚡ Wake-on-LAN</h3>` +
      `<input id="wolMacIn" class="uxInput" placeholder="MAC address (e.g. AA:BB:CC:DD:EE:FF)">` +
      `<div style="display:flex;gap:8px;margin-top:8px"><button type="button" class="opt" id="wolSend">Send Magic Packet</button>` +
      `<button type="button" class="opt" id="wolClose">Close</button></div>`,
  );
  body?.querySelector("#wolClose")?.addEventListener("click", () => closeSheet());
  body?.querySelector("#wolSend")?.addEventListener("click", () => {
    const mac = body.querySelector("#wolMacIn")?.value?.trim();
    if (mac) ws?.send(JSON.stringify({ type: "wake_on_lan", mac }));
    closeSheet();
  });
}

function openTextSizeSheet() {
  const body = openSheet(
    `<h3>🔤 Text Size</h3>` +
      `<div style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0">` +
      `<button type="button" class="opt" data-ts="13px">Small</button>` +
      `<button type="button" class="opt" data-ts="15px">Normal</button>` +
      `<button type="button" class="opt" data-ts="18px">Large</button>` +
      `<button type="button" class="opt" data-ts="21px">XL</button></div>` +
      `<button type="button" class="opt" id="tsClose">Close</button>`,
  );
  body?.querySelector("#tsClose")?.addEventListener("click", () => closeSheet());
  body?.querySelectorAll("[data-ts]").forEach((b) =>
    b.addEventListener("click", () => {
      const sz = b.getAttribute("data-ts") || "15px";
      document.documentElement.style.fontSize = sz;
      localStorage.setItem("iris.textSize", sz);
      setStatusMsg(`Text size: ${sz} ✓`);
      closeSheet();
    }),
  );
}

async function toggleStartWithWindows() {
  const inv = window.__TAURI_INTERNALS__?.invoke;
  if (typeof inv !== "function") {
    setStatusMsg("Autostart is available in the Iris Desktop app.", true);
    return;
  }
  const cur = await inv("get_autostart").catch(() => false);
  await inv("set_autostart", { enabled: !cur }).catch(() => {});
  setStatusMsg(!cur ? "Start with Windows enabled ✓" : "Start with Windows disabled");
}

function openSavedHostsSheet() {
  const esc = (s) =>
    String(s ?? "").replace(
      /[&<>"']/g,
      (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
    );
  const renderHosts = () => {
    const list = listSavedHosts();
    const rows = list
      .map(
        (h) =>
          `<div class="uxSplitRow" style="margin:6px 0">` +
          `<span><b>${esc(h.name)}</b> <small class="hint">${esc(h.host)}</small></span>` +
          `<span style="display:flex;gap:6px"><button type="button" class="opt" data-h-use="${esc(h.host)}" data-h-code="${esc(h.code || "")}">Connect</button><button type="button" class="opt" data-h-del="${esc(h.host)}">✕</button></span>` +
          `</div>`,
      )
      .join("");
    const body = openSheet(
      `<h3>🖥 Saved Hosts</h3>` +
        `<div style="display:grid;gap:6px;margin-bottom:8px">` +
        `<input id="shName" placeholder="Label (e.g. Home PC)" />` +
        `<input id="shHost" placeholder="ws://10.0.0.x:7842 or host:7842" value="${esc(hostEl?.value || "")}" />` +
        `<input id="shCode" placeholder="Pairing code" value="${esc(codeEl?.value || "")}" />` +
        `<button type="button" class="opt" id="shAdd">Save Current / New Host</button>` +
        `</div>` +
        `<div>${rows || `<p class="hint">No saved hosts yet.</p>`}</div>` +
        `<button type="button" class="opt" id="shClose" style="margin-top:8px">Close</button>`,
    );
    body?.querySelector("#shAdd")?.addEventListener("click", () => {
      saveHostProfile({
        name: body.querySelector("#shName")?.value || "",
        host: body.querySelector("#shHost")?.value || "",
        code: body.querySelector("#shCode")?.value || "",
      });
      renderHosts();
    });
    body?.querySelectorAll("[data-h-use]").forEach((b) =>
      b.addEventListener("click", () => {
        if (hostEl) hostEl.value = b.getAttribute("data-h-use") || "";
        if (codeEl && b.getAttribute("data-h-code")) codeEl.value = b.getAttribute("data-h-code") || "";
        closeSheet();
        connect?.();
      }),
    );
    body?.querySelectorAll("[data-h-del]").forEach((b) =>
      b.addEventListener("click", () => {
        removeHostProfile(b.getAttribute("data-h-del") || "");
        renderHosts();
      }),
    );
    body?.querySelector("#shClose")?.addEventListener("click", () => closeSheet());
  };
  renderHosts();
}

function openQrPairSheet() {
  const body = openSheet(
    `<h3>📷 Scan Pairing QR</h3>` +
      `<video id="qrVideo" autoplay muted playsinline style="width:100%;max-height:260px;border-radius:10px;background:#000"></video>` +
      `<p id="qrStatus" class="hint">Point camera at the Iris host QR code…</p>` +
      `<button type="button" class="opt" id="qrClose">Close</button>`,
  );
  let stopScan = () => {};
  const vid = body?.querySelector("#qrVideo");
  const st = body?.querySelector("#qrStatus");
  void startQrScanner(vid, {
    onDetected: ({ host, code, invite }) => {
      if (hostEl && host) hostEl.value = host;
      if (codeEl && code) codeEl.value = code;
      closeSheet();
      if (invite) {
        setStatusMsg("QR invite scanned ✓ Connecting…");
        void tryPair("", host || hostEl?.value || "ws://127.0.0.1:7842", { invite, forceCode: true });
        return;
      }
      setStatusMsg("QR paired ✓ Connecting…");
      connect?.();
    },
    onError: (msg) => {
      if (st) st.textContent = msg;
    },
  }).then((fn) => {
    stopScan = fn;
  });
  body?.querySelector("#qrClose")?.addEventListener("click", () => {
    stopScan();
    closeSheet();
  });
}

function openAppLockSheet() {
  const enabled = isAppLockEnabled();
  const body = openSheet(
    `<h3>🔒 App Lock &amp; Screen Privacy</h3>` +
      `<p class="hint">Current PIN lock: ${enabled ? "Enabled" : "Off"}</p>` +
      `<input id="alPin" type="password" inputmode="numeric" placeholder="Enter new PIN (empty to disable)" style="width:100%;margin:6px 0;box-sizing:border-box" />` +
      `<div style="display:flex;gap:6px;flex-wrap:wrap">` +
      `<button type="button" class="opt" id="alSave">Save PIN</button>` +
      `<button type="button" class="opt" id="alLockNow">Lock Now</button>` +
      `<button type="button" class="opt" id="alSecureOn">Enable FLAG_SECURE</button>` +
      `<button type="button" class="opt" id="alSecureOff">Disable FLAG_SECURE</button>` +
      `</div>` +
      `<button type="button" class="opt" id="alClose" style="margin-top:8px">Close</button>`,
  );
  body?.querySelector("#alSave")?.addEventListener("click", async () => {
    const pin = body.querySelector("#alPin")?.value || "";
    const on = await setAppLockPin(pin);
    setStatusMsg(on ? "App Lock PIN saved ✓" : "App Lock disabled");
    closeSheet();
  });
  body?.querySelector("#alLockNow")?.addEventListener("click", () => {
    closeSheet();
    showAppLockGate();
  });
  body?.querySelector("#alSecureOn")?.addEventListener("click", () => {
    void window.Capacitor?.Plugins?.IrisLink?.setSecureScreen?.({ enabled: true });
    setStatusMsg("Screen privacy (FLAG_SECURE) enabled ✓");
  });
  body?.querySelector("#alSecureOff")?.addEventListener("click", () => {
    void window.Capacitor?.Plugins?.IrisLink?.setSecureScreen?.({ enabled: false });
    setStatusMsg("Screen privacy disabled");
  });
  body?.querySelector("#alClose")?.addEventListener("click", () => closeSheet());
}

function openBotSecretsSheet() {
  const body = openSheet(botSecretsChooserHtml(cachedBots));
  body?.querySelectorAll("[data-bs-bot]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const m = botSecretsListMessage(btn.dataset.bsBot);
      if (m) ws?.send(JSON.stringify(m));
    }),
  );
}

function openBotMemorySheet() {
  const body = openSheet(botMemoryChooserHtml(cachedBots));
  body?.querySelectorAll("[data-bm-bot]").forEach((btn) =>
    btn.addEventListener("click", () => {
      const m = botMemoryListMessage(btn.dataset.bmBot);
      if (m) ws?.send(JSON.stringify(m));
    }),
  );
}

let lastUserProfile = null;
let wantUserProfileSheet = false;

function renderUserProfileSheet(profile) {
  showUserProfileSheet({
    profile,
    onSave: (patch) => {
      wantUserProfileSheet = true;
      ws?.send(JSON.stringify({ type: "user_profile_save", ...patch }));
    },
    onForget: (section, index) => {
      wantUserProfileSheet = true;
      ws?.send(JSON.stringify({ type: "user_profile_forget", section, index }));
    },
    onReset: () => {
      wantUserProfileSheet = true;
      ws?.send(JSON.stringify({ type: "user_profile_reset" }));
    },
  });
}

/** Settings' Test release confetti row: the same celebration a finished release plays, forced for this tap. */
function testReleaseCelebration() {
  celebrator.onRelease({
    repo: "edwardlthompson/iris",
    tag: `test-${Date.now()}`,
    outcome: "finished",
    force: true,
  });
}

function openUserProfileSheet() {
  wantUserProfileSheet = true;
  if (lastUserProfile) renderUserProfileSheet(lastUserProfile);
  ws?.send(JSON.stringify({ type: "user_profile_get" }));
}

let lastLiveFileRefreshAt = 0;

function openPalette() {
  openCommandPalette([
    {
      group: "Execution & Performance",
      label: "Planner / Executor models",
      desc: "Split planning and code-editing across separate models.",
      run: openPlannerExecutorSheet,
    },
    {
      group: "Execution & Performance",
      label: keepGoingLabel(keepGoingOn),
      desc: "Keep pushing through multi-step plans automatically. Can increase token spend.",
      run: () => ws?.send(JSON.stringify(keepGoingMessage(keepGoingOn))),
    },
    {
      group: "Execution & Performance",
      label: fastModeLabel(fastOn),
      desc: "Prefer faster, lower-latency responses over deeper reasoning.",
      run: () => ws?.send(JSON.stringify(fastModeMessage(fastOn))),
    },
    {
      group: "Execution & Performance",
      label: autoCommitLabel(autoCommitOn),
      desc: "Automatically commit verified edits after passing checks.",
      run: () => ws?.send(JSON.stringify(autoCommitMessage(autoCommitOn))),
    },
    {
      group: "Execution & Performance",
      label: "Custom Modes",
      desc: "Create or switch specialized system-prompt personas for coding.",
      run: () => ws?.send(JSON.stringify({ type: "custom_modes_list" })),
    },
    {
      group: "Execution & Performance",
      label: "Multi-Model Arena",
      desc: "Run your current prompt on two models side-by-side (uses 2x credits).",
      run: () => {
        const run = arenaRunMessage(promptEl.value);
        if (!run) { setStatusMsg("Type a prompt first, then open the arena."); return; }
        setStatusMsg("Asking two models…");
        ws?.send(JSON.stringify(run));
      },
    },
    {
      group: "Execution & Performance",
      label: "Reset Coding Tools to Defaults",
      desc: "Turn off Fast mode, Keep-going, Auto-commit, and Vim mode to restore balanced defaults.",
      run: () => {
        if (keepGoingOn) ws?.send(JSON.stringify(keepGoingMessage(true)));
        if (fastOn) ws?.send(JSON.stringify(fastModeMessage(true)));
        if (autoCommitOn) ws?.send(JSON.stringify(autoCommitMessage(true)));
        if (vimController?.isEnabled?.()) vimController.toggle();
        setStatusMsg("Coding tools reset to defaults ✓");
      },
    },
    {
      group: "Sessions & Recovery",
      label: "Step Checkpoints",
      desc: "Inspect or roll back to snapshots saved before file edits.",
      run: () => ws?.send(JSON.stringify({ type: "step_checkpoints_list" })),
    },
    {
      group: "Sessions & Recovery",
      label: "Resume Interrupted Run",
      desc: "Pick up an unfinished agent turn after a crash or disconnect.",
      run: () => ws?.send(JSON.stringify({ type: "inflight_runs_list" })),
    },
    {
      group: "Sessions & Recovery",
      label: "Team Task Board",
      desc: "View shared tasks across parallel coding subagents.",
      run: () => ws?.send(JSON.stringify({ type: "team_board_list" })),
    },
    {
      group: "Sessions & Recovery",
      label: "Subagent Threads",
      desc: "Inspect persisted parallel/background subagent outputs.",
      run: () => ws?.send(JSON.stringify({ type: "subagents_list" })),
    },
    {
      group: "Sessions & Recovery",
      label: "Goal Runs",
      desc: "Review active /goal rubric evaluations and budgets.",
      run: () => ws?.send(JSON.stringify({ type: "goal_run_list" })),
    },
    {
      group: "Workspace & Sharing",
      label: "Shell History",
      desc: "Browse commands run through the interactive shell tool.",
      run: () => ws?.send(JSON.stringify({ type: "shell_history" })),
    },
    {
      group: "Workspace & Sharing",
      label: "Git Worktrees",
      desc: "Inspect active git worktrees and prune stale entries.",
      run: () => ws?.send(JSON.stringify({ type: "worktrees_list" })),
    },
    {
      group: "Workspace & Sharing",
      label: "Workspace Packages",
      desc: "List monorepo packages and available test scripts.",
      run: () => ws?.send(JSON.stringify({ type: "workspace_packages" })),
    },
    {
      group: "Workspace & Sharing",
      label: "Active Loops",
      desc: "View or stop running /loop interval commands.",
      run: () => ws?.send(JSON.stringify({ type: "loop_list" })),
    },
    {
      group: "Diagnostics & Evals",
      label: "Execution Traces (OTel)",
      desc: "Inspect recent prompt/model/tool trace spans.",
      run: () => ws?.send(JSON.stringify({ type: "traces_list" })),
    },
    {
      group: "Diagnostics & Evals",
      label: "Eval Regressions",
      desc: "Compare model pass@1, latency, and average cost.",
      run: () => ws?.send(JSON.stringify({ type: "eval_regression_summary" })),
    },
    {
      group: "Diagnostics & Evals",
      label: "Statusline",
      desc: "Show branch, context %, daily spend, and active loops.",
      run: () => ws?.send(JSON.stringify({ type: "statusline_get" })),
    },
    {
      group: "Sessions & Recovery",
      label: "Search All Threads",
      desc: "Find earlier prompts and replies across coding sessions.",
      run: openThreadSearch,
    },
    {
      group: "Sessions & Recovery",
      label: "Side question (no interrupt)",
      desc: "Ask a quick side question without stopping the active coding run.",
      run: openSideQuestionSheet,
    },
    {
      group: "Workspace & Sharing",
      label: "Toggle Vim input mode",
      desc: "Enable Vim keybindings in the prompt box (Esc for NORMAL mode).",
      run: () => {
        const on = vimController?.toggle();
        setStatusMsg(on ? "Vim input mode enabled ✓ (Esc for NORMAL)" : "Vim input mode disabled");
      },
    },
    {
      group: "Workspace & Sharing",
      label: "Share live read-only link",
      desc: "Copy a read-only URL to watch this coding session live.",
      run: () => {
        const url = `${window.location.href.split("#")[0]}#watch=${encodeURIComponent(activeChatId || "main")}`;
        void navigator.clipboard?.writeText(url);
        setStatusMsg("Live read-only session link copied ✓");
      },
    },
    {
      group: "Workspace & Sharing",
      label: "Voice Coding Mode",
      desc: "Toggle hands-free voice coding with barge-in and spoken allow/deny/stop.",
      run: () => {
        if (!window._irisVoiceLoop) {
          window._irisVoiceLoop = createVoiceCodingLoop({
            onPrompt: (txt) => sendPrompt(txt),
            onSafetyCommand: (cmd) => {
              if (cmd === "stop") ws?.send(JSON.stringify({ type: "stop" }));
              else if (cmd === "allow") document.querySelector("#actionBar .primary")?.click();
              else if (cmd === "deny") document.querySelector("#actionBar button:not(.primary)")?.click();
            },
            onStatus: (s) => setStatusMsg(s),
          });
        }
        if (window._irisVoiceLoop.isActive()) window._irisVoiceLoop.stop();
        else window._irisVoiceLoop.start();
      },
    },
    {
      group: "Workspace & Sharing",
      label: "Export chat transcript (.md)",
      desc: "Download the current coding conversation as a Markdown file.",
      run: exportCodingTranscript,
    },
  ]);
}
document.getElementById("paletteBtn")?.addEventListener("click", openPalette);
document.addEventListener("keydown", (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
    ev.preventDefault();
    openPalette();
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
  const rewindCpBtn = ev.target?.closest?.("[data-rewind-cp]");
  if (rewindCpBtn) {
    ev.stopPropagation();
    const id = rewindCpBtn.getAttribute("data-rewind-cp");
    if (id && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "rewind", id }));
      const msgEl = rewindCpBtn.closest(".msg");
      let cur = msgEl?.nextElementSibling;
      while (cur) {
        if (cur.classList?.contains("msg")) cur.style.opacity = "0.5";
        cur = cur.nextElementSibling;
      }
      rewindCpBtn.textContent = "↺ Rewound";
      setStatusMsg("Rewound files & marked chat from here ✓");
    }
    return;
  }
  if (ev.target?.closest?.("#sheet [data-turn-close]")) {
    ev.stopPropagation();
    closeSheet();
    return;
  }
  const turnUndoBtn = ev.target?.closest?.("[data-turn-undo], [data-turn-checkpoint]");
  if (turnUndoBtn) {
    ev.stopPropagation();
    undoThisTurn(
      turnUndoBtn.getAttribute("data-turn-undo") || "",
      turnUndoBtn.getAttribute("data-turn-checkpoint") || "",
    );
    return;
  }
  const turnDiffBtn = ev.target?.closest?.("[data-turn-diff]");
  if (turnDiffBtn) {
    ev.stopPropagation();
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "diff_review" }));
    return;
  }
  const turnCheckpointsBtn = ev.target?.closest?.("[data-turn-checkpoints]");
  if (turnCheckpointsBtn) {
    ev.stopPropagation();
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "step_checkpoints_list" }));
    return;
  }
  // "Run the last prompt again" in the turn options menu.
  if (ev.target?.closest?.("#sheet [data-turn-regen]")) {
    ev.stopPropagation();
    closeSheet();
    runLastPromptAgain();
    return;
  }
  // "Run on a stronger model" in the turn options menu.
  if (ev.target?.closest?.("#sheet [data-escalate]")) {
    ev.stopPropagation();
    closeSheet();
    runOnStrongerModel();
    return;
  }
  const overruleBtn = ev.target?.closest?.("[data-overrule-decision]");
  if (overruleBtn) {
    ev.stopPropagation();
    const decisionId = overruleBtn.getAttribute("data-overrule-decision");
    const newChoice = overruleBtn.getAttribute("data-overrule-choice") || "";
    let originalPrompt = "";
    let cur = overruleBtn.closest(".msg")?.previousElementSibling;
    while (cur) {
      if (cur.classList?.contains("human")) {
        originalPrompt = cur.dataset?.rawBody || "";
        break;
      }
      cur = cur.previousElementSibling;
    }
    if (decisionId && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "overrule_decision", decisionId, newChoice, originalPrompt }));
      setStatusMsg(`Overruling Turbo choice → ${newChoice}…`);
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
    if (followBtn.closest("#sheet")) closeSheet();
    if (text && promptEl) {
      promptEl.value = text;
      document.getElementById("send")?.click();
    }
    return;
  }
  const editForkBtn = ev.target?.closest?.("[data-edit-fork]");
  if (editForkBtn) {
    ev.stopPropagation();
    const raw = editForkBtn.closest(".msg")?.dataset?.rawBody || "";
    if (promptEl) {
      promptEl.value = raw;
      promptEl.focus();
      setStatusMsg("Loaded prompt for edit/fork.");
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
    const hunkId = revertBtn.getAttribute("data-hunk-id");
    if (path && ws?.readyState === WebSocket.OPEN) {
      if (hunkId) ws.send(JSON.stringify({ type: "diff_revert_hunk", path, id: hunkId }));
      else ws.send(JSON.stringify({ type: "diff_revert_file", path }));
      revertBtn.textContent = "Reverted";
      setStatusMsg(`Reverting ${hunkId ? `hunk ${hunkId} in ` : ""}${path}…`);
    }
  }
});

syncLiveModeUi();
startKeepAwake();
globalThis.__IRIS_PHONE_BOOT__ = true;
paintOpenFiles();
attachComposerAutocomplete(promptEl);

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
if (/[#?&]bot=/.test(window.location.href)) {
  if (botsTab.importSharedLink(window.location.href)) {
    document.getElementById("tabBots")?.click();
  }
}

// A-115: @file mentions autocomplete in the coding composer
(() => {
  if (!promptEl) return;
  let pop = null;
  const hide = () => {
    if (pop) {
      pop.remove();
      pop = null;
    }
  };
  promptEl.addEventListener("input", () => {
    const pos = promptEl.selectionStart ?? promptEl.value.length;
    const before = promptEl.value.slice(0, pos);
    const m = before.match(/(?:^|\s)@([^\s@]*)$/);
    if (!m || !Array.isArray(fileInventory) || !fileInventory.length) {
      hide();
      return;
    }
    const q = m[1].toLowerCase();
    const hits = fileInventory
      .filter((f) => !q || String(f).toLowerCase().includes(q))
      .slice(0, 8);
    if (!hits.length) {
      hide();
      return;
    }
    if (!pop) {
      pop = document.createElement("div");
      pop.id = "atFilePop";
      pop.style.cssText =
        "position:relative;margin-bottom:6px;padding:6px;border:1px solid var(--border,#334);border-radius:8px;background:var(--card,#141820);display:flex;flex-wrap:wrap;gap:4px";
      promptEl.parentElement?.insertBefore(pop, promptEl);
    }
    pop.innerHTML = hits
      .map(
        (f) =>
          `<button type="button" class="smBtn ghost" data-at-file="${String(f).replace(/"/g, "&quot;")}">@${f}</button>`,
      )
      .join("");
    pop.querySelectorAll("[data-at-file]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const chosen = btn.getAttribute("data-at-file");
        const start = pos - m[1].length - 1;
        promptEl.value = `${promptEl.value.slice(0, start)}@${chosen} ${promptEl.value.slice(pos)}`;
        hide();
        promptEl.focus();
      }),
    );
  });
  promptEl.addEventListener("blur", () => setTimeout(hide, 180));
})();

function openQuickCaptureSheet() {
  const body = openSheet(
    `<h3>⚡ Quick Capture</h3>` +
      `<textarea id="qcText" class="uxInput" rows="4" placeholder="Paste clipboard text, prompt, or note…"></textarea>` +
      `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">` +
      `<button type="button" class="opt" id="qcClip">📋 Read Clipboard</button>` +
      `<button type="button" class="opt" id="qcToCode">→ Insert in Code Chat</button>` +
      `<button type="button" class="opt" id="qcClose">Close</button></div>`,
  );
  body?.querySelector("#qcClose")?.addEventListener("click", () => closeSheet());
  body?.querySelector("#qcClip")?.addEventListener("click", async () => {
    const txt = await navigator.clipboard?.readText?.().catch(() => "");
    const ta = body.querySelector("#qcText");
    if (ta && txt) ta.value = txt;
  });
  body?.querySelector("#qcToCode")?.addEventListener("click", () => {
    const txt = body.querySelector("#qcText")?.value?.trim();
    if (txt && promptEl) {
      promptEl.value = txt;
      document.getElementById("tabChat")?.click();
      promptEl.focus();
    }
    closeSheet();
  });
}

if (typeof window.__TAURI__?.event?.listen === "function") {
  void window.__TAURI__.event.listen("iris-quick-capture", () => openQuickCaptureSheet());
  void window.__TAURI__.event.listen("iris-deep-link", (ev) => {
    const url = String(ev?.payload || "");
    if (url.includes("bot")) {
      if (!botsTab.importSharedLink(url)) {
        const m = url.match(/iris:\/\/bot\/([a-zA-Z0-9_-]+)/);
        if (m) botsTab.selectBot(m[1]);
      }
      document.getElementById("tabBots")?.click();
    } else {
      const m = url.match(/iris:\/\/chat\/([a-zA-Z0-9_-]+)/);
      if (m) openChatFromSearch(m[1]);
    }
  });
}
