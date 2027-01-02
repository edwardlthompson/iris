import type { WebSocket } from "ws";
import { CI_MONITORING_POLICY } from "./pool-agent-intel.js";
import { ReadMarkSchema } from "@iris/protocol";
import { applyHostReadMark, loadHostReadState } from "./read-state.js";
import { listBotWorkspaceAndDocs } from "./bot-files.js";
import { respondSpake2Server, verifySpake2Client, type Spake2ServerState } from "./spake2-pair.js";
import { createLogger } from "./logger.js";
import { emitProducerEvent } from "./feed/feed-producers.js";
import { formatCrossBotFeedContext } from "./feed/feed-context.js";
import { readFeedEvents } from "./feed/feed-log.js";
import { feedPage, unreadFeedCount } from "./feed/feed-read.js";
import { buildTurnNextActions } from "./next-actions.js";
import { SttDaemonManager } from "./stt-server.js";
import { createDefaultCleanupLlm, polishTranscript } from "./stt-cleanup.js";
import {
  dispatchFeedQuickAction,
  handleFeedComment,
  type FeedQuickAction,
} from "./feed/feed-actions.js";
import { LedgerRowSchema, listLedgerRows, newLedgerId, saveLedgerRow } from "./ledger.js";
import { runLedgerAudit } from "./ledger-audit.js";
import { deleteLedgerRowWithCascade, validateLedgerTransition } from "./ledger-rules.js";
import { killTree } from "@iris/adapter-acp";
import {
  checkVeniceStackStatus,
  fetchVeniceLiveInventory,
  runVeniceAutomatedSetup,
} from "./venice-featured.js";
import { getLiveAaCategoryLadders } from "./benchmark-ladder.js";
import { readLadderSnapshot } from "./benchmark-snapshot.js";
import { smartTriagePrompt } from "./smart-triage.js";
import { queryCostLeaderboard, recordCostEntry, turnCostEntries } from "./cost-ledger.js";
import { applySelfBenchToLadders } from "./self-bench.js";
import { summarizeBotHealth } from "./bot-health.js";
import { getTurnSnapshot, listTurnSnapshots, revertTurnSnapshot } from "./turn-snapshot.js";
import { startHeartbeatLoop } from "./heartbeat.js";
import { setNodeActionBroadcaster, settleNodeAction } from "./node-actions.js";
import { cdpAgentBusy, cdpBusyWindows, focusEditorTab, listEditorTabs } from "@iris/adapter-cursor";
import { focusAntigravityEditor, listAntigravityEditors } from "@iris/adapter-antigravity";
import {
  ClaudeSession,
  clearClaudeStatusCache,
  createCliClaudeRuntime,
  interruptActiveClaude,
  onAgentEvent,
  reauthClaudeCli,
} from "@iris/adapter-claude";
import { runClaudeTurn, steerClaudeTurn } from "./claude-turn.js";
import { splitTurns } from "./chat-turns.js";
import { editorFocusReply } from "./editor-focus.js";
import { actionForCliTimeout, mayFailOver, refusedBeforeRun } from "./leg-failover.js";
import { creditHoldNotes, creditHolds, holdForCredits, holdUntil } from "./credit-memory.js";
import { holdNote } from "./quota-holds.js";
import { cardBusy } from "./busy-state.js";
import { describeNoLeg } from "./no-leg-detail.js";
import { planQuotaSwitch, planQuotaSwitchFromError, type QuotaSwitch } from "./quota-switch.js";
import { runCliPrompt } from "./cli-leg-prompt.js";
import {
  listBenchPacks,
  readLatestBenchReport,
  runBenchSuite,
  type BenchLeg,
  type BenchPackId,
} from "./supervisor/evals/bench/index.js";

let benchRunning = false;
import { withReplyStyle } from "./reply-style.js";
import { createCliSessionStore } from "./cli-sessions.js";
import { branchAtMessageId, branchCaps, planBranch } from "./branch-chat.js";
import {
  createImageService,
  defaultCloudImageEngines,
  type ImageMessage,
} from "./image-service.js";
import { CLI_LEG_LABELS, resolveCliSpec } from "./cli-leg-registry.js";
import { isLegKeyEnv } from "./leg-key-envs.js";
import {
  cliLegReadiness,
  cliStatusReader,
  invalidateCliReadiness,
  reauthCliLeg,
  setCliLimitSource,
  setCliUsageReader,
} from "./cli-leg-shared.js";
import { createCliUsageStore } from "./cli-usage-store.js";
import {
  addMediaRecipient,
  mediaKeyDeviceIds,
  removeMediaRecipientsFor,
} from "./media-recipients.js";
import { limitFromTurn, normalizeCliUsage } from "./cli-usage.js";
import { rememberLegContext } from "./cli-leg-context.js";
import { hasActiveCliRun, stopCliRuns, trackCliRun } from "./cli-active-run.js";
import { narratedRuntime, turnRecord } from "./claude-record.js";
import { createCliRunRegistry, reapStaleCliRuns } from "./cli-run-registry.js";
import { listProcessLines } from "./process-table.js";
import { cliConfigFor, type CliLegId } from "./cli-leg-specs.js";
import { DEFAULT_APPROVAL_LEVEL, parseApprovalLevel } from "./approval-ladder.js";
import { createCliInstaller } from "./cli-install-handler.js";
import { buildUiBundle, computeUiManifest, resolvePhoneWwwDir } from "./ui-ota.js";
import { createInstallRuntime } from "./cli-install-runtime.js";
import { CLI_CATALOG, type CliToolId } from "./cli-setup-catalog.js";

/** Most recent stream steps sent with each live-feed poll. */
const LIVE_STREAM_MAX = 200;
import { ClaudeRunError, claudeFailureText } from "./claude-failure.js";
import type { PairingService } from "./pairing.js";
import { fastInitialUsage, probeOllamaModels, snapshotLegs } from "./legs.js";
import { keyLegReauthOutcome } from "./leg-auth-state.js";
import { readVeniceKey } from "./venice-key.js";
import {
  clearGithubToken,
  probeGithubAuth,
  saveGithubToken,
  startGhWebLogin,
} from "./github-auth.js";
import { keyedTtlSingleFlight, ttlSingleFlight } from "./ttl-single-flight.js";
import {
  gateLegModels,
  isDisconnectableLeg,
  isLegDisconnected,
  setLegDisconnected,
} from "./leg-disconnect.js";
import { buildRunnerTally } from "./run-tally.js";
import { planEscalation, type LastRun } from "./escalate.js";
import { climbHandoff, shouldClimb } from "./pool-climb-handoff.js";
import { routePrompt } from "./route-prompt.js";
import { repoVerifyCommands } from "./prompt-shape/repo-checks.js";
import { sentAsStep } from "./sent-as.js";
import { repoCommandFiles, resolveSlashPrompt, skillSlashPrompt } from "./slash-prompt.js";
import { commandList } from "./slash-commands.js";
import { BUILTIN_SLASH_ALIASES, translateSlashHabit } from "./slash-translator.js";
import { applyWorkspaceImport, scanWorkspaceImport } from "./workspace-import.js";
import { runCostReplay } from "./cost-replay.js";
import { fetchDevPreview, probeDevPorts } from "./dev-preview.js";
import { anyRepoTurnBusy, repoTurnBusy, repoTurnEnded, repoTurnStarted } from "./repo-turns.js";
import { liveStreamRuns } from "./live-runs.js";
import { jsonObject, readStateFile } from "./state-file.js";
import { legFilter, pinnedLeg } from "./leg-scope.js";
import { withHostErrorReply } from "./host-error.js";
import {
  fallbackOrder,
  ladderInventory,
  levelIndex,
  type LadderModel,
  type Quota,
} from "./model-ladder.js";
import {
  atOrRicherThan,
  isEditRun,
  notCheaperThan,
  strictEditRungsOn,
} from "./pool-guard-intent.js";
import { CloudChatPaths, isCodingCategory, lockCloudRoute } from "./cloud-route.js";
import { rememberCloudCap, setScheduledCloudSource } from "./cloud-schedule.js";
import {
  applyOfflineCloudTurns,
  readSyncedCloudKeys,
  type OfflineCloudTurn,
} from "./cloud-sync.js";
import {
  applyUserProfileUpdate,
  emptyUserProfile,
  formatUserProfilePrompt,
  learnFromUserMessage,
  listUserProfiles,
  readEncryptedUserProfile,
  saveEncryptedUserProfile,
} from "./user-profile.js";
import {
  CLOUD_CODING_LABEL,
  buildCloudCodingAdapter,
  cloudCodingReply,
  codingVendorFor,
  deleteCloudPluginKey,
  githubRepoUrlOf,
  interruptActiveCloudCoding,
  listCloudPlugins,
  originOf,
  readCloudCodingConfig,
  runCloudCoding,
  saveCloudPluginKey,
} from "./cloud-coding.js";
import { cloudRemainingUsd } from "./pool-spend-day.js";
import { setBotLadderSource } from "./bot-cli-fallback.js";
import { aaScoresFor } from "./aa-order.js";
import { statusReply } from "./status-reply.js";
import { repoSignalsFrom } from "./repo-signals.js";
import {
  insertAfter,
  parseDisabledTiers,
  parseTier,
  shiftRung,
  shiftTier,
  type Tier,
} from "./tier-shift.js";
import { rungFailoverOrder } from "./ladder-plan.js";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import {
  PHONE_APPROVAL_TIMEOUT_MS,
  requestPhoneApproval,
  requestTimedPhoneApproval,
  settleApproval,
  denyAllPending,
  BOT_APPROVAL_TIMEOUT_MS,
} from "./approvals.js";
import {
  cleanLabel,
  deviceIdOf,
  deviceTokenOk,
  issueDeviceToken,
  listDeviceRecords,
  matchDeviceProof,
  removeDeviceRecord,
  touchDevice,
} from "./devices.js";
import { createPairCodeStore, type PairCodeCheck, type PairCodeStore } from "./pair-code.js";
import { APPROVAL_TTL_MS, createPendingApprovals } from "./pending-approvals.js";
import {
  admitPendingSocket,
  clientAddress,
  createPairLimiter,
  isPcConnection,
  NEW_DEVICES_PER_HOUR,
  createFailureLimiter,
  createPendingGate,
  legacyPlainPairAllowed,
  viaTunnel,
  type ConnInfo,
} from "./control-auth.js";
import type { RemoteAccess } from "./remote-access.js";
import type { ReleaseWatchSwitch } from "./release-watch-switch.js";
import type { GistPublisher } from "./tunnel-publish.js";
import { newChallenge, openText, sessionKeyFor } from "@iris/relay-core";
import { sendJson, setSessionKey, sessionKeyOf } from "./control-channel.js";
import { setupLeg } from "./leg-setup.js";
import {
  clearNewChat,
  markNewChat,
  readNewChatSince,
  readRepoChatState,
  recordedReply,
  rememberTurn,
  rememberUserPrompt,
  saveRepoChatState,
  withHandoff,
} from "./thread-handoff.js";
import { replyHitTokenLimit, type TokenHandoff } from "./token-handoff.js";
import { publishTurnNotice } from "./turn-notice.js";
import { readHarnessScores } from "./self-bench.js";
import {
  dispatchChannelAlert,
  readChannelConfig,
  saveChannelConfig,
  type ChannelBridgeConfig,
} from "./channel-bridge.js";
import { readAutonomyFiles, saveAutonomyFile } from "./autonomy-files.js";
import {
  deleteSkillPackage,
  discoverSkills,
  formatSkillsPrompt,
  saveSkillPackage,
} from "./skill-loader.js";
import { ensureStarterSkills } from "./starter-skills.js";
import { readPrefs, savePrefs } from "./prefs.js";
import { manualSourceOrderFrom } from "./route-source.js";
import { handleRulesMessage } from "./control-rules.js";
import { handleToolQueryMessage } from "./control-tools.js";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import { computeContextBreakdown } from "./context-breakdown.js";
import { createGoalRun } from "./goal-loop.js";
import { countOpenAgentRows, isBuildPlanRequest } from "./pool-build-plan.js";
import {
  formatStatusline,
  listLoopJobs,
  parseLoopIntervalMs,
  startLoopJob,
} from "./loop-scheduler.js";
import { autoCommitVerifiedEdit } from "./pool-atomic.js";
import { setSharedImageService } from "./documents/generate-image-tool.js";
import { lockedRepo, setLockedRepo } from "./workspace-lock.js";
import { resolveCatalogRepo } from "./cross-repo.js";
import {
  cloneGithubRepo,
  createAndCloneRepo,
  listLocalRepoRows,
  listRepoCatalog,
} from "./repo-catalog.js";
import { formatSweepReply, sweepRepos } from "./repo-sweep.js";
import {
  listChanges,
  listRepoFiles,
  lockPath,
  readDiff,
  readNamedFile,
  searchRepoFiles,
} from "./workspace-file.js";
import { readFilesRefresh } from "./files-refresh.js";
import { openRouterPrivacyFrom } from "./pool-privacy.js";
import {
  compactPoolSession,
  getCurrentPoolDayPaths,
  getCurrentPoolDaySpendUsd,
  recordSpend,
  getCurrentPoolSpendUsd,
  interruptActivePool,
  probePoolStatus,
  readPoolConfig,
  runPoolTurn,
  steerPoolTurn,
} from "./pool-runtime.js";
import { getBudgetSummary, readBudgetConfig, saveBudgetConfig } from "./budget-guard.js";
import { resolveBrowserTakeover } from "./pool-browser.js";
import { runAdversarialReview } from "./pool-best-of-n.js";
import { exportReplyArtifact, type ExportFormat } from "./artifact-export.js";
import { normalizePmModeChoice, shouldAutoEnablePm } from "./pm-auto.js";
import { killShellSession, listShellSessionRows } from "./pool-shells.js";
import { indexRagFolder, indexRagText, queryRag, synthesizeAudioBriefing } from "./rag-store.js";
import { detectTailscaleMesh, sendWakeOnLan } from "./mesh-wol.js";
import { listRunHistory, parseNaturalSchedule } from "./schedule-nl.js";
import {
  executeWorkflowGraph,
  listWorkflows,
  recordArenaVote,
  saveWorkflow,
  type WorkflowGraph,
} from "./arena-workflow.js";
import {
  BOT_TEMPLATES,
  buildDeepResearchPlan,
  exportAuditLog,
  listIrisPlugins,
  packageIrisPlugin,
} from "./p2-platform.js";
import { buildStudioPromptAndSize, validateComfyWorkflowJson } from "./image-studio.js";
import { undoLastIrisCommit } from "./pool-atomic.js";
import { parseAttachmentPayload } from "./attachment-parser.js";
import { cliMediaFromPrompt } from "./cli-media.js";
import {
  attachedImagesNote,
  chatAttachmentDir,
  saveChatImages,
  skippedImagesNote,
  withImageTag,
} from "./chat-attachments.js";
import { runConnectionDoctor, runFocusedSearch, type SearchFocus } from "./p2-schedule-ops.js";
import {
  createSharedSession,
  listCustomModes,
  saveCustomMode,
  type CustomCodeMode,
} from "./p2-session-modes.js";
import {
  buildCreativeUpscalePayload,
  buildVideoMotionConfig,
  detectTypographyRoute,
  enhanceImagePrompt,
  searchCivitaiModels,
} from "./image-studio-pro.js";
import {
  findBetterLocalModelUpgrade,
  installLocalModel,
  listFeasibleLocalModels,
  uninstallLocalModel,
} from "./local-llm-catalog.js";
import { cancelLocalInstall } from "./local-llm-install.js";
import { aaLocalModels, aaLocalRowsFromSnapshot } from "./aa-local-models.js";
import { fetchHfScores } from "./hf-scores.js";
import { readSelectedLlamacppModel, uninstallSelectedLlamacppModel } from "./llamacpp-install.js";
import {
  rememberInstallRefs,
  resolveInstallRef,
  resolveInstallSource,
} from "./local-install-refs.js";
import { rankedEngines, speechUrl } from "./voice-engines.js";
import {
  installVoiceEngine,
  startVoiceServer,
  stopVoiceServer,
  voiceEngineStatus,
} from "./voice-install.js";
import { defaultRunner, probeHardware } from "./image-hardware.js";
import {
  flushMorningDigest,
  isQuietHours,
  queueDigestItem,
  readDigestQueue,
} from "./quiet-digest.js";
import { createCheckpoint, listCheckpoints, rewindToCheckpoint } from "./checkpoints.js";
import { phoneErrorEntry, recordError } from "./error-log.js";
import {
  isFailureStopReason,
  latestFailureFile,
  promptFailureLogFile,
  readRecentPromptFailures,
  recordPromptFailure,
} from "./prompt-failure-log.js";
import { appendRepoMemory, readRepoMemory } from "./repo-memory.js";
import { getRepoHunks, revertRepoHunk } from "./diff-hunks.js";
import { commitRepoChanges, getRepoDiffSummary, revertRepoFile } from "./diff-review.js";
import {
  botApproval,
  deleteBot,
  deleteSchedule,
  listBots,
  listSchedules,
  muteSchedule,
  saveBot,
  saveSchedule,
  snoozeSchedule,
} from "./bots-schedules.js";
import { executeSchedule, resumeHeldSchedule, startScheduleLoop } from "./schedule-runner.js";
import {
  deleteRoutine,
  latestFreshBriefingSpeech,
  listRoutines,
  saveRoutine,
  type RoutineTrigger,
} from "./triggers/routines.js";
import { onCiFinished } from "./triggers/ci-alerts.js";
import { alertGateAllows, readAlertGate, setAlertMuted, setAlertSnooze } from "./alert-gate.js";
import { onDeployProposal } from "./triggers/deploy-watch.js";
import { onScanProposal } from "./triggers/security-scan-schedule.js";
import { startInboundListenerIfEnabled } from "./inbound-listener.js";
import { routineRunner, startRoutineLoop } from "./triggers/production.js";
import { asksForDepth, rankVeniceBotModels } from "./bot-router.js";
import {
  appendBotThread,
  noteScheduleRunStarted,
  clearBotThread,
  readBotThread,
  summarizeBotUsage,
} from "./bot-threads.js";

const botsWithUsage = () =>
  listBots().map((b) => ({
    ...b,
    usage: summarizeBotUsage(b.id),
    health: summarizeBotHealth(readBotThread(b.id, 200)),
  }));
import {
  liveReplySender,
  recordPeerAnswer,
  runBotTurn,
  type BotApprovalRequest,
  type LiveBotReply,
} from "./bot-run.js";
import { newBotCallBudget } from "./bot-peers.js";
import { readBotDocument } from "./documents/serve.js";
import { appendStepsToBuildPlan } from "./plan-mode.js";
import { appendGroupMessage, listBotGroups, readGroupMessages } from "./bot-groups.js";
import { generateAudioClip } from "./audio-gen.js";
import { handleBotExtraMessage, type ExtraBotMsg } from "./control-bot-extras.js";
import {
  canDeviceAccessBot,
  canDevicePerform,
  filterBotsForDevice,
  getDeviceScope,
  isBotGuest,
  isExplicitAdmin,
  listDeviceScopes,
  removeDeviceScope,
  setDeviceScope,
  type DeviceRole,
} from "./device-scopes.js";
import {
  consumePairInvite,
  createPairInvite,
  listActiveInvites,
  revokePairInvite,
} from "./pair-invites.js";
import { handleKitchenMessage, type KitchenMsg } from "./control-kitchen.js";
import { kitchenPromptSummary } from "./kitchen-store.js";
import { ReadyStateTracker } from "./ready-notify.js";
import { loadEncryptedLegKeys } from "./os-keychain.js";
import { handleCodeIntelMessage } from "./control-code-intel.js";
import {
  applySandboxPatch,
  discardSandboxPatch,
  normalizeChatMode,
  prepareModePrompt,
  saveSandboxPatch,
} from "./chat-modes.js";
import { withTempWorktree } from "./pool-worktree.js";
import {
  antigravityBrainBusy,
  latestAntigravityActivity,
  latestAntigravityTurnMeta,
} from "./sources-antigravity.js";
import { liveFeedHead, liveFeedSince, readLiveEditSnapshot } from "./live-edit.js";
import { legReplyEvent } from "./leg-reply.js";
import {
  beginStreamTurn,
  endLegTurn,
  endStreamTurn,
  recentStreamTurns,
  recordLegStep,
  recordStreamEvent,
  type TaggedEvent,
} from "./stream-history.js";
import { readClaudeSessions, startClaudeActivityWatch } from "./claude-activity.js";
import { startPermissionWatch } from "./permission-bridge.js";
import { recordPairTiming } from "./pair-timing.js";
import { fmtTime, listAllHistory, loadChatView } from "./unified-chat.js";
import { irisHome } from "./iris-home.js";

export type ControlDeps = {
  pairing: PairingService;
  fingerprint: string;
  /** The host's current transport rungs, sent on pairing so the phone can refresh its ladder. */
  rungs?: () => unknown[];
  /** Where the paired-device list, the prefs and the CLI sessions are kept. Unset: the files under ~/.iris. */
  stateDir?: string;
  /** Accept the legacy plaintext token pairing. Unset: IRIS_LEGACY_PLAINTEXT_PAIR=1 decides. */
  legacyPlainPair?: boolean;
  /** Reads the legs, models and usage. Unset: the real snapshot. Tests pass a stub. */
  snapshotLegs?: typeof snapshotLegs;
  /** Loads the live AA ladders for the routing plan. Unset: the real loader. Tests pass a stub, so no request goes out. */
  liveLadders?: typeof getLiveAaCategoryLadders;
  /** Remote access (the Cloudflare quick tunnel): its status, and the switch the phone sends. Unset: not offered. */
  remoteAccess?: Pick<RemoteAccess, "status" | "set">;
  /** The release watch switch the phone sends. Unset: not offered. */
  releaseWatch?: Pick<ReleaseWatchSwitch, "status" | "set">;
  /** The gist that holds the sealed tunnel addresses. A new pairing republishes so the phone gets its own file. */
  remotePublisher?: Pick<GistPublisher, "gistId" | "refresh">;
  /** Called once a phone has paired and been sent its pairing reply. Release events are sent from here. */
  onPhonePaired?: (ws: WebSocket) => void;
  /** Restarts this host: starts the restart helper and stops. Unset: the phone's restart request is refused. */
  hostRestart?: () => void;
  /** The six-digit codes a new phone gives. Unset: a code that is the host fingerprint and is never replaced (tests and older callers). */
  pairCodes?: PairCodeStore;
  /** Whether a new phone waits for the PC's Allow before it is paired. Unset: on. A test that is not about approval turns it off. */
  requireApproval?: boolean;
};

/** The image router knows three presets. Free/Auto/Manual fall back to balanced or savings. Old names map to their new tier. */
function imagePreset(value: unknown): "savings" | "balanced" | "expensive" {
  const t = parseTier(value);
  return t === "free" ? "savings" : (t ?? "balanced");
}

function stateFile(dir: string | undefined, name: string): string | undefined {
  return dir ? join(dir, name) : undefined;
}

/**
 * The image folder: kept beside the other host files, and the start-up probe writes to it as well.
 * Without a state folder it follows IRIS_HOME, as the other host files do, else ~/.iris.
 */
export function imageHostDir(stateDir: string | undefined): string {
  return join(stateDir || process.env.IRIS_HOME || join(homedir(), ".iris"), "images-host");
}

type InMsg =
  | { type: "pair"; code?: string; token?: string; proof?: string; invite?: string; label?: string }
  | { type: "devices_list" }
  | { type: "device_disconnect"; id?: string }
  | { type: "device_remove"; id?: string }
  | { type: "pair_decide"; id?: string; allow?: boolean }
  | { type: "pair_code_new" }
  | {
      type: "pair_invite_create";
      role?: DeviceRole;
      allowedBotIds?: string[];
      label?: string;
      ttlMs?: number;
    }
  | { type: "pair_invite_revoke"; id?: string }
  | { type: "pair_spake2"; shareP?: string; confirmP?: string }
  | KitchenMsg
  | { type: "status" }
  | { type: "client_error"; message?: string; stack?: string; where?: string; kind?: string }
  | { type: "ping" }
  | { type: "prompt_failures_get"; limit?: number }
  | { type: "stream_history"; limit?: number }
  | { type: "chat"; id?: string }
  | { type: "history"; leg?: string }
  | { type: "editors"; leg?: string; query?: string }
  | { type: "editor_focus"; name: string; leg?: string }
  | { type: "cli_status" }
  | { type: "bench_list" }
  | {
      type: "bench_run";
      leg?: string;
      legs?: string[];
      packs?: string[];
      quick?: boolean;
      limitPerPack?: number;
      localModel?: string;
      veniceModel?: string;
    }
  | { type: "venice_status" }
  | { type: "venice_setup"; apiKey?: string }
  | { type: "github_auth_status"; fresh?: boolean }
  | { type: "github_auth_save_token"; token?: string }
  | { type: "github_auth_gh_login" }
  | { type: "github_auth_logout" }
  | { type: "save_leg_key"; envVar?: string; apiKey?: string }
  | { type: "logout_leg"; leg?: string; envVar?: string }
  | { type: "leg_disconnect"; leg?: string }
  | { type: "leg_connect"; leg?: string }
  | { type: "stop" }
  | { type: "browser_resume" }
  | { type: "export_reply"; format: ExportFormat; title?: string; content: string; svg?: string }
  | { type: "tasks_list" }
  | { type: "task_kill"; id: string }
  | { type: "rag_index"; path?: string; source?: string; content?: string }
  | { type: "rag_query"; query: string; topK?: number }
  | { type: "audio_briefing"; title?: string; summary: string; renderAudio?: boolean }
  | { type: "mesh_status" }
  | { type: "wake_on_lan"; mac: string; broadcastIp?: string; port?: number }
  | { type: "schedule_parse"; phrase: string; timezone?: string }
  | { type: "schedule_history"; botId?: string }
  | { type: "arena_vote"; winnerModel: string; loserModel: string; taskType?: string }
  | { type: "workflow_list" }
  | { type: "workflow_save"; graph: WorkflowGraph }
  | { type: "workflow_run"; id: string }
  | { type: "audit_export"; format: "csv" | "json" }
  | { type: "bot_templates_get" }
  | { type: "deep_research_plan"; topic: string }
  | { type: "plugin_package"; name: string; files?: Record<string, string> }
  | { type: "workflow_import_comfy"; raw: string }
  | { type: "studio_resolve_prompt"; prompt: string; params?: Record<string, unknown> }
  | { type: "attachment_upload"; fileName: string; dataBase64: string; mime?: string }
  | { type: "connection_doctor" }
  | { type: "focus_search"; query: string; focus: SearchFocus }
  | { type: "custom_modes_list" }
  | { type: "custom_mode_save"; mode: CustomCodeMode }
  | { type: "session_share"; chatId: string; title: string; items: unknown[] }
  | {
      type: "studio_pro_action";
      action: string;
      prompt?: string;
      styleId?: string;
      query?: string;
      types?: "Checkpoint" | "LORA";
    }
  | { type: "adversarial_review"; authorModel?: string; diff?: string }
  | { type: "rewind"; id?: string }
  | { type: "diff_review" }
  | { type: "diff_revert_file"; path: string }
  | { type: "diff_commit"; message: string }
  | { type: "diff_hunks" }
  | { type: "diff_revert_hunk"; path: string; id: string }
  | { type: "bots_list" }
  | {
      type: "bot_save";
      id?: string;
      name: string;
      systemPrompt: string;
      model?: string;
      mode?: "chat" | "repo";
      repoScope?: "locked" | "all";
      repoName?: string;
      profile?: "research" | "analyst" | "repo_watcher" | "full";
      webSearch?: boolean;
    }
  | { type: "local_models_list" }
  | { type: "local_model_install"; modelId: string }
  | { type: "local_model_uninstall"; modelId: string }
  | { type: "local_model_cancel"; modelId: string }
  | { type: "voice_engines_list" }
  | { type: "voice_install"; engineId: string }
  | { type: "voice_start"; engineId: string }
  | { type: "voice_stop"; engineId: string }
  | {
      type: "audio_generate";
      mode: string;
      prompt: string;
      durationSec?: number;
      voice?: string;
      refPath?: string;
    }
  | { type: "host_restart"; force?: boolean }
  | { type: "read_mark"; threadKey: string; lastReadAt: number }
  | {
      type: "chat_generate_images";
      prompt: string;
      useCase?: "general" | "logo" | "app-design";
      count?: number;
    }
  | { type: "bot_delete"; id: string }
  | {
      type: "bot_run";
      id: string;
      text: string;
      /** Pictures to answer with, as base64. The first four reach the model. */
      images?: { data: string; name?: string; type?: string }[];
      /** Temporary chat mode: do not persist thread or bot memory (X-009). */
      temporary?: boolean;
      /** Attached text files injected into this prompt (X-009). */
      files?: { name: string; content: string }[];
      /** Answer strictly from attached files/KB/citations (X-009). */
      sourcesOnly?: boolean;
      /** Multi-step web search/fetch synthesis with numbered citations (B-014). */
      deepResearch?: boolean;
    }
  | { type: "bot_stop"; id: string }
  | { type: "bot_branch"; id: string; index?: number; idx?: number }
  | { type: "bot_thread"; id: string }
  | { type: "bot_thread_clear"; id: string }
  | { type: "document_get"; botId: string; id: string; inline?: boolean }
  | { type: "bot_ladder" }
  | { type: "ladder_snapshot" }
  | ExtraBotMsg
  | {
      type: "bot_save_bundle";
      bot: {
        id?: string;
        name: string;
        systemPrompt: string;
        model?: string;
        mode?: "chat" | "repo";
        /** A repo bot's reach: the one chosen repo, or every local repo read-only. */
        repoScope?: "locked" | "all";
        /** The one repo a locked repo bot works in. Empty or left out uses the repo chosen in Iris. */
        repoName?: string;
        profile?: "research" | "analyst" | "repo_watcher" | "full";
        /** Skill names the bot may use. An empty list means none. Left out, the saved list is kept. */
        skills?: string[];
        /** Repo names a chat or scheduled bot may reach. `null` means every repo. Left out, the saved list is kept. */
        repoAccess?: string[] | null;
        /** A Repo Agent may edit files in other local repos. Left out, the saved setting is kept. Off by default. */
        editOtherRepos?: boolean;
      };
      schedule?: {
        id?: string;
        name: string;
        cron: string;
        prompt: string;
        mode?: "chat" | "repo";
        notifyOn?: "always" | "error";
        enabled?: boolean;
        /** Run on cloud (BUILD_PLAN #27): a run takes a Cloud-mode path. Left out, the saved setting is kept. */
        runOnCloud?: boolean;
      } | null;
      deleteScheduleId?: string | null;
    }
  | { type: "schedules_list" }
  | {
      type: "schedule_save";
      id?: string;
      name: string;
      cron: string;
      prompt: string;
      botId?: string;
      model?: string;
      mode?: "chat" | "repo";
      notifyOn?: "always" | "error";
      enabled?: boolean;
      /** Run on cloud (BUILD_PLAN #27). Left out, the saved setting is kept. */
      runOnCloud?: boolean;
    }
  | { type: "schedule_delete"; id: string }
  | { type: "schedule_run_now"; id: string }
  | { type: "schedule_snooze"; id?: string; minutes?: number }
  | { type: "schedule_mute"; id?: string; muted?: boolean }
  | { type: "schedule_dry_run"; id: string }
  | { type: "schedule_resume_held"; id: string }
  | { type: "routines_list" }
  | {
      type: "routine_save";
      id?: string;
      botId: string;
      name: string;
      trigger: RoutineTrigger;
      rule?: string;
      prompt: string;
      enabled?: boolean;
    }
  | { type: "routine_delete"; id: string }
  | { type: "routine_run_now"; id: string }
  | { type: "budget_get" }
  | {
      type: "budget_save";
      monthlyCapUsd?: number;
      softThrottlePct?: number;
      quietHours?: { enabled: boolean; startHour: number; endHour: number };
    }
  | { type: "digest_flush" }
  | { type: "cloud_keys_sync" }
  | { type: "cloud_plugins_list" }
  | { type: "cloud_plugins_save"; vendor: string; apiKey?: string; extraUrl?: string }
  | { type: "cloud_plugins_delete"; vendor: string }
  | { type: "cloud_offline_sync"; turns?: OfflineCloudTurn[] }
  | { type: "ui_settings_get" }
  | { type: "ui_settings_save"; patch: Record<string, string> }
  | { type: "repo_clone"; slug: string }
  | { type: "repo_create"; name: string; description?: string; private?: boolean }
  | { type: "user_profile_get"; userId?: string }
  | {
      type: "user_profile_save";
      userId?: string;
      displayName?: string;
      mirrorMode?: string;
      profanityAllowed?: boolean;
      lifeNote?: string;
      styleNote?: string;
      codingGoal?: string;
      note?: string;
    }
  | { type: "user_profile_forget"; userId?: string; section: string; index: number }
  | { type: "user_profile_reset"; userId?: string }
  | { type: "cli_install"; confirmed?: boolean; tools?: string[] }
  | { type: "cli_signin"; confirmed?: boolean; tool: string }
  | { type: "file"; name: string; repo?: string }
  | { type: "changes" }
  | { type: "live_edit"; file?: string; since?: number }
  | { type: "new_chat" }
  | { type: "branch_caps" }
  | ImageMessage
  | { type: "branch_chat"; leg: string; atMessageId?: string }
  | { type: "file_index"; repo?: string }
  | { type: "diff"; name: string }
  | { type: "plan_save"; title: string; steps: string[] }
  | { type: "sandbox_apply"; id: string }
  | { type: "sandbox_discard"; id: string }
  | {
      type: "prompt";
      text: string;
      /** Skill slugs the phone picked for this prompt. */
      skills?: string[];
      model?: string;
      mode?: string;
      planMode?: boolean;
      pmMode?: boolean | "auto" | "on" | "off";
      preset?: string;
      leg?: string;
      newChat?: boolean;
      /** Sent while a run is going (phone "steer" mode). Submitted as a normal prompt. */
      steer?: boolean;
      /** "Run on a stronger model": re-run the last prompt once on the next preset (escalate.ts). */
      escalate?: boolean;
      /** "cloud" locks the prompt to one cloud path (cloud-route.ts). Local and Auto keep the normal route. */
      cloudMode?: string;
      /** Dollars the cloud paths may spend today. Absent when no daily cap is set. */
      cloudDailyCapUsd?: number;
      images?: { data: string; name?: string; type?: string }[];
      /** Audio, video and PDF files. Only the Antigravity leg takes them; they go as ACP prompt blocks. */
      media?: { data: string; name?: string; type?: string }[];
    }
  | { type: "approval"; id?: string; decision: string }
  | {
      type: "prefs";
      preset?: string;
      model?: string;
      leg?: string;
      approval?: string;
      disabledTiers?: string[];
      legOrder?: string[];
      legOrderAuto?: boolean;
      goal?: boolean;
      autoCommit?: boolean;
      fast?: boolean;
    }
  | { type: "setup"; leg?: string }
  | { type: "repos" }
  | { type: "repo_lock"; path: string }
  | { type: "remote_access"; enabled?: boolean }
  | { type: "release_watch"; enabled?: boolean }
  | { type: "slash_commands" }
  | { type: "workspace_scan" }
  | { type: "workspace_import" }
  | { type: "cost_replay" }
  | { type: "cost_leaderboard" }
  | { type: "reauth_leg"; leg?: string }
  | { type: "revert_turn"; id?: string }
  | { type: "undo_turn"; turnId?: string }
  | { type: "overrule_decision"; decisionId?: string; newChoice?: string; originalPrompt?: string }
  | { type: "channels_get" }
  | { type: "channels_save"; config?: unknown }
  | { type: "channels_test" }
  | { type: "autonomy_get" }
  | { type: "autonomy_save_file"; file?: string; content?: string }
  | { type: "skills_list" }
  | { type: "skill_save"; name?: string; description?: string; instructions?: string }
  | { type: "skill_delete"; name?: string }
  | { type: "node_action_result"; id?: string; ok?: boolean; data?: unknown; error?: unknown }
  | { type: "ui_sync_check"; uiHash?: string }
  | { type: "morning_briefing" }
  | { type: "preview_probe" }
  | { type: "preview_fetch"; port: number; path?: string }
  | { type: "feed_page"; cursor?: string | null; limit?: number }
  | { type: "stt_status" }
  | { type: "stt_start" }
  | { type: "stt_cleanup"; text: string; enabled?: boolean; reqId?: string }
  | { type: "feed_action"; action: string; id: string }
  | { type: "feed_comment"; id: string; text: string }
  | { type: "ledger_list" }
  | { type: "ledger_action"; action: "keep" | "pause" | "delete"; id: string }
  | { type: "ledger_save"; row?: Record<string, unknown> };

function send(ws: WebSocket, obj: unknown): void {
  if (ws.readyState === ws.OPEN) sendJson(ws, obj);
}

/** How long one voice engine's status probe may take before the list goes on without it. */
export const VOICE_STATUS_MS = 3000;

/** Resolves with `p`, or with `fallback` when `p` fails or takes longer than `ms`. The list must always be answered. */
export function withinMs<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    p.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

/** Sends one message to a paired phone. False when its socket is no longer open. */
export function sendToPhone(ws: WebSocket, obj: unknown): boolean {
  if (ws.readyState !== ws.OPEN) return false;
  sendJson(ws, obj);
  return true;
}

/** Legs that run as a command-line agent over ACP, not through an open desktop window. */
const CLI_LEGS = new Set<string>([
  "cursor",
  "antigravity",
  "grok",
  "codex",
  "muse",
  "kiro",
  "fx",
  "copilot",
  "pi",
]);

/** Sends one tool request to the phone and waits. No answer in time, or a Deny, means no. A bot's wait is longer. */
function askPhoneApproval(
  ws: WebSocket,
  summary: string,
  timeoutMs = PHONE_APPROVAL_TIMEOUT_MS,
): Promise<boolean> {
  const id = randomUUID();
  const cleanSummary = summary?.trim() || "Approve agent step";
  return requestTimedPhoneApproval(
    id,
    (labels) =>
      send(ws, {
        type: "tool_approval",
        id,
        summary: cleanSummary,
        detail: cleanSummary,
        labels,
      }),
    timeoutMs,
  ).then((decision) => /allow|accept|yes/i.test(decision));
}

let turnsInFlight = 0;
/** Counts the prompts that start a turn. Stop records the number of the turn it stopped, so only that turn stops showing busy. */
let turnSeq = 0;
let stoppedTurnSeq = -1;
/** The other apps' runs the runner list shows (Antigravity, Cursor, Claude Code outside Iris). Stop cannot end them. */
let externalRunnerLabels: string[] = [];
/**
 * What the phone's run card says while a prompt is being handled: set the moment a prompt arrives, so the
 * card stays up from the send until the reply, not only once a leg has started.
 */
let promptStage: string | null = null;
/** Pushes each stage change to the paired clients the moment it happens (set once the socket broadcaster exists). */
let stageSink: ((stage: string | null) => void) | null = null;
const setPromptStage = (text: string | null) => {
  promptStage = text;
  stageSink?.(text);
};

/**
 * Why a prompt found no leg to run it: the pinned leg, each leg's reason, every hold with its reset time, and any
 * tier the owner has switched off.
 */
function noLegDetail(
  legs: Parameters<typeof describeNoLeg>[0]["legs"],
  leg: string | undefined,
  tiersOff: readonly string[] = [],
): string {
  return describeNoLeg({
    legs,
    pinned: leg ?? null,
    holdNotes: Object.values(creditHoldNotes(Date.now())),
    tiersOff,
  });
}

async function isAnyIdeBusy(): Promise<boolean> {
  return (
    turnsInFlight > 0 ||
    antigravityBrainBusy() ||
    (await cdpAgentBusy(9222)) ||
    (await cdpAgentBusy(9000))
  );
}

function latestToolSummary(items: Array<{ k: string; body?: string; t: string }>): string | null {
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i]?.k === "tool") {
      const raw = (items[i]!.body || items[i]!.t).split("\n")[0] || "";
      return raw.slice(0, 100);
    }
  }
  return null;
}

const chatLog = createLogger();

/** The cutoff for a socket's view: only the unified view is cut, and only after New chat (stored on disk). */
function unifiedSince(_ws: WebSocket, id?: string): number {
  return !id || id === "unified" ? readNewChatSince(lockedRepo().path) : 0;
}

// Chat refreshes run fire-and-forget from many call sites. A failure is logged here instead of
// rejecting unhandled, which would exit Node and take the whole host down.
async function pushChat(ws: WebSocket, id?: string): Promise<void> {
  try {
    await pushChatUnguarded(ws, id);
  } catch (err) {
    chatLog.error("chat refresh skipped", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

async function pushChatUnguarded(ws: WebSocket, id?: string): Promise<void> {
  if (!id) {
    const savedId = readRepoChatState(lockedRepo().path)?.activeChatId;
    if (savedId) id = savedId;
  }
  const agBusy = antigravityBrainBusy() || (await cdpAgentBusy(9000));
  const windows = await cdpBusyWindows(9222);
  const curBusy = windows.some((w) => w.busy);
  const irisBusy = (turnsInFlight > 0 && stoppedTurnSeq !== turnSeq) || agBusy || curBusy;
  // Claude Code sessions run outside Iris (the desktop app, a terminal), from their hook markers.
  const claudeRuns = readClaudeSessions().filter((s) => s.running);
  // The run card follows Iris's own turn. Other apps' busy windows and Claude Code sessions still list as runners.
  const busy = cardBusy({
    turnsInFlight,
    promptStage,
    cursorWindowBusy: curBusy,
    antigravityBusy: agBusy,
    claudeSessionsOutside: claudeRuns.length,
    stopRequested: stoppedTurnSeq === turnSeq,
  });
  const view = loadChatView(id, unifiedSince(ws, id));
  const agMeta = agBusy ? latestAntigravityTurnMeta() : { startedAt: null, label: null };
  const activity = irisBusy ? latestAntigravityActivity() || latestToolSummary(view.items) : null;
  const activeLabel = agMeta.label || (curBusy ? "Cursor Agent" : null);
  // The other apps' runs, named for the Stop status line: Stop cannot end them from here.
  externalRunnerLabels = [
    ...(agBusy ? [agMeta.label || "Antigravity"] : []),
    ...(curBusy ? ["Cursor Agent"] : []),
    ...claudeRuns.map((s) => `Claude Code · ${s.folder}`),
  ];
  const runners = buildRunnerTally({
    windows,
    antigravity: {
      busy: agBusy,
      activity: agBusy ? latestAntigravityActivity() : null,
      since: agBusy ? agMeta.startedAt : null,
    },
    fallback: {
      busy: irisBusy,
      label: activeLabel || "Agent",
      activity,
      since: (agBusy ? agMeta.startedAt : null) ?? claudeRuns.find((s) => s.running)?.since ?? null,
    },
    cursorFallback: latestToolSummary(view.items),
    claude: claudeRuns.map((s) => ({
      label: `Claude Code · ${s.folder}`,
      activity: null,
      since: s.since,
    })),
  });
  const splitBusy =
    view.source === "antigravity" ? agBusy : view.source === "cursor" ? curBusy : turnsInFlight > 0;
  const split = splitTurns(view.items, splitBusy);
  const activeStart =
    (agBusy ? agMeta.startedAt : null) ?? claudeRuns.find((s) => s.running)?.since ?? null;
  send(ws, {
    type: "chat",
    source: view.source,
    id: view.id,
    title: view.title,
    items: split.chat,
    stream: split.stream,
    busy,
    busySince: busy ? activeStart : null,
    runStage: promptStage,
    activeLabel,
    activity,
    runners,
  });
}

/** How long a status snapshot is reused. The phone pairs and reconnects often, and each snapshot costs seconds of CPU on Windows. */
const LEGS_SNAPSHOT_TTL_MS = 5_000;
/** How long a change list is reused. The phone asks for one every two seconds, and each one runs git. */
const CHANGES_TTL_MS = 6_000;

/** The word a phone is given for a code that is not accepted. A wrong code keeps the word it has always had. */
function codeRefusal(status: PairCodeCheck): string {
  if (status === "expired") return "code_expired";
  if (status === "used") return "code_used";
  if (status === "replaced") return "code_replaced";
  return "fingerprint_mismatch";
}

export function createControlHandler(deps: ControlDeps) {
  // Hydrate API keys stored encrypted at rest (replacing legacy setx env persistence — D-013, X-022).
  try {
    for (const [k, v] of Object.entries(loadEncryptedLegKeys())) {
      if (!process.env[k] && v) process.env[k] = v;
    }
  } catch {
    /* non-fatal on restricted homes */
  }
  const paired = new WeakMap<WebSocket, string>();
  const spake2Pending = new WeakMap<WebSocket, { srv: Spake2ServerState; code: string }>();
  // Each socket's challenge (its nonce, handshake headers and address), from the moment it opened.
  const challenges = new WeakMap<WebSocket, { hex: string; info: ConnInfo }>();
  const pending = createPendingGate();
  const failures = createFailureLimiter();
  // New devices one address may mint per hour. A client that keeps pairing by code is stopped here, not left to fill the list.
  const newDevices = createPairLimiter({ max: NEW_DEVICES_PER_HOUR, windowMs: 60 * 60_000 });
  const legacyPlainPair = deps.legacyPlainPair ?? legacyPlainPairAllowed();
  // The six-digit code a new phone gives (spent by the phone that uses it, then replaced), the phones waiting for the PC's
  // Allow, and the sockets that are the PC's own. Only the PC's own socket may read or change the device list.
  const pairCodes: PairCodeStore =
    deps.pairCodes ?? createPairCodeStore({ random: () => deps.fingerprint });
  const requireApproval = deps.requireApproval ?? true;
  const deviceRequests = createPendingApprovals();
  const pcSockets = new WeakSet<WebSocket>();
  const socketDevice = new WeakMap<WebSocket, string>();
  // Callers within the time to live share one status snapshot and one change list (see ttl-single-flight.ts).
  const legsSnapshot = ttlSingleFlight(
    () => (deps.snapshotLegs ?? snapshotLegs)(),
    LEGS_SNAPSHOT_TTL_MS,
  );
  const liveLadders = deps.liveLadders ?? getLiveAaCategoryLadders;
  /** The quota the AA ladder routes by, from one legs snapshot. Chat and the bot path both build it this way. */
  const ladderQuotaFrom = (snap: Awaited<ReturnType<typeof legsSnapshot>>): Quota => {
    const cursorLeft = snap.usage.products.find((p) => p.id === "cursor")?.d7Left ?? null;
    const poolLeg = snap.legs.find((l) => l.id === "pool" && l.connected);
    const poolProd = snap.usage.products.find((p) => p.id === "venice" || p.id === "pool");
    const veniceLeg = snap.legs.find((l) => l.id === "venice" && l.connected);
    return {
      cursorLeft,
      groups: snap.antiGroups,
      claudeOn: snap.legs.some((l) => l.id === "claude" && l.connected),
      antiOn: snap.legs.some((l) => l.id === "antigravity" && l.connected),
      grokOn: snap.legs.some((l) => l.id === "grok" && l.connected),
      cursorOn: !isLegDisconnected("cursor"),
      museOn: snap.legs.some((l) => l.id === "muse" && l.connected),
      codexOn: snap.legs.some((l) => l.id === "codex" && l.connected),
      poolOn: Boolean(veniceLeg || poolLeg),
      poolLeft: poolProd?.d7Left ?? null,
      poolModel: veniceLeg?.model ?? poolLeg?.model ?? null,
      poolModels: snap.poolModels,
      ollamaModels: gateLegModels("ollama", snap.ollamaModels ?? []),
      ollamaAvailableModels: gateLegModels("ollama", snap.ollamaAvailableModels ?? []),
      llamacppModels: gateLegModels("llamacpp", snap.llamacppModels ?? []),
      poolPrivacy: openRouterPrivacyFrom(readPoolConfig()?.privacy),
      creditsOut: creditHolds(Date.now()),
    };
  };
  // Bot replies (chat bots, schedules, peer asks) order their steps and CLI fallbacks by the same ladder and manual source order as chat.
  setBotLadderSource(async () => {
    const [snap, prefsNow] = await Promise.all([legsSnapshot(), readPrefs(files.prefs)]);
    const aaLadders = applySelfBenchToLadders((await liveLadders().catch(() => null)) ?? undefined);
    const sourceOrder = manualSourceOrderFrom(prefsNow);
    return {
      quota: ladderQuotaFrom(snap),
      aa: aaScoresFor(undefined, aaLadders),
      aaLadders,
      ...(sourceOrder ? { sourceOrder } : {}),
    };
  });
  // A scheduled run on cloud (BUILD_PLAN #27) reads the funded models, AA ladder and day spend a Cloud-mode prompt reads.
  setScheduledCloudSource(async () => {
    const snap = await legsSnapshot();
    const aaLadders = applySelfBenchToLadders((await liveLadders().catch(() => null)) ?? undefined);
    const disabled = parseDisabledTiers((await readPrefs(files.prefs)).disabledTiers);
    return {
      models: ladderInventory(ladderQuotaFrom(snap)).filter((m) => !disabled.includes(m.level)),
      scoresFor: (category) => aaScoresFor(category, aaLadders),
      spentTodayUsd: getCurrentPoolDaySpendUsd(),
    };
  });
  const changesFor = keyedTtlSingleFlight((cwd: string) => listChanges(cwd), CHANGES_TTL_MS);
  const sockets = new Set<WebSocket>();
  const activeChat = new WeakMap<WebSocket, string | undefined>();
  // The cloud path each chat is locked to (BUILD_PLAN #29). Released when a prompt is sent outside Cloud mode.
  const cloudChatPaths = new CloudChatPaths();
  // The leg each chat's last Auto turn ran on. Auto keeps the chat there while a funded rung allows (route-prompt.ts).
  const lastAutoLegByChat = new Map<string, string>();
  let pendingNewChat = false;
  let imageService: ReturnType<typeof createImageService> | undefined;
  /** Built on first use, so pairing and start-up never wait on image engines. */
  const imageServiceFor = (): ReturnType<typeof createImageService> => {
    imageService ??= createImageService({
      cloudSpend: {
        spentTodayUsd: getCurrentPoolDaySpendUsd,
        record: (s) => recordSpend({ usd: s.usd, tokens: 0, model: s.model }),
      },
      dir: imageHostDir(deps.stateDir),
      cloudEngines: () => defaultCloudImageEngines(deps.stateDir),
      preset: async () => imagePreset((await readPrefs(files.prefs)).preset),
    });
    setSharedImageService(imageService);
    return imageService;
  };
  /** Set by branch_chat: the next prompt forks from this chat's session instead of starting empty. */
  let pendingBranchFrom: string | null = null;
  /** Set by branch_chat with a reply id: the branch stops after that reply instead of copying the whole chat. */
  let pendingBranchAt: string | null = null;
  const uiSettingsPath = () => join(deps.stateDir || irisHome(), "ui-settings.json");
  const readUiSettings = (): Record<string, string> => {
    // Rule R-02: saveUiSettings writes this map back, so an unreadable map is kept aside, never read as empty.
    const raw = readStateFile(uiSettingsPath(), {} as Record<string, unknown>, (text) =>
      jsonObject<Record<string, unknown>>(text),
    );
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  };
  const saveUiSettings = (patch: Record<string, unknown>): Record<string, string> => {
    const cur = readUiSettings();
    for (const [k, v] of Object.entries(patch || {})) {
      if (typeof v === "string") cur[k] = v;
    }
    const p = uiSettingsPath();
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, JSON.stringify(cur, null, 2));
    return cur;
  };
  const readyTracker = new ReadyStateTracker();
  let readyTurnSeq = 0;
  const broadcast = (obj: unknown) => {
    const rec = obj && typeof obj === "object" ? (obj as Record<string, unknown>) : null;
    if (rec?.type === "turn_complete") {
      const stop = String(rec.stopReason ?? "");
      const stopped = stop === "stopped" || stop === "cancelled" || stop === "abort";
      emitProducerEvent(stopped ? "code.stopped" : "code.turn_end", {
        actor: stopped ? "owner" : String(rec.model ?? rec.leg ?? "code"),
        repo: lockedRepo().name || null,
        summary: String(rec.text ?? rec.model ?? "Code turn complete"),
      });
      const readyEvt = readyTracker.markIdle(
        `code:${lockedRepo().name || "default"}`,
        String(rec.turnId ?? ++readyTurnSeq),
      );
      if (readyEvt) {
        for (const sock of sockets) {
          const devId = socketDevice.get(sock) || "";
          if (devId && isBotGuest(devId)) continue;
          send(sock, readyEvt);
        }
      }
    }
    const guestAllowedBroadcast = new Set([
      "bots_list",
      "bot_thread",
      "bot_busy",
      "bot_live",
      "bot_files",
      "kitchen_state",
      "kitchen_timer_alert",
    ]);
    for (const sock of sockets) {
      const devId = socketDevice.get(sock) || "";
      if (devId && isBotGuest(devId)) {
        const msgType = String(rec?.type ?? "");
        if (!guestAllowedBroadcast.has(msgType)) continue;
        if (msgType === "bots_list" && Array.isArray(rec?.bots)) {
          send(sock, {
            ...rec,
            bots: filterBotsForDevice(devId, rec.bots as Array<{ id: string }>),
          });
          continue;
        }
        if (rec?.id && !canDeviceAccessBot(devId, String(rec.id))) continue;
      }
      send(sock, obj);
    }
  };
  // Push chat history updates to every paired client viewing the same chat (so prompts sent from a phone,
  // tablet, or CLI immediately appear live in Iris Desktop's Coding chat too).
  const broadcastChat = (id?: string) => {
    const repoActive = readRepoChatState(lockedRepo().path)?.activeChatId || "unified";
    const target = id || repoActive;
    for (const sock of sockets) {
      const devId = socketDevice.get(sock);
      if (devId && isBotGuest(devId)) continue;
      const viewing = activeChat.get(sock) || repoActive;
      if (viewing === target) void pushChat(sock, target);
    }
  };
  if (!process.env.VITEST && process.env.IRIS_NO_AUTO_COMFY !== "1") {
    setImmediate(() => {
      imageServiceFor().startComfyWatchdog((payload) => broadcast(payload));
    });
  }
  /**
   * A bot's step waits for the phone's Allow. The prompt goes to every open paired phone, so the one showing the Bots tab
   * sees it, not only the phone that sent the message. With no open phone there is nobody to answer, so the step is
   * refused at once instead of waiting out the bot's timeout.
   */
  const askBotApproval = async (req: BotApprovalRequest): Promise<boolean> => {
    if (parseApprovalLevel((await readPrefs(files.prefs)).approval) === "turbo") return true;
    const anyOpen = [...sockets].some((s) => paired.has(s) && s.readyState === s.OPEN);
    if (!anyOpen) return false;
    const id = randomUUID();
    return requestTimedPhoneApproval(
      id,
      (labels) => {
        // The sheet names the bot whose step it is, who asked it, the step, its whole text, and when it stops waiting.
        const summary = req.summary?.trim() || "Approve bot step";
        const msg = {
          type: "tool_approval",
          id,
          summary,
          detail: req.detail?.trim() || summary,
          labels,
          bot: req.bot,
          askedBy: req.askedBy ?? null,
          timeoutMin: Math.round(BOT_APPROVAL_TIMEOUT_MS / 60_000),
        };
        for (const sock of sockets) if (paired.has(sock)) send(sock, msg);
      },
      BOT_APPROVAL_TIMEOUT_MS,
    ).then((decision) => /allow|accept|yes/i.test(decision));
  };
  /** The reply each bot is writing now. It is not saved: once the turn ends, the saved reply is in the thread. */
  const liveBotReplies = new Map<string, LiveBotReply>();
  const activeBotAborts = new Map<string, AbortController>();
  /**
   * An agent turn ended, so its files may have changed. The list is read fresh (not from the cache) and sent to the
   * paired phones, which reload an open file that changed.
   */
  const sttDaemon = new SttDaemonManager();
  if (process.env.VITEST !== "true") void sttDaemon.start();
  const pushNextActions = () => {
    // git and gh run off the main thread, so a turn's end never holds up pairing or chat.
    void buildTurnNextActions(lockPath(), {}, { includeGh: true })
      .then((actions) => {
        for (const sock of sockets) {
          if (paired.has(sock)) sendToPhone(sock, { type: "next_actions_update", actions });
        }
      })
      .catch(() => {
        /* next-step suggestions are best-effort */
      });
  };
  const pushFilesRefresh = () => {
    void readFilesRefresh(() => listChanges(lockPath())).then((msg) => {
      if (!msg) return;
      for (const sock of sockets) if (paired.has(sock)) sendToPhone(sock, msg);
    });
    pushNextActions();
  };
  startScheduleLoop({
    onResult: (sched, text, ok) => {
      const threadId = sched.botId || `sched_${sched.id}`;
      const entries = readBotThread(threadId);
      broadcast({ type: "bot_thread", id: threadId, entries });
      broadcast({
        type: "bot_unread",
        id: threadId,
        name: sched.name,
        title: `Iris · ${sched.name}${ok ? "" : " (failed)"}`,
        body: text.slice(0, 180) || "Scheduled run finished",
      });
      broadcast({ type: "schedules_list", schedules: listSchedules() });
      const bcfg = readBudgetConfig();
      if (isQuietHours(bcfg.quietHours)) {
        queueDigestItem({ botId: threadId, name: sched.name, summary: text.slice(0, 240), ok });
        return;
      }
      const speech = ok ? latestFreshBriefingSpeech(threadId, sched.name, entries) : null;
      if (speech) broadcast(speech);
      const title = `Iris · ${sched.name}${ok ? "" : " (failed)"}`;
      publishTurnNotice(title, text.slice(0, 180) || "Scheduled run finished", { desktop: false });
      broadcast({
        type: "turn_complete",
        leg: "schedule",
        model: sched.name,
        botId: threadId,
        text: text.slice(0, 180) || "Scheduled run finished",
      });
      pushFilesRefresh();
    },
  });
  setNodeActionBroadcaster(broadcast);
  startHeartbeatLoop({
    isQuiet: () => isQuietHours(readBudgetConfig().quietHours),
    runCheck: async (prompt) => {
      const res = await runPoolTurn(prompt, undefined, { chatOnly: false, maxToolSteps: 6 });
      return res.text;
    },
    onAlert: (text) => {
      const body = text.slice(0, 180);
      publishTurnNotice("Iris · Heartbeat", body, { desktop: false });
      broadcast({
        type: "bot_unread",
        id: "heartbeat",
        name: "Heartbeat",
        title: "Iris · Heartbeat",
        body,
      });
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      broadcast({
        type: "error",
        reason: "heartbeat_failed",
        detail: `Heartbeat check failed: ${msg.slice(0, 200)}`,
      });
    },
  });
  // A watched branch's CI run finished (GAP-09). The phones get one line: the branch, the result and the run's title.
  onCiFinished((alert) => {
    // The same snooze and mute as the schedules hold these alerts back (PK-1).
    if (alertGateAllows(readAlertGate(), Date.now())) broadcast({ type: "ci_finished", ...alert });
  });
  // A post-deploy watch regressed (GAP-07). The phones get the proposal; nothing is reverted until the owner confirms.
  onDeployProposal((proposal) => broadcast({ type: "deploy_regressed", ...proposal }));
  // A scheduled dependency scan found something (FU-04). The phones get the proposal; the comment posts only on confirm.
  onScanProposal((proposal) => broadcast({ type: "security_scan_proposal", ...proposal }));
  // The inbound channel listener (FU-07, decision TS-2) starts only when inbound.json turns it on. It queues messages and
  // starts no run. Off is the normal state, so it logs the reason once and carries on.
  void startInboundListenerIfEnabled({}).then((res) => {
    if (!res.started) console.log(`[iris:inbound] ${res.reason}`);
  });
  // Routines (Phase 1): a pass every 30 seconds. A run shows in its bot's thread, like a schedule run.
  startRoutineLoop((routine, record) => {
    const threadId = routine.botId;
    const ok = record.outcome === "ran";
    const entries = readBotThread(threadId);
    broadcast({ type: "bot_thread", id: threadId, entries });
    broadcast({ type: "bot_unread", id: threadId, name: routine.name });
    broadcast({ type: "routines_list", routines: listRoutines() });
    const bcfg = readBudgetConfig();
    if (isQuietHours(bcfg.quietHours)) {
      queueDigestItem({
        botId: threadId,
        name: routine.name,
        summary: record.detail.slice(0, 240),
        ok,
      });
      return;
    }
    const speech = ok ? latestFreshBriefingSpeech(threadId, routine.name, entries) : null;
    if (speech) broadcast(speech);
    const title = `Iris · ${routine.name}${ok ? "" : " (failed)"}`;
    publishTurnNotice(title, record.detail.slice(0, 180) || "Routine run finished", {
      desktop: false,
    });
    broadcast({
      type: "turn_complete",
      leg: "schedule",
      model: routine.name,
      botId: threadId,
      text: record.detail.slice(0, 180) || "Routine run finished",
    });
    pushFilesRefresh();
  });
  // Auto-flush queued overnight digest once Quiet Hours end.
  setInterval(() => {
    const bcfg = readBudgetConfig();
    if (isQuietHours(bcfg.quietHours)) return;
    if (!readDigestQueue().length) return;
    const digest = flushMorningDigest();
    if (!digest.count) return;
    publishTurnNotice("Iris · Morning Digest", `${digest.count} overnight briefing(s) ready`, {
      desktop: false,
    });
    broadcast({ type: "morning_digest", ...digest });
  }, 60_000).unref();
  // The run card follows the stage live: no waiting for the next chat poll, which probes the IDEs and can take seconds.
  stageSink = (stage) => broadcast({ type: "run_stage", stage, busy: stage !== null });

  // Live agent events (thinking, tool calls, edits, results) go to every paired client as they happen.
  // They are batched for a moment, so a fast stream is sent in a few messages instead of hundreds.
  const agentBatch: TaggedEvent[] = [];
  let agentTimer: ReturnType<typeof setTimeout> | null = null;
  const flushAgentEvents = () => {
    agentTimer = null;
    if (agentBatch.length) broadcast({ type: "agent_events", events: agentBatch.splice(0) });
  };
  /** One step of a turn that no adapter streams (Cursor, Antigravity, the pool): its start, reply or end. */
  const streamLegStep = (
    turnId: string,
    event: { kind: string; at: number; [key: string]: unknown },
  ) => {
    const tagged = recordLegStep(turnId, event);
    if (!tagged) return;
    agentBatch.push(tagged);
    if (!agentTimer) agentTimer = setTimeout(flushAgentEvents, 120);
  };
  /** The reply and the end of a turn, for a leg that answers later (or at the end of a synchronous one). */
  const finishLegStream = (
    turnId: string,
    text: string | undefined,
    stopReason = "submitted",
    usage?: { inputTokens?: number; outputTokens?: number; totalTokens?: number },
  ) => {
    const at = Date.now();
    if (text) {
      streamLegStep(turnId, legReplyEvent(text, at));
    }
    // The end carries the turn's tokens, so the live stream can show them with the elapsed time.
    streamLegStep(turnId, { kind: "end", stopReason, at, ...(usage ? { usage } : {}) });
    endLegTurn(turnId);
  };
  onAgentEvent((event) => {
    const tagged = recordStreamEvent(event);
    if (!tagged) return;
    // A question or plan approval waits for the user: tell the phones and the desktop.
    if (
      tagged.kind === "tool" &&
      (tagged.name === "AskUserQuestion" || tagged.name === "ExitPlanMode")
    ) {
      broadcast({ type: "needs_you", text: "Claude Code is waiting for your answer." });
      publishTurnNotice("Iris · Claude Code", "Waiting for your answer");
    }
    agentBatch.push(tagged);
    if (!agentTimer) agentTimer = setTimeout(flushAgentEvents, 120);
  });

  // A Claude Code turn that started outside Iris ends here; skip if Iris itself is mid-turn so we never emit a premature turn_complete.
  startClaudeActivityWatch((done) => {
    if (turnsInFlight > 0 || hasActiveCliRun()) return;
    broadcast({
      type: "turn_complete",
      leg: "claude",
      model: `Claude Code · ${done.folder}`,
      text: (done.text || "Reply ready").slice(0, 180),
    });
    pushFilesRefresh();
  });

  // Claude Code's own permission prompts (PermissionRequest hook) come to the paired phones, one at a time.
  startPermissionWatch({
    phoneCount: () => [...sockets].filter((s) => paired.has(s) && s.readyState === s.OPEN).length,
    show: async (req) => {
      if (parseApprovalLevel((await readPrefs(files.prefs)).approval) === "turbo") {
        return "Allow";
      }
      const summary = req.summary?.trim() || "Run Claude Code tool";
      return requestTimedPhoneApproval(
        req.id,
        (labels) => {
          const msg = {
            type: "tool_approval",
            id: req.id,
            summary,
            detail: summary,
            labels,
          };
          for (const sock of sockets) if (paired.has(sock)) send(sock, msg);
        },
        PHONE_APPROVAL_TIMEOUT_MS,
        ["Allow", "Deny", "timeout"],
      );
    },
  });

  const cliStatus = cliStatusReader;
  const files = {
    devices: stateFile(deps.stateDir, "devices.json"),
    prefs: stateFile(deps.stateDir, "ui-prefs.json"),
  };
  const cliSessions = createCliSessionStore(stateFile(deps.stateDir, "cli-sessions.json"));
  const cliUsage = createCliUsageStore(stateFile(deps.stateDir, "cli-usage.json"));
  setCliLimitSource((leg) => cliUsage.limitedUntil(leg));
  setCliUsageReader((leg, from, to) => cliUsage.windowTotals(leg, from, to));
  const runsFile = stateFile(deps.stateDir, "cli-runs.json");
  const cliRuns = createCliRunRegistry(runsFile);
  // A command-line run that an earlier host left running is ended before this host takes work.
  void reapStaleCliRuns({
    ...(runsFile ? { file: runsFile } : {}),
    listProcesses: listProcessLines,
    kill: (pid) => killTree(pid),
  })
    .then((ended) => {
      if (ended.length)
        console.log(`Ended ${ended.length} command-line run(s) left by an earlier host.`);
    })
    .catch(() => undefined);
  const installer = createCliInstaller({ broadcast, deps: createInstallRuntime() });

  /** Brings a phone into the paired state and sends the paired reply: the snapshot, the rungs and the prefs. */
  const admitPhone = async (
    ws: WebSocket,
    startedAt: number,
    opts: { byToken: boolean; token?: string; sealWith?: Uint8Array; deviceId?: string },
  ) => {
    const result = deps.pairing.pair(deps.fingerprint);
    if (!result.ok) {
      send(ws, { type: "error", reason: result.reason });
      return;
    }
    paired.set(ws, result.sessionId);
    const deviceId = opts.deviceId ?? (opts.token ? deviceIdOf(opts.token) : undefined);
    if (deviceId) socketDevice.set(ws, deviceId);
    sockets.add(ws);
    pending.release(ws);
    // The phone gives a pairing a few seconds to answer, and a fresh snapshot can take longer. So the reply goes
    // out now with the last snapshot (empty before the first one), and a fresh snapshot follows as a status.
    const snap = legsSnapshot.peek();
    const prefs = await readPrefs(files.prefs);
    recordPairTiming({ reply: "paired", ms: Date.now() - startedAt, byToken: opts.byToken });
    // A proof's reply is sealed: the phone already holds the token. A code's reply carries the new token, so it goes
    // plain, and the session starts after it.
    if (opts.sealWith && !opts.token) setSessionKey(ws, opts.sealWith);
    const devScope = deviceId ? getDeviceScope(deviceId) : undefined;
    send(ws, {
      type: "paired",
      sessionId: result.sessionId,
      fingerprint: deps.fingerprint,
      pcConsole: pcSockets.has(ws),
      ...(deviceId ? { deviceId } : {}),
      deviceRole: devScope?.role ?? "admin",
      allowedBotIds: devScope?.allowedBotIds ?? null,
      // Only the first pairing by code, and a legacy token, carry a token. A proof never does.
      ...(opts.token ? { token: opts.token } : {}),
      rungs: deps.rungs?.() ?? [],
      remoteAccess: deps.remoteAccess?.status() ?? null,
      releaseWatch: deps.releaseWatch?.status() ?? null,
      remote: { gist: deps.remotePublisher?.gistId() ?? null },
      prefs,
      bestLeg: snap?.bestLeg ?? null,
      legs: snap?.legs ?? [],
      models: snap?.models ?? [],
      usage: snap?.usage?.products?.length ? snap.usage : fastInitialUsage(),
      pickedModel: snap?.pickedModel ?? null,
      chatUsage: queryCostLeaderboard().chatUsage,
      uiSettings: readUiSettings(),
    });
    if (opts.sealWith && opts.token) setSessionKey(ws, opts.sealWith);
    deps.onPhonePaired?.(ws);
    // The new phone needs its own file in the gist. Not awaited: the reply above is already on its way.
    void deps.remotePublisher?.refresh().catch(() => undefined);
    void legsSnapshot()
      .then(async (fresh) => {
        if (!sockets.has(ws)) return;
        const ladderAa = (await liveLadders().catch(() => null)) ?? undefined;
        if (!sockets.has(ws)) return;
        send(
          ws,
          statusReply({
            fingerprint: deps.fingerprint,
            snap: fresh,
            ladderAa,
            remoteAccess: deps.remoteAccess?.status() ?? null,
            releaseWatch: deps.releaseWatch?.status() ?? null,
            remoteGist: deps.remotePublisher?.gistId() ?? null,
          }),
        );
      })
      .catch((err) => {
        console.warn("[iris:pair] background legsSnapshot failed:", err);
      });
    pushChat(ws);
  };

  /** Device management requests: allowed from the PC console or any device explicitly granted `role: "admin"`. */
  const DEVICE_ADMIN = new Set([
    "devices_list",
    "device_disconnect",
    "device_remove",
    "pair_decide",
    "pair_code_new",
    "pair_invite_create",
    "pair_invite_revoke",
  ]);

  /** A phone that is not the PC's own waits for the PC's Allow, unless approval is switched off. */
  const requiresApproval = (info: ConnInfo | undefined): boolean =>
    requireApproval && !isPcConnection(info ?? { headers: {}, remote: undefined });

  /** Sends a pairing approval event only to connected PC consoles and admin devices. */
  const broadcastToDeviceAdmins = (payload: unknown): void => {
    for (const s of sockets) {
      if (s.readyState !== s.OPEN) continue;
      const id = socketDevice.get(s) ?? "";
      if (pcSockets.has(s) || (id && isExplicitAdmin(id))) {
        send(s, payload);
      }
    }
  };

  /** Holds a phone that gave a valid code until the PC allows or denies it, or the window ends. False when the list is full. */
  const holdForApproval = (
    ws: WebSocket,
    label: string,
    complete: (token: string) => Promise<void>,
  ): boolean => {
    let requestId = "";
    const request = deviceRequests.add(label, (outcome) => {
      if (requestId) broadcastToDeviceAdmins({ type: "pair_approval_resolved", id: requestId });
      if (outcome === "allow") {
        void issueDeviceToken(files.devices, label)
          .then(complete)
          .catch(() => send(ws, { type: "error", reason: "pair_failed" }));
        return;
      }
      const reason = outcome === "deny" ? "pair_denied" : "pair_timeout";
      recordPairTiming({ reply: "refused", reason, ms: 0, byToken: false });
      send(ws, { type: "error", reason });
      ws.close(1000, reason);
    });
    if (!request) return false;
    requestId = request.id;
    pending.release(ws);
    ws.once("close", () => {
      if (deviceRequests.drop(request.id)) {
        broadcastToDeviceAdmins({ type: "pair_approval_resolved", id: request.id });
      }
    });
    send(ws, { type: "pair_pending", waitMs: APPROVAL_TTL_MS });
    publishTurnNotice(
      "Iris · Device Pairing Request",
      `${request.label || "A device"} is waiting for approval. Open Iris to click Allow or Deny.`,
    );
    broadcastToDeviceAdmins({
      type: "pair_approval_requested",
      id: request.id,
      label: request.label,
      requestedAt: request.requestedAt,
      expiresAt: request.expiresAt,
    });
    return true;
  };

  /** Answers device management requests from the PC console or an explicitly scoped admin device. */
  const handleDeviceAdmin = async (ws: WebSocket, msg: InMsg): Promise<void> => {
    const callerId = socketDevice.get(ws) ?? "";
    if (!pcSockets.has(ws) && !(callerId && isExplicitAdmin(callerId))) {
      send(ws, { type: "error", reason: "pc_only" });
      return;
    }
    if (msg.type === "devices_list") {
      const live = new Set<string>();
      for (const s of sockets) {
        const id = socketDevice.get(s);
        if (id && s.readyState === s.OPEN) live.add(id);
      }
      const withKey = new Set(mediaKeyDeviceIds());
      const scopes = listDeviceScopes();
      const scopeById = new Map(scopes.map((s) => [s.deviceId, s]));
      const devices = await listDeviceRecords(files.devices);
      const code = pairCodes.current();
      const enriched = devices.map((d) => {
        const sc = scopeById.get(d.id);
        return {
          ...d,
          live: live.has(d.id),
          mediaKey: withKey.has(d.id),
          isCurrent: d.id === callerId,
          role: sc?.role ?? "admin",
          allowedBotIds: sc?.allowedBotIds ?? null,
        };
      });
      // Always include live, current, and explicitly scoped devices; cap stale offline entries so 2s refreshes stay fast.
      const keep = enriched.filter((d) => d.live || d.isCurrent || scopeById.has(d.id));
      const keepIds = new Set(keep.map((d) => d.id));
      const offline = enriched
        .filter((d) => !keepIds.has(d.id))
        .sort(
          (a, b) => Date.parse(b.lastSeenAt || b.pairedAt) - Date.parse(a.lastSeenAt || a.pairedAt),
        )
        .slice(0, 30);
      send(ws, {
        type: "devices",
        devices: [...keep, ...offline],
        totalDevices: enriched.length,
        pending: deviceRequests.list().map((p) => ({
          id: p.id,
          label: p.label,
          requestedAt: p.requestedAt,
          expiresAt: p.expiresAt,
        })),
        code: { value: code.value, expiresAt: code.expiresAt },
        invites: listActiveInvites(),
        scopes,
      });
      return;
    }
    if (msg.type === "pair_code_new") {
      const code = pairCodes.refresh();
      send(ws, { type: "pair_code", code: { value: code.value, expiresAt: code.expiresAt } });
      return;
    }
    if (msg.type === "pair_invite_create") {
      const invite = createPairInvite({
        role: msg.role ?? "bot_guest",
        allowedBotIds: msg.allowedBotIds,
        label: msg.label,
        ttlMs: msg.ttlMs,
      });
      send(ws, { type: "pair_invite_created", invite, invites: listActiveInvites() });
      return;
    }
    if (msg.type === "pair_invite_revoke") {
      const id = String(msg.id ?? "");
      const ok = revokePairInvite(id);
      send(ws, { type: "pair_invite_revoked", id, ok, invites: listActiveInvites() });
      return;
    }
    if (msg.type === "pair_decide") {
      const id = String(msg.id ?? "");
      const allow = msg.allow === true;
      const ok = deviceRequests.decide(id, allow);
      send(ws, { type: "pair_decided", id, allow, ok });
      if (ok) broadcastToDeviceAdmins({ type: "pair_approval_resolved", id });
      return;
    }
    if (msg.type === "device_disconnect") {
      const id = String(msg.id ?? "");
      let closed = 0;
      for (const s of [...sockets]) {
        if (socketDevice.get(s) !== id) continue;
        sockets.delete(s);
        s.close(1000, "device_disconnected");
        closed += 1;
      }
      send(ws, { type: "device_disconnected", id, ok: true, closed });
      return;
    }
    if (msg.type === "device_remove") {
      const id = String(msg.id ?? "");
      const removed = await removeDeviceRecord(id, files.devices);
      if (!removed) {
        send(ws, { type: "device_removed", id, ok: false, closed: 0, mediaKeysRemoved: 0 });
        return;
      }
      let closed = 0;
      for (const s of [...sockets]) {
        if (socketDevice.get(s) !== id) continue;
        sockets.delete(s);
        s.close(1000, "device_removed");
        closed += 1;
      }
      const mediaKeysRemoved = await removeMediaRecipientsFor(id);
      removeDeviceScope(id);
      send(ws, { type: "device_removed", id, ok: true, closed, mediaKeysRemoved });
    }
  };

  /** A proof is checked against each stored token. A six-digit code works on the LAN only, never through a tunnel. */
  const handlePair = async (ws: WebSocket, msg: Extract<InMsg, { type: "pair" }>) => {
    const startedAt = Date.now();
    const challenge = challenges.get(ws);
    const remote = challenge ? clientAddress(challenge.info) : "";
    const refuse = (reason: string, byToken: boolean) => {
      failures.fail(remote);
      recordPairTiming({ reply: "error", reason, ms: Date.now() - startedAt, byToken });
      send(ws, { type: "error", reason });
    };
    // A turn-away before any check is not a failed proof or code, but it is written down too: no refusal is silent.
    const turnAway = (reason: string) => {
      const byToken = typeof msg.proof === "string" || typeof msg.token === "string";
      recordPairTiming({ reply: "refused", reason, ms: Date.now() - startedAt, byToken });
      send(ws, { type: "error", reason });
    };
    if (failures.blocked(remote)) {
      turnAway("too_many_attempts");
      return;
    }
    if (typeof msg.proof === "string") {
      if (!challenge) {
        turnAway("no_challenge");
        return;
      }
      const device = await matchDeviceProof(msg.proof, challenge.hex, files.devices);
      if (!device) {
        refuse("proof_mismatch", true);
        return;
      }
      failures.clear(remote);
      // Written before the reply, so the publication that admitPhone starts ranks this phone among the most recently seen.
      await touchDevice(device.token, files.devices);
      await admitPhone(ws, startedAt, {
        byToken: true,
        sealWith: sessionKeyFor(device.token, challenge.hex),
        deviceId: deviceIdOf(device.token),
      });
      return;
    }
    if (typeof msg.invite === "string") {
      if (!challenge) {
        turnAway("no_challenge");
        return;
      }
      if (!newDevices.allow(remote)) {
        turnAway("too_many_pairs");
        return;
      }
      const invite = consumePairInvite(msg.invite);
      if (!invite) {
        refuse("invite_invalid_or_expired", false);
        return;
      }
      failures.clear(remote);
      const label = cleanLabel(msg.label || invite.label || "Guest Device");
      const token = await issueDeviceToken(files.devices, label);
      const newDevId = deviceIdOf(token);
      setDeviceScope(newDevId, invite.role, label, invite.allowedBotIds);
      await admitPhone(ws, startedAt, {
        byToken: false,
        token,
        sealWith: sessionKeyFor(token, challenge.hex),
        deviceId: newDevId,
      });
      return;
    }
    if (typeof msg.code === "string") {
      if (viaTunnel(challenge?.info.headers ?? {})) {
        turnAway("code_needs_lan");
        return;
      }
      const status = pairCodes.check(msg.code);
      if (status !== "ok") {
        refuse(codeRefusal(status), false);
        return;
      }
      if (!challenge) {
        turnAway("no_challenge");
        return;
      }
      if (!newDevices.allow(remote)) {
        turnAway("too_many_pairs");
        return;
      }
      failures.clear(remote);
      const complete = (token: string) =>
        admitPhone(ws, startedAt, {
          byToken: false,
          token,
          sealWith: sessionKeyFor(token, challenge.hex),
        });
      if (!requiresApproval(challenge.info)) {
        await complete(await issueDeviceToken(files.devices, msg.label));
        return;
      }
      if (!holdForApproval(ws, cleanLabel(msg.label), complete)) {
        turnAway("too_many_pending");
        return;
      }
      pairCodes.spend(msg.code);
      return;
    }
    if (typeof msg.token === "string") {
      // Legacy: a plaintext token. Refused unless IRIS_LEGACY_PLAINTEXT_PAIR=1, because the token would cross the wire.
      if (!legacyPlainPair) {
        turnAway("legacy_pair_disabled");
        return;
      }
      if (!(await deviceTokenOk(msg.token, files.devices))) {
        refuse("fingerprint_mismatch", true);
        return;
      }
      failures.clear(remote);
      await admitPhone(ws, startedAt, { byToken: true, token: msg.token });
      return;
    }
    turnAway("bad_pair");
  };

  // A message that fails inside is answered with host_error (see host-error.ts), never left to reject.
  // The last prompt this host routed, for "Run on a stronger model".
  let lastRun: LastRun | null = null;
  const dispatch = async (ws: WebSocket, text: string) => {
    let msg: InMsg;
    try {
      msg = JSON.parse(text) as InMsg;
    } catch {
      send(ws, { type: "error", reason: "bad_json" });
      return;
    }

    if (msg.type === "approval" && paired.has(ws)) {
      const ok = msg.id ? settleApproval(msg.id, msg.decision) : false;
      send(ws, { type: "approval_result", id: msg.id ?? null, ok, decision: msg.decision });
      return;
    }

    if (msg.type === "pair_spake2") {
      const challenge = challenges.get(ws);
      const remote = clientAddress(challenge?.info ?? { headers: {}, remote: undefined });
      if (failures.blocked(remote)) {
        send(ws, { type: "error", reason: "rate_limited" });
        return;
      }
      if (viaTunnel(challenge?.info.headers ?? {})) {
        send(ws, { type: "error", reason: "code_needs_lan" });
        return;
      }
      if (typeof msg.shareP === "string") {
        try {
          const code = pairCodes.current().value;
          const srv = await respondSpake2Server(code, msg.shareP);
          spake2Pending.set(ws, { srv, code });
          send(ws, { type: "pair_spake2", shareV: srv.shareVHex, confirmV: srv.confirmVHex });
        } catch {
          send(ws, { type: "error", reason: "bad_pair" });
        }
        return;
      }
      if (typeof msg.confirmP === "string") {
        const held = spake2Pending.get(ws);
        spake2Pending.delete(ws);
        if (!held || !verifySpake2Client(held.srv.expectedConfirmPHex, msg.confirmP)) {
          failures.fail(remote);
          send(ws, { type: "error", reason: "fingerprint_mismatch" });
          return;
        }
        const status = pairCodes.check(held.code);
        if (status !== "ok") {
          failures.fail(remote);
          send(ws, { type: "error", reason: codeRefusal(status) });
          return;
        }
        if (!newDevices.allow(remote)) {
          send(ws, { type: "error", reason: "too_many_pairs" });
          return;
        }
        failures.clear(remote);
        const complete = async (token: string) => {
          setSessionKey(ws, held.srv.sessionKey);
          await admitPhone(ws, Date.now(), { byToken: false, token });
        };
        if (requiresApproval(challenge?.info)) {
          if (!holdForApproval(ws, "Phone", complete)) {
            send(ws, { type: "error", reason: "too_many_pending" });
            return;
          }
          pairCodes.spend(held.code);
          return;
        }
        await complete(await issueDeviceToken(files.devices));
        return;
      }
      send(ws, { type: "error", reason: "bad_pair" });
      return;
    }

    if (msg.type === "pair") {
      await handlePair(ws, msg);
      return;
    }

    if (!paired.has(ws) && msg.type !== "status") {
      // Until the phone has paired, only the status snapshot is answered.
      send(ws, { type: "error", reason: "not_paired" });
      return;
    }

    const deviceId = socketDevice.get(ws);
    if (deviceId && !canDevicePerform(deviceId, String(msg.type || ""))) {
      send(ws, {
        type: "error",
        reason: "device_scope_denied",
        detail: `Device role does not allow "${String(msg.type || "")}".`,
      });
      return;
    }

    if (DEVICE_ADMIN.has(String(msg.type))) {
      await handleDeviceAdmin(ws, msg);
      return;
    }

    if (msg.type === "media_key") {
      // The phone's public key for sealed pictures (media-seal.ts). Only the public half is sent, and only it is kept.
      try {
        const added = await addMediaRecipient(
          String(msg.publicKey ?? ""),
          undefined,
          socketDevice.get(ws),
        );
        // Pictures kept before any device had a key are sealed now, to every device on the list.
        if (added.added)
          void imageServiceFor()
            .migrateLegacy()
            .catch(() => undefined);
        send(ws, { type: "media_key_saved", kid: added.kid, added: added.added });
      } catch (err) {
        send(ws, { type: "error", reason: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (msg.type === "cli_install" || msg.type === "cli_signin") {
      // Installs run only after the person confirms on the phone, and only the catalog's fixed commands.
      if (msg.confirmed !== true) {
        send(ws, { type: "error", reason: "not_confirmed" });
        return;
      }
      const asked =
        msg.type === "cli_signin"
          ? [msg.tool]
          : (msg.tools ?? CLI_CATALOG.filter((e) => e.recommended).map((e) => e.id));
      const ids = asked.filter((id): id is CliToolId => CLI_CATALOG.some((e) => e.id === id));
      if (ids.length === 0 || !installer.installAll(ids)) {
        send(ws, { type: "error", reason: "install_busy_or_unknown" });
      }
      return;
    }

    if (msg.type === "cli_status") {
      // Read-only: it only looks for the tools. Installs stay with the person, in their own terminal.
      send(ws, await cliStatus());
      return;
    }

    if (msg.type === "bench_list") {
      send(ws, {
        type: "bench_list_result",
        packs: listBenchPacks(),
        latest: readLatestBenchReport(),
        running: benchRunning,
      });
      return;
    }

    if (msg.type === "bench_run") {
      if (benchRunning) {
        send(ws, { type: "error", reason: "bench_busy" });
        return;
      }
      const rawLegs = Array.isArray(msg.legs) ? msg.legs : [msg.leg ?? "local"];
      const legs = rawLegs.filter(
        (l): l is BenchLeg => l === "local" || l === "venice" || l === "claude",
      );
      if (legs.length === 0) {
        send(ws, { type: "error", reason: "invalid_bench_leg" });
        return;
      }
      const packs = Array.isArray(msg.packs)
        ? (msg.packs.filter((p) => typeof p === "string") as BenchPackId[])
        : undefined;
      benchRunning = true;
      try {
        const report = await runBenchSuite({
          legs,
          packs: packs?.length ? packs : undefined,
          quick: Boolean(msg.quick),
          limitPerPack: typeof msg.limitPerPack === "number" ? msg.limitPerPack : undefined,
          localModel: typeof msg.localModel === "string" ? msg.localModel : undefined,
          veniceModel: typeof msg.veniceModel === "string" ? msg.veniceModel : undefined,
          onProgress: (result, index, total) => {
            send(ws, { type: "bench_progress", result, index, total });
          },
        });
        send(ws, { type: "bench_run_result", report });
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "bench_failed",
          detail: err instanceof Error ? err.message : String(err),
        });
      } finally {
        benchRunning = false;
      }
      return;
    }

    if (msg.type === "venice_status") {
      const stack = await checkVeniceStackStatus();
      send(ws, { type: "venice_status_result", stack });
      return;
    }

    if (msg.type === "venice_setup") {
      const result = await runVeniceAutomatedSetup(String(msg.apiKey ?? ""), fetch, (stack) => {
        send(ws, { type: "venice_status_result", stack });
      });
      send(ws, { type: "venice_setup_result", ...result });
      return;
    }

    if (msg.type === "github_auth_status") {
      const githubAuth = await probeGithubAuth({ fresh: Boolean(msg.fresh) });
      send(ws, { type: "github_auth_status_result", githubAuth });
      return;
    }

    if (msg.type === "github_auth_save_token") {
      const res = await saveGithubToken(String(msg.token ?? ""));
      send(ws, { type: "github_auth_save_result", ...res });
      if (res.ok && res.status)
        broadcast({ type: "github_auth_status_result", githubAuth: res.status });
      return;
    }

    if (msg.type === "github_auth_gh_login") {
      startGhWebLogin((ev) => {
        send(ws, { type: "github_auth_login_progress", ...ev });
        if (ev.stage === "done" && ev.status) {
          broadcast({ type: "github_auth_status_result", githubAuth: ev.status });
        }
      });
      return;
    }

    if (msg.type === "github_auth_logout") {
      const githubAuth = await clearGithubToken();
      send(ws, { type: "github_auth_status_result", githubAuth });
      broadcast({ type: "github_auth_status_result", githubAuth });
      return;
    }

    if (msg.type === "save_leg_key") {
      const envVar = String(msg.envVar ?? "");
      const apiKey = String(msg.apiKey ?? "").trim();
      if (!isLegKeyEnv(envVar) || !apiKey) {
        send(ws, {
          type: "venice_setup_result",
          ok: false,
          error: "Unsupported env var or empty key.",
        });
        return;
      }
      process.env[envVar] = apiKey;
      const steps = [`Set ${envVar} for current host session`];
      try {
        const { saveEncryptedLegKey } = await import("./os-keychain.js");
        saveEncryptedLegKey(envVar, apiKey);
        steps.push(`Saved ${envVar} encrypted at rest (no setx command-line exposure)`);
      } catch (err) {
        steps.push(
          `Could not persist encrypted key: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
      send(ws, { type: "venice_setup_result", ok: true, modelCount: 0, steps });
      return;
    }

    if (msg.type === "logout_leg") {
      const envVar = String(msg.envVar ?? "");
      if (isLegKeyEnv(envVar)) {
        delete process.env[envVar];
        try {
          const { deleteEncryptedLegKey } = await import("./os-keychain.js");
          deleteEncryptedLegKey(envVar);
        } catch {
          /* ignore */
        }
        if (process.platform === "win32") {
          try {
            const { execFile } = await import("node:child_process");
            const { promisify } = await import("node:util");
            await promisify(execFile)("reg", ["delete", "HKCU\\Environment", "/V", envVar, "/F"], {
              windowsHide: true,
            });
          } catch {
            // Removing the registry value is best-effort; the process env is already cleared.
          }
        }
      }
      const stack = await checkVeniceStackStatus();
      send(ws, {
        type: "venice_setup_result",
        ok: true,
        modelCount: 0,
        steps: [`Logged out (${envVar || msg.leg || "leg"} cleared)`],
        stack,
      });
      return;
    }

    if (msg.type === "leg_disconnect" || msg.type === "leg_connect") {
      const leg = String(msg.leg ?? "");
      if (!isDisconnectableLeg(leg)) {
        send(ws, {
          type: "leg_disconnect_result",
          ok: false,
          leg,
          detail: "That leg cannot be disconnected from Iris.",
        });
        return;
      }
      const off = setLegDisconnected(leg, msg.type === "leg_disconnect");
      if (CLI_LEGS.has(leg)) invalidateCliReadiness(leg as CliLegId);
      legsSnapshot.invalidate();
      send(ws, { type: "leg_disconnect_result", ok: true, leg, disconnected: off.includes(leg) });
      return;
    }

    if (msg.type === "setup") {
      const detail = setupLeg(msg.leg || "");
      send(ws, { type: "setup_result", leg: msg.leg ?? null, detail });
      return;
    }

    if (msg.type === "prefs") {
      let prefs: Awaited<ReturnType<typeof savePrefs>>;
      try {
        prefs = await savePrefs(
          {
            preset: msg.preset,
            model: msg.model,
            leg: msg.leg,
            approval: msg.approval,
            disabledTiers: msg.disabledTiers,
            legOrder: msg.legOrder,
            legOrderAuto: msg.legOrderAuto,
            goal: msg.goal,
            autoCommit: msg.autoCommit,
            fast: msg.fast,
          },
          files.prefs,
        );
      } catch (err) {
        // An unreadable prefs file is left as it is, and the phone is told why the change did not save.
        send(ws, {
          type: "error",
          reason: "prefs_not_saved",
          detail: err instanceof Error ? err.message : String(err),
        });
        return;
      }
      broadcast({ type: "prefs", ...prefs });
      // The model for a command-line leg is set on its own session when a prompt runs. The window is not touched.
      return;
    }

    if (msg.type === "remote_access") {
      // Only an explicit true turns the tunnel on. Anything else, a missing value included, is off.
      if (!deps.remoteAccess) {
        send(ws, { type: "error", reason: "remote_access_unavailable" });
        return;
      }
      const next = deps.remoteAccess.set(msg.enabled === true);
      broadcast({ type: "remote_access", ...next });
      return;
    }

    if (msg.type === "release_watch") {
      // Only an explicit true turns the watch on. The watch is off by default.
      if (!deps.releaseWatch) {
        send(ws, { type: "error", reason: "release_watch_unavailable" });
        return;
      }
      const next = deps.releaseWatch.set(msg.enabled === true);
      broadcast({ type: "release_watch", ...next });
      return;
    }

    if (msg.type === "ping") {
      // The phone's keep-alive. The reply is traffic in both directions, which an idle tunnel socket needs to stay open.
      send(ws, { type: "pong", ts: Date.now() });
      return;
    }

    if (msg.type === "client_error") {
      // A paired phone reports an error it caught, a crash it saved, or a manual report. Unpaired sockets cannot write.
      if (paired.has(ws)) recordError(phoneErrorEntry(msg));
      return;
    }

    if (msg.type === "prompt_failures_get") {
      if (!paired.has(ws)) {
        send(ws, { type: "error", reason: "unpaired" });
        return;
      }
      const limit = Math.max(1, Math.min(100, Number(msg.limit) || 20));
      send(ws, {
        type: "prompt_failures_result",
        latestPath: latestFailureFile(),
        logPath: promptFailureLogFile(),
        failures: readRecentPromptFailures(limit),
      });
      return;
    }

    if (msg.type === "status") {
      // Before pairing, a socket learns only that the host is here. The legs, models and usage are for paired phones.
      if (!paired.has(ws)) {
        send(ws, { type: "status", paired: false, fingerprint: deps.fingerprint });
        return;
      }
      // The legs and the AA ladders are independent. Fetch them together, and never let a ladder stall or leg throw starve usage meters.
      const ladderFast = Promise.race([
        liveLadders().then(
          (l) => l ?? undefined,
          () => undefined,
        ),
        new Promise<undefined>((resolve) => {
          const t = setTimeout(() => resolve(undefined), 2_500);
          t.unref?.();
        }),
      ]);
      const [snap, ladderAa] = await Promise.all([
        legsSnapshot().catch((err) => {
          console.warn("[iris:status] legsSnapshot failed; serving fallback usage:", err);
          return {
            legs: [],
            bestLeg: null,
            cursor: null as unknown as Awaited<ReturnType<typeof snapshotLegs>>["cursor"],
            models: [],
            poolModels: [],
            ollamaModels: [],
            ollamaAvailableModels: [],
            llamacppModels: [],
            usage: fastInitialUsage(),
            antiGroups: { geminiLeft: null, claudeLeft: null },
            pickedModel: "grok-4.7:medium",
            githubAuth: { authenticated: false, authLost: false, ghInstalled: false },
          } as Awaited<ReturnType<typeof snapshotLegs>>;
        }),
        ladderFast,
      ]);
      send(
        ws,
        statusReply({
          fingerprint: deps.fingerprint,
          snap,
          ladderAa,
          remoteAccess: deps.remoteAccess?.status() ?? null,
          releaseWatch: deps.releaseWatch?.status() ?? null,
          remoteGist: deps.remotePublisher?.gistId() ?? null,
        }),
      );
      send(ws, { type: "read_state", state: loadHostReadState() });
      return;
    }

    if (msg.type === "read_mark") {
      const parsed = ReadMarkSchema.safeParse(msg);
      if (!parsed.success) {
        send(ws, { type: "error", message: "Invalid read_mark payload" });
        return;
      }
      const { state, changed } = applyHostReadMark(parsed.data.threadKey, parsed.data.lastReadAt);
      if (changed) broadcast({ type: "read_state", state });
      else send(ws, { type: "read_state", state });
      return;
    }

    if (msg.type === "editors") {
      const hits = await searchRepoFiles(msg.query?.trim() || "");
      send(ws, { type: "editors", tabs: hits.map((name) => ({ name, label: name, disk: true })) });
      return;
    }

    if (msg.type === "file_index") {
      const target = await resolveCatalogRepo(typeof msg.repo === "string" ? msg.repo : undefined);
      const files = await listRepoFiles(target.root);
      send(ws, {
        type: "file_index",
        repo: target.root,
        repoName: target.name,
        files,
        total: files.length,
      });
      return;
    }

    if (msg.type === "changes") {
      send(ws, { type: "changes", files: await changesFor(lockPath()) });
      return;
    }

    if (msg.type === "live_edit") {
      const snap = await readLiveEditSnapshot(msg.file);
      const repoSince = readNewChatSince(lockedRepo().path);
      const events = liveFeedSince(Math.max(Number(msg.since) || 0, repoSince));
      const view = loadChatView(activeChat.get(ws), unifiedSince(ws, activeChat.get(ws)));
      const busyNow = await isAnyIdeBusy();
      // The live stream gets every step of the turn in progress; the chat only gets prompts and replies.
      const ops = splitTurns(view.items, busyNow)
        .stream.slice(-LIVE_STREAM_MAX)
        .map((it) => ({
          summary: (it.body || it.t).split("\n")[0]?.slice(0, 160) || "",
          program: it.program || "",
          time: it.time || "",
        }));
      send(ws, {
        type: "live_edit",
        ...snap,
        events,
        feedHead: liveFeedHead(),
        ops,
        busy: busyNow,
        activity: latestAntigravityActivity() || latestToolSummary(view.items),
      });
      return;
    }

    if (typeof msg.type === "string" && msg.type.startsWith("image_")) {
      rememberCloudCap(msg);
      try {
        await imageServiceFor().handle(msg as ImageMessage, (reply) => send(ws, reply));
      } catch (err) {
        send(ws, { type: "image_error", reason: err instanceof Error ? err.message : String(err) });
      }
      return;
    }

    if (msg.type === "branch_caps") {
      send(ws, { type: "branch_caps", legs: branchCaps(cliSessions, [...CLI_LEGS] as CliLegId[]) });
      return;
    }

    if (msg.type === "branch_chat") {
      const plan = planBranch(cliSessions, msg.leg, activeChat.get(ws) ?? "unified");
      if (!plan.ok) {
        send(ws, { type: "branch_chat_ack", ok: false, reason: plan.reason });
        return;
      }
      pendingBranchFrom = plan.fromChatKey;
      pendingBranchAt = branchAtMessageId(msg.atMessageId);
      pendingNewChat = true;
      activeChat.delete(ws);
      send(ws, { type: "branch_chat_ack", ok: true, repo: lockedRepo().name });
      return;
    }

    if (msg.type === "new_chat") {
      pendingBranchFrom = null;
      pendingBranchAt = null;
      pendingNewChat = true;
      activeChat.delete(ws);
      const lock = lockedRepo();
      markNewChat(Date.now(), lock.path);
      send(ws, { type: "new_chat_ack", repo: lock.name });
      await pushChat(ws);
      return;
    }

    if (msg.type === "diff") {
      const text = await readDiff(msg.name);
      send(
        ws,
        text != null
          ? { type: "diff", name: msg.name, text }
          : { type: "diff", name: msg.name, error: "no diff" },
      );
      return;
    }

    if (msg.type === "file") {
      const target = await resolveCatalogRepo(typeof msg.repo === "string" ? msg.repo : undefined);
      const file = await readNamedFile(msg.name, target.root);
      send(
        ws,
        file
          ? { type: "file", name: msg.name, repo: target.root, path: file.path, text: file.text }
          : { type: "file", name: msg.name, error: "not in workspace" },
      );
      return;
    }

    if (msg.type === "editor_focus") {
      try {
        send(
          ws,
          await editorFocusReply(msg.leg, msg.name, {
            focus: (leg, name) =>
              leg === "antigravity" ? focusAntigravityEditor(name) : focusEditorTab(name),
            list: (leg) => (leg === "antigravity" ? listAntigravityEditors() : listEditorTabs()),
          }),
        );
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "editor_focus_failed",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "slash_commands") {
      // The command list for the preview and the glossary: the locked repo's own command files, with built-in aliases.
      const lock = lockedRepo();
      const repoCmds = lock ? commandList(repoCommandFiles(lock.path)) : [];
      const seen = new Set(repoCmds.map((c) => c.name));
      const extras = BUILTIN_SLASH_ALIASES.filter((a) => !seen.has(a.name));
      const commands = [...repoCmds, ...extras].sort((a, b) => a.name.localeCompare(b.name));
      send(ws, { type: "slash_commands", commands });
      return;
    }

    if (msg.type === "repos") {
      const lock = lockedRepo();
      const rows = (await listRepoCatalog(lock)).map((r) => ({
        ...r,
        busy: Boolean(r.path && repoTurnBusy(r.path)),
      }));
      send(ws, { type: "repos", lock, repos: rows });
      return;
    }

    if (msg.type === "repo_lock") {
      try {
        const prev = lockedRepo().path;
        const lock = setLockedRepo(msg.path);
        if (prev !== lock.path) {
          const saved = readRepoChatState(lock.path);
          if (saved?.activeChatId) {
            activeChat.set(ws, saved.activeChatId);
          } else if (saved && typeof saved.since === "number" && saved.since > 0) {
            activeChat.delete(ws);
          } else {
            pendingNewChat = true;
            activeChat.delete(ws);
            saveRepoChatState(lock.path, { activeChatId: null, since: Date.now() });
          }
        }
        const rows = (await listRepoCatalog(lock)).map((r) => ({
          ...r,
          busy: Boolean(r.path && repoTurnBusy(r.path)),
        }));
        broadcast({ type: "repos", lock, repos: rows });
        for (const sock of sockets) {
          if (prev !== lock.path) {
            const saved = readRepoChatState(lock.path);
            if (saved?.activeChatId) activeChat.set(sock, saved.activeChatId);
            else activeChat.delete(sock);
          }
          void pushChat(sock, activeChat.get(sock));
        }
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "repo_lock",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "repo_clone") {
      try {
        const lock = await cloneGithubRepo(msg.slug);
        pendingNewChat = true;
        activeChat.delete(ws);
        saveRepoChatState(lock.path, { activeChatId: null, since: Date.now() });
        const rows = (await listRepoCatalog(lock)).map((r) => ({
          ...r,
          busy: Boolean(r.path && repoTurnBusy(r.path)),
        }));
        send(ws, { type: "repos", lock, repos: rows });
        await pushChat(ws);
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "repo_clone",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "repo_create") {
      try {
        const lock = await createAndCloneRepo({
          name: msg.name,
          ...(msg.description ? { description: msg.description } : {}),
          ...(typeof msg.private === "boolean" ? { isPrivate: msg.private } : {}),
        });
        pendingNewChat = true;
        activeChat.delete(ws);
        saveRepoChatState(lock.path, { activeChatId: null, since: Date.now() });
        const rows = (await listRepoCatalog(lock)).map((r) => ({
          ...r,
          busy: Boolean(r.path && repoTurnBusy(r.path)),
        }));
        send(ws, { type: "repos", lock, repos: rows });
        await pushChat(ws);
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "repo_create",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "history") {
      try {
        const [conversations, scan] = await Promise.all([
          listAllHistory(),
          scanWorkspaceImport(lockedRepo().path).catch(() => null),
        ]);
        const codexRows = (scan?.codexThreads ?? []).map((t) => ({
          id: t.id,
          title: t.title,
          project: "Codex",
        }));
        send(ws, { type: "history", conversations: [...conversations, ...codexRows] });
      } catch (err) {
        send(ws, { type: "history", conversations: [], error: String(err) });
      }
      return;
    }

    if (msg.type === "stream_history") {
      const repoSince = readNewChatSince(lockedRepo().path);
      const turns = recentStreamTurns(Number(msg.limit) || 5).filter(
        (t) => !repoSince || t.at >= repoSince,
      );
      send(ws, { type: "stream_history", turns });
      return;
    }

    if (msg.type === "chat") {
      // An explicit pick of "All sources" shows the full history. A poll (no id) keeps the New chat cut.
      if (msg.id === "unified") clearNewChat();
      if (!msg.id || msg.id === "unified") activeChat.delete(ws);
      else activeChat.set(ws, msg.id);
      if (msg.id) {
        saveRepoChatState(lockedRepo().path, {
          activeChatId: msg.id === "unified" ? null : msg.id,
        });
      }
      await pushChat(ws, activeChat.get(ws));
      return;
    }

    if (msg.type === "stop") {
      // The phone's Stop ends the command-line run, Claude run, Venice pool run, and cloud coding run in progress.
      denyAllPending("Deny");
      // The run on screen stops being busy at once, here and after a reload, even if it is still draining.
      stoppedTurnSeq = turnSeq;
      stopCliRuns();
      interruptActiveClaude();
      interruptActivePool();
      interruptActiveCloudCoding();
      setPromptStage(null);
      broadcast({ type: "plan_update", steps: [] });
      // Tell the phone the card can drop now; turnsInFlight still drains in the prompt finally block.
      broadcast({ type: "run_stopped", stillRunning: externalRunnerLabels });
      return;
    }

    if (msg.type === "rewind") {
      const repoPath = lockedRepo().path;
      const snap = msg.id
        ? getTurnSnapshot(msg.id)
        : listTurnSnapshots().find((s) => s.repoPath === repoPath);
      const res = snap
        ? await revertTurnSnapshot(snap.id)
        : await rewindToCheckpoint(msg.id, repoPath);
      if (snap && res.ok) pushFilesRefresh();
      send(ws, {
        type: "prompt_result",
        leg: "iris",
        stopReason: res.ok ? "end_turn" : "error",
        text: res.message,
        detail: res.message,
      });
      if (res.ok)
        broadcast({
          type: "checkpoint_ready",
          checkpoint: listCheckpoints(lockedRepo().path)[0] ?? null,
        });
      return;
    }

    if (msg.type === "diff_review") {
      const root = lockedRepo().path;
      send(ws, {
        type: "diff_review",
        ...(await getRepoDiffSummary(root)),
        checkpoints: listCheckpoints(root).slice(0, 8),
      });
      return;
    }

    if (msg.type === "diff_revert_file") {
      const root = lockedRepo().path;
      const res = await revertRepoFile(msg.path, root);
      send(ws, { type: "diff_action_result", action: "revert", ...res });
      send(ws, {
        type: "diff_review",
        ...(await getRepoDiffSummary(root)),
        checkpoints: listCheckpoints(root).slice(0, 8),
      });
      return;
    }

    if (msg.type === "diff_hunks") {
      send(ws, { type: "diff_hunks", hunks: await getRepoHunks(lockedRepo().path) });
      return;
    }

    if (msg.type === "diff_revert_hunk") {
      const res = await revertRepoHunk(msg.path, msg.id, lockedRepo().path);
      send(ws, { type: "diff_action_result", action: "revert", ...res });
      send(ws, { type: "diff_hunks", hunks: await getRepoHunks(lockedRepo().path) });
      return;
    }

    if (msg.type === "diff_commit") {
      const root = lockedRepo().path;
      const res = await commitRepoChanges(msg.message, root);
      send(ws, { type: "diff_action_result", action: "commit", ...res });
      send(ws, {
        type: "diff_review",
        ...(await getRepoDiffSummary(root)),
        checkpoints: listCheckpoints(root).slice(0, 8),
      });
      return;
    }

    if (msg.type === "workspace_scan") {
      send(ws, { type: "workspace_scan", ...(await scanWorkspaceImport(lockedRepo().path)) });
      return;
    }

    if (msg.type === "workspace_import") {
      send(ws, { type: "workspace_import", ...(await applyWorkspaceImport(lockedRepo().path)) });
      return;
    }

    if (msg.type === "cost_replay") {
      send(ws, { type: "cost_replay", ...runCostReplay() });
      return;
    }

    if (msg.type === "cost_leaderboard") {
      send(ws, {
        type: "cost_leaderboard",
        ...queryCostLeaderboard(),
        selfBench: readHarnessScores(),
      });
      return;
    }

    if (msg.type === "browser_resume") {
      send(ws, { type: "browser_resume_ack", ok: resolveBrowserTakeover() });
      return;
    }

    if (msg.type === "tasks_list") {
      send(ws, { type: "tasks_list_result", tasks: listShellSessionRows() });
      return;
    }

    if (msg.type === "rag_index") {
      if (msg.path) {
        const res = indexRagFolder(msg.path);
        send(ws, { type: "rag_index_result", ok: true, ...res });
      } else {
        const chunks = indexRagText(msg.source || "note", msg.content || "");
        send(ws, { type: "rag_index_result", ok: true, files: 1, chunks });
      }
      return;
    }

    if (msg.type === "rag_query") {
      send(ws, {
        type: "rag_query_result",
        hits: queryRag(String(msg.query || ""), msg.topK ?? 5),
      });
      return;
    }

    if (msg.type === "audio_briefing") {
      const out = await synthesizeAudioBriefing({
        title: msg.title || "Iris Digest",
        summary: String(msg.summary || ""),
        renderAudio: msg.renderAudio !== false,
      });
      send(ws, { type: "audio_briefing_result", ...out });
      return;
    }

    if (msg.type === "mesh_status") {
      send(ws, { type: "mesh_status_result", ...(await detectTailscaleMesh()) });
      return;
    }

    if (msg.type === "wake_on_lan") {
      send(ws, {
        type: "wake_on_lan_result",
        ...(await sendWakeOnLan(msg.mac, msg.broadcastIp, msg.port)),
      });
      return;
    }

    if (msg.type === "schedule_parse") {
      send(ws, {
        type: "schedule_parse_result",
        ...parseNaturalSchedule(msg.phrase, msg.timezone),
      });
      return;
    }

    if (msg.type === "schedule_history") {
      send(ws, { type: "schedule_history_result", entries: listRunHistory(msg.botId) });
      return;
    }

    if (msg.type === "arena_vote") {
      send(ws, { type: "arena_vote_result", ...recordArenaVote(msg) });
      return;
    }

    if (msg.type === "workflow_list") {
      send(ws, { type: "workflow_list_result", workflows: listWorkflows() });
      return;
    }

    if (msg.type === "workflow_save") {
      send(ws, { type: "workflow_list_result", workflows: saveWorkflow(msg.graph) });
      return;
    }

    if (msg.type === "workflow_run") {
      const wfId = msg.id;
      const wf = listWorkflows().find((g) => g.id === wfId);
      if (!wf) {
        send(ws, { type: "workflow_run_result", ok: false, error: "Workflow not found." });
        return;
      }
      const res = await executeWorkflowGraph(
        wf,
        async (p) =>
          (await runPoolTurn(p, undefined, { chatOnly: true, approval: "auto" })).text || "",
      );
      send(ws, { type: "workflow_run_result", ok: true, id: msg.id, ...res });
      return;
    }

    if (msg.type === "audit_export") {
      const text = exportAuditLog(msg.format || "csv");
      send(ws, {
        type: "export_reply_result",
        ok: true,
        fileName: `iris-audit.${msg.format || "csv"}`,
        mime: msg.format === "json" ? "application/json" : "text/csv",
        dataBase64: Buffer.from(text, "utf8").toString("base64"),
      });
      return;
    }

    if (msg.type === "bot_templates_get") {
      send(ws, { type: "bot_templates", templates: BOT_TEMPLATES, plugins: listIrisPlugins() });
      return;
    }

    if (msg.type === "deep_research_plan") {
      send(ws, { type: "deep_research_plan_result", steps: buildDeepResearchPlan(msg.topic) });
      return;
    }

    if (msg.type === "plugin_package") {
      const path = packageIrisPlugin(msg.name || "iris-ext", msg.files || {});
      send(ws, { type: "plugin_package_result", ok: true, path, plugins: listIrisPlugins() });
      return;
    }

    if (msg.type === "workflow_import_comfy") {
      send(ws, {
        type: "workflow_import_comfy_result",
        ...validateComfyWorkflowJson(String(msg.raw || "")),
      });
      return;
    }

    if (msg.type === "studio_resolve_prompt") {
      send(ws, {
        type: "studio_resolve_prompt_result",
        ...buildStudioPromptAndSize(String(msg.prompt || ""), msg.params as never),
      });
      return;
    }

    if (msg.type === "attachment_upload") {
      const parsed = await parseAttachmentPayload({
        fileName: String(msg.fileName || "file.bin"),
        dataBase64: String(msg.dataBase64 || ""),
        mime: msg.mime,
      });
      send(ws, { type: "attachment_upload_result", ...parsed });
      return;
    }

    if (msg.type === "connection_doctor") {
      send(ws, { type: "connection_doctor_result", ...(await runConnectionDoctor()) });
      return;
    }

    if (msg.type === "focus_search") {
      send(ws, { type: "focus_search_result", ...runFocusedSearch(msg.query, msg.focus || "web") });
      return;
    }

    if (msg.type === "custom_modes_list") {
      send(ws, { type: "custom_modes_result", modes: listCustomModes() });
      return;
    }

    if (msg.type === "custom_mode_save") {
      send(ws, { type: "custom_modes_result", modes: saveCustomMode(msg.mode) });
      return;
    }

    if (msg.type === "session_share") {
      const snap = createSharedSession(msg.chatId, msg.title, msg.items || []);
      broadcast({ type: "session_sync", chatId: msg.chatId, token: snap.token });
      send(ws, { type: "session_share_result", ...snap });
      return;
    }

    if (msg.type === "reauth_leg") {
      const legId = String(msg.leg || "").toLowerCase();
      let res: { ok: boolean; detail: string; openSetup?: boolean };
      if (legId === "claude") {
        res = await reauthClaudeCli();
      } else if (
        legId === "cursor" ||
        legId === "antigravity" ||
        legId === "grok" ||
        legId === "codex"
      ) {
        res = await reauthCliLeg(legId as CliLegId);
      } else if (
        legId === "venice" ||
        legId === "opencode" ||
        legId === "aider" ||
        legId === "cline"
      ) {
        const pool = await probePoolStatus({ fresh: true }).catch(() => ({ connected: false }));
        const veniceKey = legId === "venice" ? readVeniceKey() : "";
        const veniceLive = veniceKey
          ? await fetchVeniceLiveInventory(veniceKey).catch(() => null)
          : null;
        res = keyLegReauthOutcome({
          legId,
          keyRejected: veniceLive?.keyRejected === true,
          poolConnected: pool.connected,
          hasDeepseek: Boolean(process.env.DEEPSEEK_API_KEY?.trim()),
        });
      } else if (legId === "ollama") {
        const tags = await probeOllamaModels().catch(() => []);
        res = tags.length
          ? {
              ok: true,
              detail: `Ollama connected (${tags.length} model${tags.length === 1 ? "" : "s"}).`,
            }
          : { ok: false, detail: "Ollama has no models installed or daemon is offline." };
      } else if (legId === "github") {
        const gh = await probeGithubAuth({ fresh: true });
        res = gh.authenticated
          ? { ok: true, detail: `GitHub connected as @${gh.login || "user"}.` }
          : { ok: false, openSetup: true, detail: gh.reason || "GitHub needs authorization." };
      } else {
        res = { ok: false, detail: `Reauthorization is not supported for ${legId || "unknown"}.` };
      }
      const nextSnap = await snapshotLegs();
      const nextStatus = statusReply({
        fingerprint: deps.fingerprint,
        snap: nextSnap,
        ladderAa: (await liveLadders().catch(() => null)) ?? undefined,
        remoteAccess: deps.remoteAccess?.status() ?? null,
        releaseWatch: deps.releaseWatch?.status() ?? null,
        remoteGist: deps.remotePublisher?.gistId() ?? null,
      });
      send(ws, { ...nextStatus, type: "reauth_leg_result", leg: legId, ...res });
      broadcast(nextStatus);
      return;
    }

    if (msg.type === "local_models_list") {
      const [hw, installedTags, aaLadders] = await Promise.all([
        probeHardware({ run: defaultRunner }).catch(() => ({
          gpu: null,
          ramMb: 16384,
          cpuCores: 8,
          arch: process.arch,
          unifiedMemory: false,
          freeDiskMb: null,
          probedAt: Date.now(),
        })),
        probeOllamaModels().catch(() => []),
        liveLadders().catch(() => null),
      ]);
      const aaCoding = aaLadders?.aa_coding_agent;
      const installedSet = new Set(installedTags.map((t) => t.toLowerCase()));
      // Include a verified llama.cpp local model (e.g. Muse Glimmer 1.5 30B) so it shows Installed ✓ on Legs.
      const llamacppSel = readSelectedLlamacppModel(irisHome());
      const llamacppReady = Boolean(llamacppSel && existsSync(llamacppSel.modelPath));
      if (llamacppReady && llamacppSel) {
        installedSet.add(llamacppSel.modelId.toLowerCase());
        if (llamacppSel.modelId === "muse-glimmer-1.5-30b") {
          installedSet.add("hf.co/meta-models/muse-glimmer-1.5-30b-gguf:q4_k");
          installedSet.add("meta-models/muse-glimmer-1.5-30b");
        }
      }
      // Include models that do not fit, so an installed one that is too big can still be removed.
      const models = listFeasibleLocalModels(hw, true, aaCoding).map((m) => ({
        ...m,
        installed: installedSet.has(m.id.toLowerCase()),
      }));
      const upgrade = findBetterLocalModelUpgrade(hw, installedTags, aaCoding);
      if (upgrade) {
        const seenPath = join(irisHome(), "local-upgrade-seen.json");
        let lastSeenId = "";
        try {
          lastSeenId = JSON.parse(readFileSync(seenPath, "utf8"))?.id || "";
        } catch {
          /* first check */
        }
        if (lastSeenId !== upgrade.recommended.id) {
          try {
            writeFileSync(seenPath, JSON.stringify({ id: upgrade.recommended.id, at: Date.now() }));
          } catch {
            /* best effort */
          }
          const scoreTxt =
            upgrade.recommended.aaScore != null
              ? `AA ${upgrade.recommended.aaScore}`
              : `Score ${upgrade.recommended.backrestScore}`;
          publishTurnNotice(
            "Iris · Better Local Model Available",
            `${upgrade.recommended.label} (${scoreTxt}) fits your PC and beats ${upgrade.currentBest?.label || "your current local model"}. Open Legs to install & enable it.`,
          );
        }
      }
      // Every other local model AA has scored (open weights, from the snapshot). These have no install source yet,
      // so they are listed with their size and fit only. A model the catalog already lists is left out here.
      const catalogAaKeys = new Set(
        models.map((m) => m.aaKey).filter((k): k is string => Boolean(k)),
      );
      const snapRows = aaLocalRowsFromSnapshot(readLadderSnapshot());
      const hfRepoIds = snapRows
        .map((r) => r.huggingFaceId)
        .filter((id): id is string => Boolean(id));
      const hfScores = await fetchHfScores(hfRepoIds).catch(() => new Map<string, number>());
      const hfByKey = new Map<string, number>();
      for (const r of snapRows) {
        if (!r.huggingFaceId) continue;
        const s = hfScores.get(r.huggingFaceId.toLowerCase());
        if (s !== undefined) {
          hfByKey.set(r.name.toLowerCase(), s);
          hfByKey.set(r.huggingFaceId.toLowerCase(), s);
        }
      }
      const aaModels = aaLocalModels(snapRows, hw, catalogAaKeys, installedSet).map((m) => {
        const hfScore = hfByKey.get(m.label.toLowerCase()) ?? null;
        const glimmerInstalled =
          llamacppReady &&
          llamacppSel?.modelId === "muse-glimmer-1.5-30b" &&
          /muse glimmer 1\.5/i.test(m.label);
        return {
          ...m,
          ...(glimmerInstalled ? { installed: true } : {}),
          ...(hfScore !== null ? { hfScore } : {}),
        };
      });
      // The install, uninstall and cancel messages name a row by its id; only ids listed here resolve to a pull.
      rememberInstallRefs(aaModels);
      send(ws, { type: "local_models_result", models, aaModels, ...(upgrade ? { upgrade } : {}) });
      return;
    }

    if (msg.type === "local_model_install") {
      const source = resolveInstallSource(String(msg.modelId || ""));
      if (!source) {
        send(ws, {
          type: "local_model_install_done",
          modelId: msg.modelId,
          ok: false,
          message: "That model is no longer on the list. Refresh the Legs sheet and try again.",
        });
        return;
      }
      // Read the id once: the progress callback runs after this block's narrowing of msg has gone out of reach.
      const modelId = msg.modelId;
      const res = await installLocalModel(
        source.ref,
        (ev) => {
          send(ws, { type: "local_model_progress", ...ev, modelId });
        },
        source.importFrom,
      );
      send(ws, { type: "local_model_install_done", modelId, ...res });
      if (res.ok) {
        legsSnapshot.invalidate();
        void legsSnapshot()
          .then(async (fresh) => {
            const ladderAa = (await liveLadders().catch(() => null)) ?? undefined;
            broadcast(
              statusReply({
                fingerprint: deps.fingerprint,
                snap: fresh,
                ladderAa,
                remoteAccess: deps.remoteAccess?.status() ?? null,
                releaseWatch: deps.releaseWatch?.status() ?? null,
                remoteGist: deps.remotePublisher?.gistId() ?? null,
              }),
            );
          })
          .catch(() => undefined);
      }
      return;
    }

    if (msg.type === "local_model_cancel") {
      const ref = resolveInstallRef(String(msg.modelId || "")) ?? String(msg.modelId || "");
      const res = cancelLocalInstall(ref);
      if (!res.ok)
        send(ws, {
          type: "local_model_install_done",
          modelId: msg.modelId,
          ok: false,
          message: res.message,
        });
      return;
    }

    if (msg.type === "local_model_uninstall") {
      const requested = String(msg.modelId || "");
      const ref = resolveInstallRef(requested);
      const llamacppSel = readSelectedLlamacppModel(irisHome());
      const matchesLlamacpp =
        llamacppSel &&
        (requested.toLowerCase() === llamacppSel.modelId.toLowerCase() ||
          (ref ?? "").toLowerCase() === llamacppSel.modelId.toLowerCase() ||
          (llamacppSel.modelId === "muse-glimmer-1.5-30b" &&
            /muse[-_ ]glimmer[-_ ]1\.5/i.test(`${requested} ${ref ?? ""}`)));
      const res = matchesLlamacpp
        ? uninstallSelectedLlamacppModel(irisHome())
        : ref
          ? await uninstallLocalModel(ref)
          : {
              ok: false,
              message: "That model is no longer on the list. Refresh the Legs sheet and try again.",
            };
      send(ws, { type: "local_model_uninstall_done", modelId: msg.modelId, ...res });
      if (res.ok) {
        legsSnapshot.invalidate();
        void legsSnapshot()
          .then(async (fresh) => {
            const ladderAa = (await liveLadders().catch(() => null)) ?? undefined;
            broadcast(
              statusReply({
                fingerprint: deps.fingerprint,
                snap: fresh,
                ladderAa,
                remoteAccess: deps.remoteAccess?.status() ?? null,
                releaseWatch: deps.releaseWatch?.status() ?? null,
                remoteGist: deps.remotePublisher?.gistId() ?? null,
              }),
            );
          })
          .catch(() => undefined);
      }
      return;
    }

    if (msg.type === "voice_engines_list") {
      const engines = await Promise.all(
        rankedEngines().map(async (e) => {
          const status = await withinMs(voiceEngineStatus(e.id), VOICE_STATUS_MS, null);
          return {
            id: e.id,
            label: e.label,
            rank: e.rank,
            blurb: e.blurb,
            downloadMb: e.downloadMb,
            installed: status?.installed ?? false,
            running: status?.running ?? false,
            url: speechUrl(e.port),
          };
        }),
      );
      send(ws, { type: "voice_engines_result", engines });
      return;
    }

    if (msg.type === "voice_install") {
      const engineId = String(msg.engineId || "");
      const res = await installVoiceEngine(engineId, (ev) => {
        send(ws, { type: "voice_progress", ...ev });
      });
      send(ws, { type: "voice_install_done", engineId, ...res });
      return;
    }

    if (msg.type === "voice_start" || msg.type === "voice_stop") {
      const engineId = String(msg.engineId || "");
      let ok = true;
      if (msg.type === "voice_start") ok = await startVoiceServer(engineId);
      else stopVoiceServer();
      send(ws, { type: "voice_action_done", engineId, action: msg.type, ok });
      return;
    }

    if (msg.type === "audio_generate") {
      const out = await generateAudioClip({
        mode: String(msg.mode || "speech"),
        prompt: String(msg.prompt || ""),
        ...(typeof msg.durationSec === "number" ? { durationSec: msg.durationSec } : {}),
      });
      send(ws, { type: "audio_generated", prompt: msg.prompt, ...out });
      return;
    }

    if (msg.type === "host_restart") {
      // A restart stops every turn, so a running turn refuses unless the phone sends force after the person confirms.
      if (!deps.hostRestart) {
        send(ws, { type: "host_restart_result", ok: false, reason: "not_offered" });
        return;
      }
      // Rule R-01: a run may be writing from another process, so the stream folder counts too, not only this process's turns.
      if ((anyRepoTurnBusy() || liveStreamRuns().length > 0) && msg.force !== true) {
        send(ws, { type: "host_restart_result", ok: false, reason: "turn_running" });
        return;
      }
      // The reply is sent first; the restart helper starts the new host once this one has exited.
      send(ws, { type: "host_restart_result", ok: true });
      deps.hostRestart();
      return;
    }

    if (msg.type === "chat_generate_images") {
      const style =
        msg.useCase === "logo"
          ? "logo-vector"
          : msg.useCase === "app-design"
            ? "ui-mockup"
            : undefined;
      const enhanced = enhanceImagePrompt(msg.prompt || "", style);
      const route = detectTypographyRoute(enhanced);
      const count = Math.min(4, Math.max(1, msg.count ?? 3));
      const model = route.recommendedModel || "venice/flux-dev";
      // Runs through the image service like any image_generate; its results reach the phone as they arrive.
      // A typography picture names its text engine as the preferred engine; `model` is only for the other pictures.
      const out = await imageServiceFor()
        .handle(
          {
            type: "image_generate",
            threadId: "chat",
            prompt: enhanced,
            ...(route.recommendedModel ? { preferEngine: route.recommendedModel } : { model }),
            count,
            width: 1024,
            height: 1024,
          },
          (reply) => send(ws, reply),
        )
        .then(() => ({ ok: true }))
        .catch((err: unknown) => ({ error: err instanceof Error ? err.message : String(err) }));
      send(ws, { type: "chat_images_result", prompt: enhanced, model, count, result: out });
      return;
    }

    if (msg.type === "studio_pro_action") {
      if (msg.action === "enhance") {
        const prompt = enhanceImagePrompt(msg.prompt || "", msg.styleId);
        send(ws, {
          type: "studio_pro_result",
          action: "enhance",
          prompt,
          ...detectTypographyRoute(prompt),
        });
      } else if (msg.action === "civitai_search") {
        send(ws, {
          type: "studio_pro_result",
          action: "civitai_search",
          items: await searchCivitaiModels(msg.query || "", msg.types || "LORA"),
        });
      } else if (msg.action === "upscale_creative") {
        const spec = buildCreativeUpscalePayload({ imageId: msg.query || "" });
        send(ws, {
          type: "studio_pro_result",
          action: "upscale_creative",
          ok: Boolean(spec.imageId),
          spec,
          ...(spec.imageId ? {} : { error: "Select an image to upscale." }),
        });
      } else if (msg.action === "video_motion") {
        const spec = buildVideoMotionConfig({
          ...(msg.prompt ? { prompt: msg.prompt } : {}),
        });
        send(ws, {
          type: "studio_pro_result",
          action: "video_motion",
          ok: true,
          spec,
        });
      } else if (msg.action === "remove_bg") {
        const { removeBackgroundLocal } = await import("./image-studio.js");
        const inPath = String(msg.query || "");
        const outPath = inPath.replace(/(\.[^.]+)?$/, ".nobg.png");
        const res = await removeBackgroundLocal(inPath, outPath);
        send(ws, { type: "studio_pro_result", action: "remove_bg", ...res, outPath });
      } else if (msg.action === "export_svg") {
        const { exportSvgVectorAsync } = await import("./image-studio.js");
        const inPath = String(msg.query || "");
        const outPath = inPath.replace(/(\.[^.]+)?$/, ".svg");
        const res = await exportSvgVectorAsync(inPath, outPath);
        send(ws, { type: "studio_pro_result", action: "export_svg", ...res, outPath });
      } else {
        send(ws, {
          type: "studio_pro_result",
          action: msg.action,
          ok: false,
          error: `Unsupported studio action: ${String(msg.action || "")}`,
        });
      }
      return;
    }

    if (msg.type === "task_kill") {
      send(ws, {
        type: "task_kill_result",
        id: msg.id,
        message: killShellSession(String(msg.id || "")),
      });
      send(ws, { type: "tasks_list_result", tasks: listShellSessionRows() });
      return;
    }

    if (msg.type === "export_reply") {
      const out = await exportReplyArtifact({
        format: msg.format,
        title: msg.title,
        content: msg.content,
        svg: msg.svg,
      });
      send(ws, { type: "export_reply_result", ...out });
      return;
    }

    if (msg.type === "adversarial_review") {
      const diff = msg.diff ?? (await readDiff(lockedRepo().path)) ?? "";
      const review = await runAdversarialReview({
        authorModel: msg.authorModel || "venice/claude-fable-5-2",
        diff,
        callReviewer: async (model, prompt) => {
          const out = await runPoolTurn(prompt, model, {
            readOnly: true,
            approval: "auto",
          });
          return out.text || "";
        },
      });
      send(ws, { type: "adversarial_review_result", ...review });
      return;
    }

    if (msg.type === "revert_turn") {
      const out = await revertTurnSnapshot(String(msg.id || ""));
      send(ws, { type: "revert_turn_result", id: msg.id ?? null, ...out });
      if (out.ok) pushFilesRefresh();
      return;
    }

    if (msg.type === "undo_turn") {
      const { undoTurnToCheckpoint } = await import("./supervisor/checkpoint.js");
      const turnId = String(msg.turnId || "");
      const cpOut = await undoTurnToCheckpoint(lockedRepo().path, turnId);
      const out = cpOut.ok ? cpOut : await revertTurnSnapshot(turnId);
      send(ws, { type: "undo_turn_result", turnId: turnId || null, ...out });
      if (out.ok) pushFilesRefresh();
      return;
    }

    if (msg.type === "overrule_decision") {
      const { overruleTurboDecision } = await import("./supervisor/decider.js");
      const out = await overruleTurboDecision({
        decisionId: String(msg.decisionId || ""),
        newChoice: String(msg.newChoice || ""),
        originalPrompt: msg.originalPrompt,
      });
      send(ws, { type: "overrule_decision_result", decisionId: msg.decisionId ?? null, ...out });
      if (out.ok) pushFilesRefresh();
      return;
    }

    if (msg.type === "channels_get") {
      send(ws, { type: "channels_config", config: readChannelConfig() });
      return;
    }

    if (msg.type === "channels_save") {
      saveChannelConfig((msg.config || {}) as ChannelBridgeConfig);
      send(ws, { type: "channels_config", config: readChannelConfig(), saved: true });
      return;
    }

    if (msg.type === "channels_test") {
      const sent = await dispatchChannelAlert(
        "Iris · Test Ping",
        "Webhook channel bridge is working!",
        readChannelConfig(),
      );
      send(ws, { type: "channels_test_result", sent });
      return;
    }

    if (msg.type === "autonomy_get") {
      send(ws, {
        type: "autonomy_state",
        ...readAutonomyFiles(),
        channels: readChannelConfig(),
        skills: discoverSkills(lockedRepo().path),
      });
      return;
    }

    if (msg.type === "autonomy_save_file") {
      const res = saveAutonomyFile(String(msg.file || ""), String(msg.content ?? ""));
      send(ws, { type: "autonomy_saved", file: msg.file ?? "", ...res });
      return;
    }

    if (msg.type === "skills_list") {
      ensureStarterSkills();
      send(ws, { type: "skills_result", skills: discoverSkills(lockedRepo().path) });
      return;
    }

    if (msg.type === "skill_save") {
      try {
        const saved = saveSkillPackage(
          String(msg.name || ""),
          String(msg.description || "Custom skill"),
          String(msg.instructions || ""),
        );
        send(ws, {
          type: "skill_saved",
          ok: true,
          skill: saved,
          skills: discoverSkills(lockedRepo().path),
        });
      } catch (err) {
        send(ws, {
          type: "skill_saved",
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "skill_delete") {
      const ok = deleteSkillPackage(String(msg.name || ""));
      send(ws, { type: "skill_deleted", ok, skills: discoverSkills(lockedRepo().path) });
      return;
    }

    if (msg.type === "ui_sync_check") {
      const wwwDir = resolvePhoneWwwDir();
      if (!wwwDir) {
        send(ws, { type: "ui_sync_up_to_date", uiHash: msg.uiHash || "" });
        return;
      }
      const manifest = computeUiManifest(wwwDir);
      if (msg.uiHash && msg.uiHash === manifest.uiHash) {
        send(ws, { type: "ui_sync_up_to_date", uiHash: manifest.uiHash });
        return;
      }
      send(ws, { type: "ui_bundle", ...buildUiBundle(wwwDir) });
      return;
    }

    if (msg.type === "node_action_result") {
      settleNodeAction(String(msg.id || ""), {
        ok: Boolean(msg.ok),
        data: typeof msg.data === "string" ? msg.data : undefined,
        error: typeof msg.error === "string" ? msg.error : undefined,
      });
      return;
    }

    if (msg.type === "morning_briefing") {
      const lock = lockedRepo();
      const replay = runCostReplay();
      const budget = getBudgetSummary(0);
      send(ws, {
        type: "morning_briefing",
        repo: lock.name,
        digestCount: readDigestQueue().length,
        checkpointsCount: listCheckpoints(lock.path).length,
        savedUsd30d: budget.savedUsd30d,
        turns30d: budget.turns30d,
        streakDays: replay.streakDays,
      });
      return;
    }

    if (msg.type === "preview_probe") {
      send(ws, { type: "preview_probe", ports: await probeDevPorts() });
      return;
    }

    if (msg.type === "preview_fetch") {
      send(ws, { type: "preview_fetch", ...(await fetchDevPreview(msg.port, msg.path)) });
      return;
    }

    if (msg.type === "bots_list") {
      send(ws, {
        type: "bots_list",
        bots: deviceId ? filterBotsForDevice(deviceId, botsWithUsage()) : botsWithUsage(),
      });
      return;
    }

    if (msg.type === "bot_save") {
      let bot: ReturnType<typeof saveBot>;
      try {
        bot = saveBot(msg);
      } catch (err) {
        // Rule R-06: a refused save says why; the owner's text is not cut.
        send(ws, { type: "error", reason: err instanceof Error ? err.message : String(err) });
        return;
      }
      broadcast({ type: "bots_list", bots: botsWithUsage(), saved: bot });
      return;
    }

    if (msg.type === "bot_delete") {
      deleteBot(msg.id);
      broadcast({ type: "bots_list", bots: botsWithUsage() });
      return;
    }

    if (msg.type === "bot_stop") {
      if (deviceId && !canDeviceAccessBot(deviceId, msg.id)) {
        send(ws, { type: "error", reason: "device_scope_denied", detail: "Bot access denied." });
        return;
      }
      const ctrl = activeBotAborts.get(msg.id);
      if (ctrl) {
        ctrl.abort();
        activeBotAborts.delete(msg.id);
      }
      broadcast({ type: "bot_busy", id: msg.id, busy: false });
      return;
    }

    if (msg.type === "bot_branch") {
      const branchSrcId = msg.id;
      const src = listBots().find((b) => b.id === branchSrcId);
      if (!src) return;
      const { id: _dropId, ...rest } = src;
      void _dropId;
      const cloned = saveBot({
        ...rest,
        name: `${src.name} (branch)`.slice(0, 60),
      });
      const hist = readBotThread(src.id, 1000);
      const cutIdx = typeof msg.idx === "number" ? msg.idx : msg.index;
      const cut = typeof cutIdx === "number" && cutIdx >= 0 ? hist.slice(0, cutIdx + 1) : hist;
      for (const e of cut) appendBotThread(cloned.id, e);
      broadcast({ type: "bots_list", bots: botsWithUsage(), saved: cloned });
      send(ws, { type: "bot_thread", id: cloned.id, entries: readBotThread(cloned.id, 1000) });
      return;
    }

    if (msg.type === "bot_run") {
      const botRunId = msg.id;
      if (deviceId && !canDeviceAccessBot(deviceId, botRunId)) {
        send(ws, { type: "error", reason: "device_scope_denied", detail: "Bot access denied." });
        return;
      }
      const bot = listBots().find((b) => b.id === botRunId);
      if (!bot) {
        send(ws, { type: "error", reason: "bot_not_found", detail: "Bot not found." });
        return;
      }
      const temporary = msg.temporary === true;
      const attachedFiles = Array.isArray(msg.files)
        ? msg.files
            .filter((f) => f && typeof f.name === "string" && typeof f.content === "string")
            .slice(0, 6)
        : [];
      const pictures = Array.isArray(msg.images) ? msg.images : [];
      const shown = pictures.length
        ? `${msg.text}\n[${pictures.length} image${pictures.length === 1 ? "" : "s"} attached]`
        : msg.text;
      if (!temporary) {
        appendBotThread(bot.id, { role: "user", text: shown });
        broadcast({ type: "bot_thread", id: bot.id, entries: readBotThread(bot.id, 1000) });
      }
      const abortCtrl = new AbortController();
      activeBotAborts.set(bot.id, abortCtrl);
      broadcast({ type: "bot_busy", id: bot.id, busy: true });
      // The reply is shown as it is written. The phones get it at most every 250 milliseconds, and the end of the turn at once.
      const live = liveReplySender((state) => {
        if (state) liveBotReplies.set(bot.id, state);
        else liveBotReplies.delete(bot.id);
        broadcast({ type: "bot_live", id: bot.id, live: state });
      });
      const botTurnText =
        bot.id === "chefbot1" || /\bchef\b/i.test(bot.name)
          ? `${kitchenPromptSummary()}\n\n${msg.text}`
          : msg.text;
      const result = await runBotTurn({
        bot,
        text: botTurnText,
        images: pictures,
        temporary,
        files: attachedFiles,
        sourcesOnly: msg.sourcesOnly === true,
        deepResearch: msg.deepResearch === true,
        signal: abortCtrl.signal,
        approve: askBotApproval,
        chain: [bot.id],
        budget: newBotCallBudget(),
        listBots,
        onPeer: (p) => {
          if (!temporary) recordPeerAnswer(bot.id, p);
        },
        onLive: (state) => live.update(state),
      }).finally(() => {
        if (activeBotAborts.get(bot.id) === abortCtrl) activeBotAborts.delete(bot.id);
        live.update(null);
      });
      broadcast({ type: "bot_busy", id: bot.id, busy: false });
      if (!result.ok) {
        if (!temporary) {
          appendBotThread(bot.id, {
            role: "bot",
            text: `Could not get a reply: ${result.error}`,
            ok: false,
            timing: result.timing,
          });
          broadcast({ type: "bot_thread", id: bot.id, entries: readBotThread(bot.id, 1000) });
        }
        const failTitle = `Iris · ${bot.name} (failed)`;
        const failBody = result.error.slice(0, 180) || "Bot run failed";
        publishTurnNotice(failTitle, failBody);
        broadcast({
          type: "bot_unread",
          id: bot.id,
          name: bot.name,
          title: failTitle,
          body: failBody,
        });
        return;
      }
      const reply = result.reply;
      if (!temporary) {
        appendBotThread(bot.id, {
          role: "bot",
          text: reply.text,
          model: reply.model,
          why: reply.why,
          costUsd: reply.usage.costUsd,
          ok: true,
          attachments: reply.documents.length ? reply.documents : undefined,
          timing: reply.timing,
          thinking: reply.thinking,
          activity: reply.activity,
        });
        broadcast({
          type: "bot_thread",
          id: bot.id,
          entries: readBotThread(bot.id, 1000),
          speak: true,
        });
      } else {
        send(ws, {
          type: "bot_temp_reply",
          id: bot.id,
          text: reply.text,
          model: reply.model,
          why: reply.why,
          costUsd: reply.usage.costUsd,
        });
      }
      broadcast({ type: "bot_files", id: bot.id, files: listBotWorkspaceAndDocs(bot.id) });
      broadcast({ type: "bots_list", bots: botsWithUsage() });
      const botTitle = `Iris · ${bot.name}`;
      const botBody = reply.text.slice(0, 180) || "Reply ready";
      publishTurnNotice(botTitle, botBody);
      broadcast({ type: "bot_unread", id: bot.id, name: bot.name, title: botTitle, body: botBody });
      broadcast({
        type: "turn_complete",
        leg: "pool",
        model: bot.name,
        botId: bot.id,
        text: botBody,
      });
      pushFilesRefresh();
      send(ws, {
        type: "prompt_result",
        leg: "pool",
        model: `${bot.name} (${reply.model})`,
        turnUsage: reply.usage,
        stopReason: reply.stopReason,
        text: reply.text,
        detail: reply.text.slice(0, 4000),
      });
      return;
    }

    if (msg.type === "bot_thread") {
      if (deviceId && !canDeviceAccessBot(deviceId, msg.id)) {
        send(ws, { type: "error", reason: "device_scope_denied", detail: "Bot access denied." });
        return;
      }
      send(ws, {
        type: "bot_thread",
        id: msg.id,
        entries: readBotThread(msg.id, 1000),
        live: liveBotReplies.get(msg.id) ?? null,
      });
      send(ws, { type: "bot_files", id: msg.id, files: listBotWorkspaceAndDocs(msg.id) });
      return;
    }

    if (msg.type === "bot_thread_clear") {
      clearBotThread(msg.id);
      broadcast({ type: "bot_thread", id: msg.id, entries: [] });
      return;
    }

    if (msg.type === "document_get") {
      if (deviceId && !canDeviceAccessBot(deviceId, msg.botId)) {
        send(ws, { type: "error", reason: "device_scope_denied", detail: "Bot access denied." });
        return;
      }
      const doc = readBotDocument(msg.botId, msg.id);
      if (!doc.ok) {
        send(ws, { type: "error", reason: "document_not_found", detail: doc.error });
        return;
      }
      send(ws, {
        type: "document_data",
        id: msg.id,
        filename: doc.filename,
        mime: doc.mime,
        base64: doc.bytes.toString("base64"),
        ...(msg.inline ? { inline: true } : {}),
      });
      return;
    }

    if (
      await handleKitchenMessage(
        msg as { type: string } & Record<string, unknown>,
        (p) => send(ws, p),
        (p) => broadcast(p),
      )
    ) {
      return;
    }

    if (
      await handleBotExtraMessage(
        msg as { type: string } & Record<string, unknown>,
        (p) => send(ws, p),
        (p) => broadcast(p),
        {
          onGroupDispatch: async (groupId, text) => {
            const grp = listBotGroups().find((g) => g.id === groupId);
            if (!grp) return;
            const members = listBots().filter((b) => grp.botIds.includes(b.id));
            // Support @mention routing inside multi-bot rooms (B-032).
            const mentioned = members.filter((b) =>
              text.toLowerCase().includes(`@${b.name.toLowerCase()}`),
            );
            const targets = mentioned.length ? mentioned : members;
            for (const member of targets) {
              const out = await runBotTurn({
                bot: member,
                text,
                approve: askBotApproval,
                chain: [member.id],
                budget: newBotCallBudget(),
                listBots,
                onPeer: () => {},
              }).catch((err) => ({
                ok: false as const,
                error: err instanceof Error ? err.message : String(err),
              }));
              appendGroupMessage(groupId, {
                sender: member.name,
                role: "bot",
                text: out.ok ? out.reply.text : `Error: ${out.error}`,
              });
              broadcast({
                type: "bot_group_thread",
                groupId,
                messages: readGroupMessages(groupId),
              });
            }
          },
        },
      )
    ) {
      return;
    }

    if (
      await handleCodeIntelMessage(msg as { type: string } & Record<string, unknown>, (p) =>
        send(ws, p),
      )
    ) {
      return;
    }

    if (
      await handleRulesMessage(msg as { type: string } & Record<string, unknown>, (p) =>
        send(ws, p),
      )
    ) {
      return;
    }

    if (
      await handleToolQueryMessage(msg as { type: string } & Record<string, unknown>, (p) =>
        send(ws, p),
      )
    ) {
      return;
    }

    if (
      await handleCodeExtraMessage(msg as { type: string } & Record<string, unknown>, (p) =>
        send(ws, p),
      )
    ) {
      return;
    }

    if (msg.type === "ladder_snapshot") {
      // The snapshot the host reads for routing. The apps draw the newer of it and their bundled copy (null: the bundled copy).
      send(ws, { type: "ladder_snapshot", snapshot: readLadderSnapshot() });
      return;
    }

    if (msg.type === "bot_ladder") {
      const avail = (await probePoolStatus()).models;
      const seen = new Set<string>();
      const ladder = (["chat", "research", "reasoning", "fast"] as const).flatMap((arch) =>
        rankVeniceBotModels(arch, avail)
          .slice(0, 4)
          .filter((m) => {
            if (seen.has(m.modelId)) return false;
            seen.add(m.modelId);
            return true;
          }),
      );
      send(ws, { type: "bot_ladder", ladder });
      return;
    }

    if (msg.type === "bot_save_bundle") {
      const savedBot = saveBot(msg.bot);
      if (msg.deleteScheduleId) deleteSchedule(msg.deleteScheduleId);
      if (msg.schedule) {
        saveSchedule({ ...msg.schedule, botId: savedBot.id, model: savedBot.model });
      }
      broadcast({ type: "bots_list", bots: botsWithUsage(), saved: savedBot });
      broadcast({ type: "schedules_list", schedules: listSchedules() });
      return;
    }

    if (msg.type === "routines_list") {
      send(ws, { type: "routines_list", routines: listRoutines() });
      return;
    }

    if (msg.type === "feed_page") {
      const readState = loadHostReadState();
      const page = feedPage({ cursor: msg.cursor ?? null, limit: msg.limit });
      const unreadCount = unreadFeedCount(readState["feed:all"] ?? 0);
      send(ws, { type: "feed_page_result", ...page, unreadCount, append: Boolean(msg.cursor) });
      return;
    }

    if (msg.type === "stt_status") {
      send(ws, { type: "stt_status_result", ...sttDaemon.status() });
      return;
    }

    if (msg.type === "stt_start") {
      void sttDaemon.start().then((status) => send(ws, { type: "stt_status_result", ...status }));
      return;
    }

    if (msg.type === "stt_cleanup") {
      const reqId = typeof msg.reqId === "string" ? msg.reqId : undefined;
      void polishTranscript(msg.text || "", {
        enabled: msg.enabled !== false,
        llmFn: createDefaultCleanupLlm(),
        timeoutMs: 5_000,
      }).then((result) =>
        send(ws, { type: "stt_cleanup_result", ...(reqId ? { reqId } : {}), ...result }),
      );
      return;
    }

    if (msg.type === "feed_action") {
      const feedId = msg.id;
      const item = readFeedEvents().find(
        (ev) => ev.hash === feedId || String(ev.seq) === String(feedId),
      );
      if (!item) {
        send(ws, {
          type: "feed_action_result",
          ok: false,
          action: msg.action,
          id: msg.id,
          error: "Feed item not found.",
        });
        return;
      }
      const valid = new Set<FeedQuickAction>([
        "approve",
        "deny",
        "run-now",
        "retry-model",
        "open-thread",
      ]);
      if (!valid.has(msg.action as FeedQuickAction)) {
        send(ws, {
          type: "feed_action_result",
          ok: false,
          action: msg.action,
          id: msg.id,
          error: "Unknown feed action.",
        });
        return;
      }
      const out = await dispatchFeedQuickAction(msg.action as FeedQuickAction, item, {
        settleApproval,
        runRoutineNow: async (id) => {
          await routineRunner().runNow(id);
          broadcast({ type: "routines_list", routines: listRoutines() });
        },
        retryModel: () => undefined,
        openThread: (actor, feedItemId) => {
          send(ws, { type: "feed_open_thread", actor, id: feedItemId });
        },
        routeTurn: () => undefined,
      });
      send(ws, { type: "feed_action_result", ...out, action: msg.action, id: msg.id });
      return;
    }

    if (msg.type === "feed_comment") {
      const feedId = msg.id;
      const item = readFeedEvents().find(
        (ev) => ev.hash === feedId || String(ev.seq) === String(feedId),
      );
      if (!item) {
        send(ws, { type: "feed_comment_result", ok: false, error: "Feed item not found." });
        return;
      }
      const res = await handleFeedComment(item, msg.text, {
        settleApproval,
        runRoutineNow: async (id) => {
          await routineRunner().runNow(id);
        },
        retryModel: () => undefined,
        openThread: (actor, feedItemId) => {
          send(ws, { type: "feed_open_thread", actor, id: feedItemId });
        },
        routeTurn: async ({ actor, text, feedItemId }) => {
          const targetBot = listBots().find((b) => b.id === actor || b.name === actor);
          if (!targetBot) return;
          const promptText = `[Feed #${feedItemId}] ${text}`;
          appendBotThread(targetBot.id, { role: "user", text: promptText });
          broadcast({
            type: "bot_thread",
            id: targetBot.id,
            entries: readBotThread(targetBot.id, 1000),
          });
          broadcast({ type: "bot_busy", id: targetBot.id, busy: true });
          try {
            const result = await runBotTurn({
              bot: targetBot,
              text: promptText,
              approve: askBotApproval,
              chain: [targetBot.id],
              budget: newBotCallBudget(),
              listBots,
              onPeer: (p) => recordPeerAnswer(targetBot.id, p),
            });
            if (result.ok) {
              const reply = result.reply;
              appendBotThread(targetBot.id, {
                role: "bot",
                text: reply.text,
                model: reply.model,
                why: reply.why,
                costUsd: reply.usage.costUsd,
                ok: true,
                attachments: reply.documents.length ? reply.documents : undefined,
                timing: reply.timing,
                thinking: reply.thinking,
                activity: reply.activity,
              });
            } else {
              appendBotThread(targetBot.id, {
                role: "bot",
                text: `Could not get a reply: ${result.error}`,
                ok: false,
                timing: result.timing,
              });
            }
          } finally {
            broadcast({ type: "bot_busy", id: targetBot.id, busy: false });
            broadcast({
              type: "bot_thread",
              id: targetBot.id,
              entries: readBotThread(targetBot.id, 1000),
            });
          }
        },
      });
      send(ws, { type: "feed_comment_result", ...res });
      return;
    }

    const sendLedger = (target: WebSocket | null, extra: Record<string, unknown> = {}) => {
      const rows = listLedgerRows();
      const audit = runLedgerAudit({
        rows,
        routines: listRoutines(),
        schedules: listSchedules(),
      });
      if (target) send(target, { type: "ledger_result", rows, audit, ...extra });
      else broadcast({ type: "ledger_result", rows, audit, ...extra });
    };

    if (msg.type === "ledger_list") {
      sendLedger(ws);
      return;
    }

    if (msg.type === "ledger_save") {
      const raw = (msg.row && typeof msg.row === "object" ? msg.row : {}) as Record<
        string,
        unknown
      >;
      if (raw.status === "active") {
        sendLedger(ws, {
          error: "Save new ledger rows as proposed first; approve them with Keep.",
        });
        return;
      }
      const parsed = LedgerRowSchema.safeParse({
        ...raw,
        id: typeof raw.id === "string" && raw.id ? raw.id : newLedgerId(),
        createdAt: typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
      });
      if (!parsed.success) {
        sendLedger(ws, { error: parsed.error.message });
        return;
      }
      saveLedgerRow(parsed.data);
      sendLedger(null);
      return;
    }

    if (msg.type === "ledger_action") {
      const ledgerId = msg.id;
      const rows = listLedgerRows();
      const row = rows.find((r) => r.id === ledgerId);
      if (!row) {
        sendLedger(ws, { error: "Ledger row not found." });
        return;
      }
      if (msg.action === "delete") {
        deleteLedgerRowWithCascade(msg.id, { deleteRoutine });
        broadcast({ type: "routines_list", routines: listRoutines() });
        sendLedger(null);
        return;
      }
      if (msg.action === "pause") {
        saveLedgerRow({ ...row, status: "paused" });
        if (row.routineId) {
          const rt = listRoutines().find((r) => r.id === row.routineId);
          if (rt) saveRoutine({ ...rt, enabled: false });
          broadcast({ type: "routines_list", routines: listRoutines() });
        }
        sendLedger(null);
        return;
      }
      // keep -> owner-approve & activate (enforces verify-before-active unless turbo)
      const worker = listBots().find((b) => b.id === row.assigneeBotId);
      const next = { ...row, status: "active" as const, ownerApproved: true };
      const err = validateLedgerTransition(next, {
        existingRows: rows,
        routines: listRoutines(),
        workerApproval: botApproval(worker),
        pmApproval:
          parseApprovalLevel((await readPrefs(files.prefs)).approval) ?? DEFAULT_APPROVAL_LEVEL,
      });
      if (err) {
        sendLedger(ws, { error: err });
        return;
      }
      saveLedgerRow(next);
      if (row.routineId) {
        const rt = listRoutines().find((r) => r.id === row.routineId);
        if (rt) saveRoutine({ ...rt, enabled: true });
        broadcast({ type: "routines_list", routines: listRoutines() });
      }
      sendLedger(null);
      return;
    }

    if (msg.type === "routine_save") {
      try {
        const saved = saveRoutine(msg);
        broadcast({ type: "routines_list", routines: listRoutines(), saved });
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "routine_invalid",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "routine_delete") {
      deleteRoutine(msg.id);
      broadcast({ type: "routines_list", routines: listRoutines() });
      return;
    }

    if (msg.type === "routine_run_now") {
      const ran = await routineRunner().runNow(msg.id);
      if (!ran) {
        send(ws, { type: "error", reason: "routine_not_found", detail: "Routine not found." });
        return;
      }
      broadcast({ type: "routines_list", routines: listRoutines() });
      return;
    }

    if (msg.type === "schedules_list") {
      send(ws, { type: "schedules_list", schedules: listSchedules() });
      return;
    }

    if (msg.type === "schedule_save") {
      let sched: ReturnType<typeof saveSchedule>;
      try {
        sched = saveSchedule(msg);
      } catch (err) {
        // Rule R-06: a refused save says why; the owner's prompt is not cut.
        send(ws, { type: "error", reason: err instanceof Error ? err.message : String(err) });
        return;
      }
      broadcast({ type: "schedules_list", schedules: listSchedules(), saved: sched });
      return;
    }

    if (msg.type === "schedule_delete") {
      deleteSchedule(msg.id);
      broadcast({ type: "schedules_list", schedules: listSchedules() });
      return;
    }

    if (msg.type === "schedule_snooze") {
      const mins = Math.max(1, Math.min(10_080, Number(msg.minutes ?? 60)));
      const until = Date.now() + mins * 60_000;
      const targets = msg.id ? [msg.id] : listSchedules().map((s) => s.id);
      for (const id of targets) snoozeSchedule(id, until);
      if (!msg.id) setAlertSnooze(until);
      broadcast({ type: "schedules_list", schedules: listSchedules() });
      send(ws, { type: "schedule_snoozed", count: targets.length, snoozedUntil: until });
      return;
    }

    if (msg.type === "schedule_mute") {
      const muted = msg.muted !== false;
      const targets = msg.id ? [msg.id] : listSchedules().map((s) => s.id);
      for (const id of targets) muteSchedule(id, muted);
      if (!msg.id) setAlertMuted(muted);
      broadcast({ type: "schedules_list", schedules: listSchedules() });
      send(ws, { type: "schedule_muted", count: targets.length, muted });
      return;
    }

    if (msg.type === "schedule_dry_run") {
      const scheduleId = msg.id;
      const sched = listSchedules().find((s) => s.id === scheduleId);
      if (!sched) {
        send(ws, { type: "error", reason: "schedule_not_found", detail: "Schedule not found." });
        return;
      }
      const res = await executeSchedule(sched, undefined, { dryRun: true });
      send(ws, { type: "schedule_dry_run_result", id: sched.id, ...res });
      return;
    }

    if (msg.type === "schedule_resume_held") {
      const res = await resumeHeldSchedule(msg.id, {
        onResult: (s, text, ok) => {
          publishTurnNotice(`Iris · ${s.name}${ok ? "" : " (failed)"}`, text.slice(0, 180), {
            desktop: false,
          });
        },
      });
      broadcast({ type: "schedules_list", schedules: listSchedules() });
      send(ws, { type: "schedule_resume_result", id: msg.id, ...res });
      return;
    }

    if (msg.type === "schedule_run_now") {
      const scheduleId = msg.id;
      const sched = listSchedules().find((s) => s.id === scheduleId);
      if (!sched) {
        send(ws, { type: "error", reason: "schedule_not_found", detail: "Schedule not found." });
        return;
      }
      // A bot's thread shows the press at once and a busy marker until the run ends. The run writes its reply last.
      const threadBotId = sched.botId;
      if (threadBotId) {
        noteScheduleRunStarted(threadBotId, sched.name);
        broadcast({
          type: "bot_thread",
          id: threadBotId,
          entries: readBotThread(threadBotId, 1000),
        });
        broadcast({ type: "bot_busy", id: threadBotId, busy: true });
      }
      let res: Awaited<ReturnType<typeof executeSchedule>>;
      try {
        res = await executeSchedule(sched, {
          onResult: (s, text, ok) => {
            publishTurnNotice(`Iris · ${s.name}${ok ? "" : " (failed)"}`, text.slice(0, 180), {
              desktop: false,
            });
          },
        });
      } finally {
        if (threadBotId) broadcast({ type: "bot_busy", id: threadBotId, busy: false });
      }
      if (threadBotId) {
        const entries = readBotThread(threadBotId, 1000);
        broadcast({
          type: "bot_thread",
          id: threadBotId,
          entries,
        });
        const speech = res.ok ? latestFreshBriefingSpeech(threadBotId, sched.name, entries) : null;
        if (speech) broadcast(speech);
      }
      broadcast({ type: "schedules_list", schedules: listSchedules() });
      send(ws, {
        type: "prompt_result",
        leg: "pool",
        model: sched.name,
        stopReason: res.ok ? "end_turn" : "error",
        text: res.text,
        detail: res.text.slice(0, 4000),
      });
      return;
    }

    if (msg.type === "budget_get") {
      send(ws, {
        type: "budget_summary",
        ...getBudgetSummary(getCurrentPoolSpendUsd()),
        cloudToday: { spentUsd: getCurrentPoolDaySpendUsd(), paths: getCurrentPoolDayPaths() },
        digestPending: readDigestQueue().length,
      });
      return;
    }

    if (msg.type === "budget_save") {
      saveBudgetConfig(msg);
      broadcast({
        type: "budget_summary",
        ...getBudgetSummary(getCurrentPoolSpendUsd()),
        cloudToday: { spentUsd: getCurrentPoolDaySpendUsd(), paths: getCurrentPoolDayPaths() },
        digestPending: readDigestQueue().length,
      });
      return;
    }

    if (msg.type === "digest_flush") {
      const digest = flushMorningDigest();
      send(ws, { type: "morning_digest", ...digest });
      broadcast({
        type: "budget_summary",
        ...getBudgetSummary(getCurrentPoolSpendUsd()),
        cloudToday: { spentUsd: getCurrentPoolDaySpendUsd(), paths: getCurrentPoolDayPaths() },
        digestPending: 0,
      });
      return;
    }

    if (msg.type === "cloud_keys_sync") {
      send(ws, { type: "cloud_keys_synced", keys: readSyncedCloudKeys() });
      return;
    }

    if (msg.type === "cloud_plugins_list") {
      send(ws, { type: "cloud_plugins_list_result", plugins: listCloudPlugins() });
      return;
    }

    if (msg.type === "cloud_plugins_save") {
      const allowed = new Set(["copilot", "codex", "devin", "jules", "openhands"]);
      if (allowed.has(msg.vendor)) {
        saveCloudPluginKey(
          msg.vendor as "copilot" | "codex" | "devin" | "jules" | "openhands",
          String(msg.apiKey ?? ""),
          msg.extraUrl,
        );
      }
      send(ws, { type: "cloud_plugins_list_result", plugins: listCloudPlugins() });
      return;
    }

    if (msg.type === "cloud_plugins_delete") {
      const allowed = new Set(["copilot", "codex", "devin", "jules", "openhands"]);
      if (allowed.has(msg.vendor)) {
        deleteCloudPluginKey(msg.vendor as "copilot" | "codex" | "devin" | "jules" | "openhands");
      }
      send(ws, { type: "cloud_plugins_list_result", plugins: listCloudPlugins() });
      return;
    }

    if (msg.type === "cloud_offline_sync") {
      const turns = Array.isArray(msg.turns) ? msg.turns : [];
      const accepted = applyOfflineCloudTurns(turns, {
        rememberTurn,
        recordSpend,
      });
      if (accepted.length > 0) {
        pushChat(ws);
        broadcast({
          type: "budget_summary",
          ...getBudgetSummary(getCurrentPoolSpendUsd()),
          cloudToday: { spentUsd: getCurrentPoolDaySpendUsd(), paths: getCurrentPoolDayPaths() },
          digestPending: readDigestQueue().length,
        });
      }
      send(ws, { type: "cloud_offline_synced", ids: accepted });
      return;
    }

    if (msg.type === "ui_settings_get") {
      send(ws, { type: "ui_settings", settings: readUiSettings() });
      return;
    }

    if (msg.type === "ui_settings_save") {
      const settings = saveUiSettings(msg.patch || {});
      broadcast({ type: "ui_settings", settings });
      return;
    }

    if (msg.type === "user_profile_get") {
      const uid = msg.userId || "default";
      send(ws, {
        type: "user_profile",
        profile: readEncryptedUserProfile(uid),
        profiles: listUserProfiles(),
      });
      return;
    }

    if (msg.type === "user_profile_save") {
      const uid = msg.userId || "default";
      const res = applyUserProfileUpdate(msg as unknown as Record<string, unknown>, uid);
      broadcast({
        type: "user_profile",
        profile: res.profile,
        profiles: listUserProfiles(),
      });
      return;
    }

    if (msg.type === "user_profile_forget") {
      const uid = msg.userId || "default";
      const profile = readEncryptedUserProfile(uid);
      const sec = msg.section;
      const idx = Number(msg.index);
      if (
        (sec === "roleAndLife" ||
          sec === "interactionStyle" ||
          sec === "codingGoals" ||
          sec === "notes") &&
        Number.isInteger(idx) &&
        idx >= 0
      ) {
        profile[sec].splice(idx, 1);
        saveEncryptedUserProfile(profile);
      }
      broadcast({
        type: "user_profile",
        profile,
        profiles: listUserProfiles(),
      });
      return;
    }

    if (msg.type === "user_profile_reset") {
      const uid = msg.userId || "default";
      const fresh = saveEncryptedUserProfile(emptyUserProfile(uid));
      broadcast({
        type: "user_profile",
        profile: fresh,
        profiles: listUserProfiles(),
      });
      return;
    }

    if (msg.type === "plan_save") {
      try {
        const saved = appendStepsToBuildPlan(
          lockedRepo().path,
          msg.title || "Brainstormed Plan",
          Array.isArray(msg.steps) ? msg.steps : [],
          await readPrefs(files.prefs),
        );
        send(ws, { type: "plan_saved", ...saved });
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "plan_save_failed",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "sandbox_apply") {
      try {
        const res = await applySandboxPatch(msg.id);
        send(ws, { type: "sandbox_applied", id: msg.id, ...res });
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "sandbox_apply_failed",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "sandbox_discard") {
      discardSandboxPatch(msg.id);
      send(ws, { type: "sandbox_discarded", id: msg.id });
      return;
    }

    if (msg.type === "prompt") {
      const trimmedPrompt = msg.text.trim();
      if (/^\/sweep(?:\s+(all))?$/i.test(trimmedPrompt)) {
        // `/sweep` indexes the locked repo. `/sweep all` indexes every local checkout the catalog finds.
        const all = /^\/sweep\s+all$/i.test(trimmedPrompt);
        const lock = lockedRepo();
        const repos = all
          ? (await listLocalRepoRows(lock))
              .filter((r) => r.path)
              .map((r) => ({ name: r.name, path: r.path as string }))
          : [{ name: lock.name, path: lock.path }];
        const reply = formatSweepReply(await sweepRepos(repos));
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      if (/^\/bot(?:\s+([\s\S]+))?$/i.test(trimmedPrompt)) {
        const arg = /^\/bot\s+([\s\S]+)$/i.exec(trimmedPrompt)?.[1]?.trim() || "list";
        let reply = "";
        if (/^add\s+/i.test(arg)) {
          const [name, ...rest] = arg.replace(/^add\s+/i, "").split("|");
          if (!name?.trim() || !rest.length) {
            reply = "Usage: `/bot add <name> | <system prompt>`";
          } else {
            const b = saveBot({
              name: name.trim(),
              systemPrompt: rest.join("|").trim(),
              mode: "chat",
            });
            reply = `Saved bot **${b.name}** (\`${b.id}\`, chat-only). Run with \`/bot run ${b.name} | <message>\`.`;
            broadcast({ type: "bots_list", bots: botsWithUsage() });
          }
        } else if (/^del\s+/i.test(arg)) {
          const id = arg.replace(/^del\s+/i, "").trim();
          reply = deleteBot(id) ? `Deleted bot \`${id}\`.` : `Bot \`${id}\` not found.`;
          broadcast({ type: "bots_list", bots: botsWithUsage() });
        } else if (/^models\b/i.test(arg)) {
          const avail = (await probePoolStatus()).models;
          const lines = (["chat", "research", "reasoning", "fast"] as const).map((arch) => {
            const top = rankVeniceBotModels(arch, avail)
              .slice(0, 3)
              .map(
                (m) =>
                  `${m.name} (${m.score}${m.costOutPerM != null ? `, $${m.costOutPerM}/M` : ""})`,
              )
              .join(" · ");
            return `- **${arch}:** ${top || "none matched"}`;
          });
          reply = `Top Venice chatbot models (live benchmarks):\n${lines.join("\n")}`;
        } else if (/^run\s+/i.test(arg)) {
          const [target, ...rest] = arg.replace(/^run\s+/i, "").split("|");
          const bot = listBots().find(
            (b) => b.id === target?.trim() || b.name.toLowerCase() === target?.trim().toLowerCase(),
          );
          if (!bot || !rest.length) {
            reply = "Usage: `/bot run <name or id> | <message>`";
          } else {
            const result = await runBotTurn({
              bot,
              text: rest.join("|").trim(),
              approve: askBotApproval,
              chain: [bot.id],
              budget: newBotCallBudget(),
              listBots,
              onPeer: (p) => recordPeerAnswer(bot.id, p),
            });
            if (!result.ok) reply = `Could not get a reply: ${result.error}`;
            else if (result.reply.fromVenice)
              reply = `${result.reply.text}\n\n_${result.reply.why}_`;
            else reply = result.reply.text;
          }
        } else {
          const bots = listBots();
          reply = bots.length
            ? bots
                .map(
                  (b) =>
                    `- **${b.name}** (\`${b.id}\`, ${b.mode}) — ${b.systemPrompt.slice(0, 80)}`,
                )
                .join("\n")
            : "No bots yet. Create one with `/bot add Morning Brief | Summarize top AI & tech news in 5 bullets`.";
        }
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      if (/^\/schedule(?:\s+([\s\S]+))?$/i.test(trimmedPrompt)) {
        const arg = /^\/schedule\s+([\s\S]+)$/i.exec(trimmedPrompt)?.[1]?.trim() || "list";
        let reply = "";
        if (/^add\s+/i.test(arg)) {
          const [cron, name, ...rest] = arg.replace(/^add\s+/i, "").split("|");
          if (!cron?.trim() || !name?.trim() || !rest.length) {
            reply =
              "Usage: `/schedule add <5-field cron> | <name> | <prompt>` (e.g. `0 7 * * * | Morning Brief | Summarize today's AI news`)";
          } else {
            const s = saveSchedule({
              cron: cron.trim(),
              name: name.trim(),
              prompt: rest.join("|").trim(),
              mode: "chat",
            });
            reply = `Scheduled **${s.name}** (\`${s.id}\`, \`${s.cron}\`).`;
            broadcast({ type: "schedules_list", schedules: listSchedules() });
          }
        } else if (/^del\s+/i.test(arg)) {
          const id = arg.replace(/^del\s+/i, "").trim();
          reply = deleteSchedule(id)
            ? `Deleted schedule \`${id}\`.`
            : `Schedule \`${id}\` not found.`;
          broadcast({ type: "schedules_list", schedules: listSchedules() });
        } else if (/^run\s+/i.test(arg)) {
          const id = arg.replace(/^run\s+/i, "").trim();
          const s = listSchedules().find(
            (x) => x.id === id || x.name.toLowerCase() === id.toLowerCase(),
          );
          if (!s) reply = `Schedule \`${id}\` not found.`;
          else reply = (await executeSchedule(s)).text;
        } else {
          const items = listSchedules();
          reply = items.length
            ? items
                .map(
                  (s) =>
                    `- **${s.name}** (\`${s.id}\`) · \`${s.cron}\` · ${s.enabled ? "on" : "paused"}${s.lastStatus ? ` · last: ${s.lastStatus}` : ""}`,
                )
                .join("\n")
            : "No schedules yet. Create one with `/schedule add 0 7 * * * | Morning Brief | Summarize today's AI news`.";
        }
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      if (/^\/undo$/i.test(trimmedPrompt)) {
        const res = await undoLastIrisCommit(lockedRepo().path);
        if (res.ok) pushFilesRefresh();
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: res.ok ? "end_turn" : "error",
          text: res.message,
          detail: res.message,
        });
        return;
      }
      if (
        /^\/rewind/i.test(trimmedPrompt) &&
        /^\/rewind(?:\s+(list|[a-f0-9]+))?$/i.test(trimmedPrompt)
      ) {
        const arg = /^\/rewind\s+(list|[a-f0-9]+)$/i.exec(trimmedPrompt)?.[1];
        const repoPath = lockedRepo().path;
        if (arg?.toLowerCase() === "list") {
          const snaps = listTurnSnapshots()
            .filter((s) => s.repoPath === repoPath)
            .slice(0, 8)
            .map((s) => `- turn \`${s.id}\` (${fmtTime(s.createdAt)})`);
          const cps = (await listCheckpoints(repoPath))
            .slice(0, 8)
            .map((c) => `- checkpoint \`${c.id}\` ${c.label}`);
          const text = [...snaps, ...cps].join("\n") || "No snapshots or checkpoints yet.";
          send(ws, {
            type: "prompt_result",
            leg: "iris",
            stopReason: "end_turn",
            text,
            detail: text,
          });
          return;
        }
        const snap = arg
          ? getTurnSnapshot(arg)
          : listTurnSnapshots().find((s) => s.repoPath === repoPath);
        const res = snap
          ? await revertTurnSnapshot(snap.id)
          : await rewindToCheckpoint(arg, repoPath);
        if (snap && res.ok) pushFilesRefresh();
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: res.ok ? "end_turn" : "error",
          text: res.message,
          detail: res.message,
        });
        return;
      }
      if (/^\/remember(?:\s+([\s\S]+))?$/i.test(trimmedPrompt)) {
        const note = /^\/remember\s+([\s\S]+)$/i.exec(trimmedPrompt)?.[1]?.trim() || "";
        const reply = note
          ? appendRepoMemory(note, lockedRepo().path)
          : readRepoMemory(lockedRepo().path) ||
            "No project memory saved yet. Use `/remember <note>`.";
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      let escalationNote: string | null = null;
      if (msg.escalate) {
        const plan = planEscalation(lastRun, turnsInFlight > 0);
        if (plan.kind === "none") {
          send(ws, { type: "error", reason: `escalate_${plan.reason}`, detail: plan.detail });
          return;
        }
        msg = { ...msg, text: plan.text, preset: plan.preset, steer: false, escalate: false };
        escalationNote = plan.note;
      }
      if (msg.steer && steerClaudeTurn(msg.text)) {
        send(ws, {
          type: "prompt_result",
          leg: "claude",
          stopReason: "submitted",
          detail: "Steering Claude Code: stopping this step and resuming with your message.",
        });
        return;
      }
      if (msg.steer && steerPoolTurn(msg.text)) {
        send(ws, {
          type: "prompt_result",
          leg: "pool",
          stopReason: "submitted",
          detail: "Steering Venice: delivering your follow-up before the next step.",
        });
        return;
      }
      if (/^\/compact(?:\s+([\s\S]+))?$/i.test(trimmedPrompt)) {
        const focus = /^\/compact\s+([\s\S]+)$/i.exec(trimmedPrompt)?.[1]?.trim() || "";
        const reply = compactPoolSession(activeChat.get(ws) ?? "unified", focus);
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      if (/^\/context\s*$/i.test(trimmedPrompt)) {
        const bd = computeContextBreakdown(lockedRepo().path);
        const lines = bd.categories.map(
          (c) =>
            `- **${c.category}**: ~${c.estTokens.toLocaleString()} tok (${c.chars.toLocaleString()} chars)`,
        );
        const reply = `**Context breakdown (~${bd.estTotalTokens.toLocaleString()} tokens total)**\n${lines.join("\n")}`;
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      if (/^\/doctor\s*$/i.test(trimmedPrompt)) {
        const diag = await runConnectionDoctor();
        const reply = `**Connection doctor**\n\`\`\`json\n${JSON.stringify(diag, null, 2)}\n\`\`\``;
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      if (/^\/statusline\s*$/i.test(trimmedPrompt)) {
        const bd = computeContextBreakdown(lockedRepo().path);
        const line = formatStatusline({
          branch: lockedRepo().name,
          estContextTokens: bd.estTotalTokens,
          daySpendUsd: getCurrentPoolDaySpendUsd(),
          activeLoops: listLoopJobs().length,
        });
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: line,
          detail: line,
        });
        return;
      }
      if (/^\/loop\s+(\S+)\s+([\s\S]+)$/i.test(trimmedPrompt)) {
        const m = /^\/loop\s+(\S+)\s+([\s\S]+)$/i.exec(trimmedPrompt)!;
        const job = startLoopJob(parseLoopIntervalMs(m[1]!), m[2]!.trim(), lockedRepo().path);
        const reply = `Started loop \`${job.id}\` every ${Math.round(job.intervalMs / 1000)}s: \`${job.command}\``;
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      if (/^\/goal\s+([\s\S]+)$/i.test(trimmedPrompt)) {
        const obj = /^\/goal\s+([\s\S]+)$/i.exec(trimmedPrompt)![1]!.trim();
        const g = createGoalRun({
          objective: obj,
          criteria: ["All requested changes implemented", "Targeted tests & typecheck pass"],
        });
        const reply = `Created goal \`${g.id}\`: **${g.objective}** (budget $${g.budgetUsd.toFixed(2)}, ${g.maxPasses} passes max).`;
        send(ws, {
          type: "prompt_result",
          leg: "iris",
          stopReason: "end_turn",
          text: reply,
          detail: reply,
        });
        return;
      }
      // Per-repo lock (A-010): parallel coding turns across different repos are allowed; the same repo stays serialized.
      // Steer above may interrupt; a fresh prompt in the busy repo must wait or Stop.
      // Do not broadcast turn_complete here — that would clear the in-flight client's run card.
      if (repoTurnBusy(lockedRepo().path)) {
        send(ws, {
          type: "error",
          reason: "prompt_busy",
          detail: `A coding turn is already running in ${lockedRepo().name}. Wait for it to finish, switch repos, or press Stop.`,
        });
        return;
      }
      // A prompt that names one of the repo's commands runs that command's text. A command that writes files or
      // pushes waits for the phone's Allow first. No answer, or a Deny, declines it.
      // Normalize cross-tool slash habits (/compact -> /save-state, /review -> review mode) before expanding repo commands.
      const habit = translateSlashHabit(msg.text ?? "");
      if (habit?.kind === "rewrite") msg.text = habit.to;
      else if (habit?.kind === "mode") {
        msg.mode = habit.mode;
        msg.text = habit.prompt;
      }
      const slash = await resolveSlashPrompt(
        msg.text,
        () => repoCommandFiles(lockedRepo().path),
        async (call) => {
          if (parseApprovalLevel((await readPrefs(files.prefs)).approval) === "turbo") return true;
          const words = call.args ? ` ${call.args}` : "";
          const summary = `Run /${call.name}${words} in ${lockedRepo().name}? It can change files or push.`;
          return askPhoneApproval(ws, summary);
        },
      );
      if (slash.kind === "declined") {
        send(ws, {
          type: "error",
          reason: "command_declined",
          detail: `/${slash.name} did not run: the phone did not allow it.`,
        });
        return;
      }
      const requestedMode = msg.mode;
      const chatMode = normalizeChatMode(requestedMode, msg.planMode);
      const customMode = requestedMode
        ? listCustomModes().find((m) => m.id === requestedMode || m.name === requestedMode)
        : undefined;
      const skillText =
        slash.kind === "plain"
          ? skillSlashPrompt(msg.text, discoverSkills(lockedRepo().path))
          : null;
      const rawRouteText = slash.kind === "run" ? slash.text : (skillText ?? msg.text);
      const customPrefixed = customMode?.systemPrompt
        ? `[Custom Mode: ${customMode.name}]\n${customMode.systemPrompt}\n${customMode.allowedTools?.length ? `Allowed tools: ${customMode.allowedTools.join(", ")}\n` : ""}\n${rawRouteText}`
        : rawRouteText;
      const prepared = await prepareModePrompt(chatMode, customPrefixed, lockedRepo().path);
      const routeText = prepared.prompt;
      if (prepared.preferSavings && (!msg.preset || msg.preset === "auto")) {
        msg = { ...msg, preset: "savings" };
      }
      const turnStartedAt = Date.now();
      const turnChatId = activeChat.get(ws);
      // A new turn: the card may show busy again, even while an earlier turn that Stop cut short is still draining.
      turnSeq += 1;
      setPromptStage("Sending your prompt…");
      const streamTurn = beginStreamTurn(msg.text);
      const streamId = streamTurn.turn;
      if (slash.kind === "run") {
        streamLegStep(streamId, {
          kind: "note",
          text: `Expanded /${slash.name} from the repo's command file.`,
          at: Date.now(),
        });
      }
      agentBatch.push(streamTurn);
      if (!agentTimer) agentTimer = setTimeout(flushAgentEvents, 120);
      let snap: Awaited<ReturnType<typeof snapshotLegs>>;
      try {
        snap = await snapshotLegs();
      } catch (err) {
        setPromptStage(null);
        throw err;
      }
      if (!snap.bestLeg) {
        setPromptStage(null);
        const noLegMsg = noLegDetail(snap.legs, pinnedLeg(msg.preset, msg.leg));
        recordPromptFailure({
          source: "code",
          category: "no_available_leg",
          leg: String(pinnedLeg(msg.preset, msg.leg) || "auto"),
          stopReason: "error:no_available_leg",
          cwd: lockedRepo().path,
          prompt: msg.text,
          error: noLegMsg,
          streamId,
          dedupKey: `turn:${streamId}`,
        });
        streamLegStep(streamId, {
          kind: "end",
          stopReason: "error:no_available_leg",
          at: Date.now(),
        });
        endStreamTurn();
        send(ws, {
          type: "error",
          reason: "no_available_leg",
          detail: noLegMsg,
          legs: snap.legs,
        });
        broadcast({
          type: "turn_complete",
          stopReason: "error",
          text: "No available leg",
        });
        pushFilesRefresh();
        return;
      }

      const quota = ladderQuotaFrom(snap);
      const prefsNow = await readPrefs(files.prefs);
      const approvalNow = parseApprovalLevel(prefsNow.approval) ?? DEFAULT_APPROVAL_LEVEL;
      const triageTurbo = !prepared.readOnly && (prepared.useSandbox || approvalNow === "turbo");
      const aaLadders = applySelfBenchToLadders(
        (await getLiveAaCategoryLadders().catch(() => null)) ?? undefined,
      );
      // Step 1 (2-step smart router): fast LLM triage classifies category + tier and tightens the prompt.
      const triage =
        msg.preset === "manual"
          ? null
          : await smartTriagePrompt({
              text: routeText,
              turbo: triageTurbo,
              aaLadders,
              poolModels: snap.poolModels,
            }).catch(() => null);
      // Step 2: Stage 1 reads the repo's pending change, then the #1 funded model on the AA ladder within the tier.
      const repoChanges = await changesFor(lockedRepo().path).catch(() => []);
      // Tiers the user switched off in the Routing menu: no pick, fallback or mid-run escalation lands on one.
      const disabledTiers = parseDisabledTiers(prefsNow.disabledTiers);
      const sourceOrder = manualSourceOrderFrom(prefsNow);
      const localRoute = routePrompt({
        disabledTiers,
        ...(sourceOrder ? { sourceOrder } : {}),
        text: triage?.usedLlm ? triage.rewrittenPrompt : routeText,
        preset: msg.preset,
        model: msg.model,
        fallbackModel: snap.pickedModel ?? undefined,
        previousLeg: lastAutoLegByChat.get(activeChat.get(ws) ?? "unified"),
        quota,
        aaLadders,
        repo: repoSignalsFrom(repoChanges),
        triage: triage?.usedLlm ? triage : undefined,
        asksForDepth: asksForDepth(routeText),
        verifyCommands: repoVerifyCommands(lockedRepo().path),
      });
      // The cap a Cloud-mode message carries is kept here, so a scheduled run on cloud (no phone) can read it (BUILD_PLAN #27).
      rememberCloudCap(msg);
      // Cloud mode locks the prompt to one cloud path, with no rungs and no failover (BUILD_PLAN #29).
      const routed =
        msg.cloudMode === "cloud"
          ? lockCloudRoute(localRoute, {
              text: triage?.usedLlm ? triage.rewrittenPrompt : routeText,
              models: ladderInventory(quota).filter((m) => !disabledTiers.includes(m.level)),
              category: localRoute.aaCategory,
              scores: aaScoresFor(localRoute.aaCategory, aaLadders),
              remainingUsd: cloudRemainingUsd(
                msg.cloudDailyCapUsd ?? null,
                getCurrentPoolDaySpendUsd(),
              ),
              lockedId: cloudChatPaths.get(activeChat.get(ws) ?? "unified"),
              manualId: msg.preset === "manual" ? msg.model : undefined,
              verifyCommands: repoVerifyCommands(lockedRepo().path),
            })
          : localRoute;
      // Cloud mode locks each chat to one cloud path until the mode changes (BUILD_PLAN #29). A prompt sent outside
      // Cloud mode releases every lock; a cloud prompt that picks a path locks its chat to that path.
      if (routed.mode === "auto" && !routed.nothingFunded && routed.pick)
        lastAutoLegByChat.set(activeChat.get(ws) ?? "unified", routed.pick.leg);
      if (msg.cloudMode !== "cloud") cloudChatPaths.reset();
      else if (routed.locked && !routed.nothingFunded && routed.pick)
        cloudChatPaths.set(activeChat.get(ws) ?? "unified", routed.pick.id);
      lastRun = { text: msg.text, preset: routed.preset, escalated: escalationNote !== null };
      if (escalationNote)
        streamLegStep(streamId, {
          kind: "note",
          tag: "routing",
          text: escalationNote,
          at: Date.now(),
        });
      // The Stage 1 explanation, one line each: the reason, the rung limit, the suggested rung, and the picked rung.
      for (const line of routed.stageLines?.length ? routed.stageLines : [routed.note]) {
        streamLegStep(streamId, { kind: "note", tag: "stage1", text: line, at: Date.now() });
      }
      // The text the model is sent, when shaping added to the user's words: the feed shows it as "Sent as".
      const sentAs = sentAsStep(routed, Date.now());
      if (sentAs) streamLegStep(streamId, sentAs);
      // Lock the user's exact original prompt into chat-log.jsonl immediately so it never disappears.
      rememberUserPrompt(routed.pick.leg, msg.text, {
        startedAt: turnStartedAt,
        model: routed.pick.label,
        effort: routed.pick.effort || routed.pick.level,
        chatId: activeChat.get(ws),
      });
      broadcastChat(activeChat.get(ws));
      // A route with nothing left to run does not name a model it cannot use.
      setPromptStage(routed.nothingFunded ? null : `Routing to ${routed.pick.label}…`);
      // Cloud mode, coding: a cloud coding agent runs the prompt on the chat's GitHub repo (BUILD_PLAN #25, #32).
      // A hand-picked model keeps its pool path, since the user chose it. With no agent set up, the pool path runs as before.
      if (
        msg.cloudMode === "cloud" &&
        msg.preset !== "manual" &&
        !routed.nothingFunded &&
        isCodingCategory(localRoute.aaCategory)
      ) {
        const codingConfig = readCloudCodingConfig();
        const codingVendor = codingVendorFor(routed.pick.id, codingConfig);
        if (codingVendor) {
          const codingOrigin = await originOf(lockedRepo().path);
          const codingOutcome = await runCloudCoding(
            {
              prompt: routed.sentText,
              repoUrl: githubRepoUrlOf(codingOrigin),
              vendor: codingVendor,
              approvalLevel: approvalNow,
              remainingUsd: cloudRemainingUsd(
                msg.cloudDailyCapUsd ?? null,
                getCurrentPoolDaySpendUsd(),
              ),
            },
            {
              adapter: buildCloudCodingAdapter(codingVendor, codingConfig),
              approve: (summary) => askPhoneApproval(ws, summary),
            },
          );
          const codingReply = cloudCodingReply(codingOutcome);
          const codingLabel = CLOUD_CODING_LABEL[codingVendor];
          rememberTurn("pool", msg.text, codingReply, {
            startedAt: turnStartedAt,
            model: codingLabel,
            chatId: turnChatId,
          });
          {
            // A cloud coding turn counts as a turn even though the vendor sends no token count to the host.
            const repo = lockedRepo();
            for (const entry of turnCostEntries({
              ts: Date.now(),
              chatId: turnChatId,
              repoName: repo?.name,
              repoPath: repo?.path,
              model: codingLabel,
            })) {
              recordCostEntry(entry);
            }
          }
          pushChat(ws);
          streamLegStep(streamId, {
            kind: "end",
            stopReason:
              codingOutcome.kind === "finished" ? "end_turn" : `error:cloud_${codingOutcome.kind}`,
            at: Date.now(),
          });
          broadcast({
            type: "turn_complete",
            leg: "pool",
            model: codingLabel,
            text: codingReply.slice(0, 180),
          });
          pushFilesRefresh();
          return;
        }
      }
      // A model that runs out of tokens hands the work on: the next agent gets the request and what was done so far.
      const activeSkillsBlock =
        Array.isArray(msg.skills) && msg.skills.length
          ? `${formatSkillsPrompt(msg.skills.map(String), lockedRepo().path)}\n\n`
          : "";
      const codingFeed = formatCrossBotFeedContext({
        currentRepo: basename(lockedRepo().path),
      });
      const codingFeedBlock = codingFeed ? `${codingFeed}\n\n` : "";
      let prompt = `${activeSkillsBlock}${codingFeedBlock}${withHandoff(routed.sentText, activeChat.get(ws), unifiedSince(ws, activeChat.get(ws)))}`;
      const tokenHandoffs: TokenHandoff[] = [];
      // Every fallback is ordered by the route's AA category ladder, the same source as the first pick.
      const aaForRoute = aaScoresFor(routed.aaCategory, aaLadders);
      const startTier = (
        routed.preset === "manual" ? "expensive" : (routed.preset ?? "expensive")
      ) as Tier;
      // A Manual pick is the user's own choice, so only Auto and the presets drop models from switched-off tiers.
      const tierOn = (m: LadderModel) =>
        routed.mode === "manual" || !disabledTiers.includes(m.level);
      // With an AA ladder a failure walks the rungs: the next one up first (the failure step), then the cheaper ones.
      // With IRIS_EDIT_NO_CHEAPER_FALLBACK=1 an edit run never fails over to a cheaper model, the free local one included.
      // Off by default: a failed higher rung falls back to the local model, which the owner wants for savings.
      const editRun =
        strictEditRungsOn(process.env) &&
        isEditRun(triage?.usedLlm ? triage.rewrittenPrompt : routeText);
      const atOrRicher = new Set(notCheaperThan(routed.rungs ?? [], routed.rungIndex ?? 0));
      const funded = routed.locked
        ? []
        : routed.rungs
          ? rungFailoverOrder(routed.rungs, routed.rungIndex ?? 0)
              .filter((r) => !editRun || atOrRicher.has(r))
              .map((r) => r.model)
              .filter(tierOn)
          : (editRun
              ? atOrRicherThan(fallbackOrder(startTier, quota, aaForRoute), startTier, levelIndex)
              : fallbackOrder(startTier, quota, aaForRoute)
            ).filter(tierOn);
      const baseOrder = [routed.pick, ...funded.filter((m) => m.id !== routed.pick.id)];
      // Only a Manual model pick is pinned, to its own leg. Auto and the presets may run on any leg.
      const legKeep = legFilter(pinnedLeg(routed.mode, routed.pick.leg));
      const order = baseOrder.filter(legKeep);
      // Mid-run tier: the run starts on the route's tier and moves when shiftTier says the work asks for it.
      let tier: Tier = startTier;
      // The rung the run is on, when the route has a ladder. A shift moves one rung, not one band.
      let rungAt = routed.rungIndex ?? -1;
      const shiftAfter = async (pick: LadderModel, failedOnTier: boolean): Promise<void> => {
        if (routed.mode === "manual" || routed.locked) return;
        const changes = await changesFor(lockedRepo().path).catch(() => []);
        if (routed.rungs) {
          const rungShift = shiftRung({
            floor: routed.rungIndex ?? 0,
            current: rungAt,
            top: routed.rungs.length - 1,
            failuresOnTier: failedOnTier ? 1 : 0,
            repo: repoSignalsFrom(changes),
          });
          if (rungShift.move === "hold") return;
          rungAt = rungShift.index;
          streamLegStep(streamId, {
            kind: "note",
            text: `${rungShift.reason} (rung ${rungAt + 1} of ${routed.rungs.length}).`,
            at: Date.now(),
          });
          return;
        }
        const shift = shiftTier({
          // Never de-escalate below the tier this route started on (Auto/preset floor).
          floor: startTier,
          current: tier,
          failuresOnTier: failedOnTier ? 1 : 0,
          repo: repoSignalsFrom(changes),
          disabled: disabledTiers,
        });
        if (shift.move === "hold") return;
        tier = shift.tier;
        // The new tier's models go right after the model that just stopped, so the next attempt uses them.
        insertAfter(
          order,
          pick,
          fallbackOrder(tier, quota, aaForRoute).filter((m) => legKeep(m) && tierOn(m)),
        );
        streamLegStep(streamId, {
          kind: "note",
          tag: "routing",
          text: `${shift.reason} (${tier} tier).`,
          at: Date.now(),
        });
      };
      const dead = new Set<string>();
      // Models Claude Code refused before any tool ran, for example Fable without usage credits.
      const refusedModels = new Set<string>();
      const failures: string[] = [];
      // Holds the spent quota, then sends the next model the original prompt, or a handoff that finishes it.
      const continueAfterQuota = async (plan: QuotaSwitch, from: LadderModel): Promise<void> => {
        if (plan.resume) await shiftAfter(from, false);
        const held = holdNote(from.label, plan.retryAt);
        for (const id of plan.holdIds) {
          holdUntil(id, plan.retryAt, held);
          refusedModels.add(id);
        }
        tokenHandoffs.splice(0, tokenHandoffs.length, ...plan.handoffs);
        if (plan.prompt)
          prompt = withHandoff(
            plan.prompt,
            activeChat.get(ws),
            unifiedSince(ws, activeChat.get(ws)),
          );
        const nextPick = order.find((m) => !dead.has(m.leg) && !refusedModels.has(m.id));
        const noteText = nextPick ? `${plan.note} Next: ${nextPick.label}.` : plan.note;
        streamLegStep(streamId, {
          kind: "note",
          tag: "failover",
          text: noteText,
          at: Date.now(),
        });
        setPromptStage(
          nextPick
            ? `Failover → ${nextPick.label}…`
            : routed.locked
              ? "Cloud path stopped"
              : "Switching model…",
        );
        broadcast({
          type: "turn_failover",
          from: from.label,
          to: nextPick?.label ?? null,
          reason: plan.note.slice(0, 240),
        });
      };
      const lock = lockedRepo();
      // The command-line legs run in this repo. Open window titles no longer matter, so none are compared.
      send(ws, { type: "repo_alert", repo: lock.name, mismatches: [] });
      if (routed.nothingFunded || order.length === 0) {
        const detail = [
          routed.nothingFunded ? "No funded model is available for this route." : "",
          noLegDetail(snap.legs, pinnedLeg(routed.mode, routed.pick.leg), disabledTiers),
        ]
          .filter(Boolean)
          .join("\n\n");
        send(ws, {
          type: "error",
          reason: "no_available_leg",
          detail,
          legs: snap.legs,
        });
        broadcast({
          type: "turn_complete",
          stopReason: "error",
          text: "No available leg",
        });
        pushFilesRefresh();
        setPromptStage(null);
        endStreamTurn();
        return;
      }
      turnsInFlight += 1;
      repoTurnStarted(lock.path);
      let sent = false;
      try {
        for (const pick of order) {
          if (dead.has(pick.leg) || refusedModels.has(pick.id) || pick.remainingPct <= 0) continue;
          const model = pick.id;
          const leg = pick.leg;
          setPromptStage(`Starting ${pick.label}…`);
          if (leg !== "claude") {
            streamLegStep(streamId, { kind: "start", model: pick.label, at: Date.now() });
          }
          // Set once a CLI run starts: after that, a failure never sends the prompt elsewhere.
          let runStarted = false;
          try {
            if (leg === "claude") {
              if (!prepared.readOnly && !prepared.useSandbox) {
                void createCheckpoint(msg.text, lock.path).catch(() => null);
              }
              const model = pick.id.slice(pick.id.indexOf(":") + 1);
              const approval =
                parseApprovalLevel((await readPrefs(files.prefs)).approval) ??
                DEFAULT_APPROVAL_LEVEL;
              const permissionMode = prepared.readOnly
                ? "plan"
                : prepared.useSandbox || approval === "turbo"
                  ? "bypassPermissions"
                  : "default";
              setPromptStage(
                prepared.useSandbox
                  ? `${pick.label} is running in sandbox worktree…`
                  : `${pick.label} is working…`,
              );
              // The Claude CLI takes text only, so each attached image is written to disk and its path is named in the prompt.
              const attachDir = chatAttachmentDir(imageHostDir(deps.stateDir));
              const saved = saveChatImages(msg.images, attachDir);
              const attachedPaths = saved.paths;
              chatLog.info("chat images", {
                leg: "claude",
                received: msg.images?.length ?? 0,
                saved: attachedPaths.length,
                skipped: saved.skipped,
              });
              if (msg.text) learnFromUserMessage(msg.text);
              const profileNote = formatUserProfilePrompt();
              const autoDirective = prepared.readOnly
                ? "\n\n[Read-Only Mode: Do not edit files, write files, or run mutating commands.]"
                : `\n\n[Relentless Execution Policy: Never stop early, never ask for confirmation on steps the user already requested, and never bounce back with 'Next steps' or 'needs your decision'. Push through every blocker, side task, failing test, build issue, and config mismatch by making the most logical engineering choice from the codebase, fixing it, verifying it, and finishing the entire task end-to-end unless blocked by an external OAuth/2FA/CAPTCHA/payment gate. ${CI_MONITORING_POLICY}]`;
              const claudePrompt = `${prompt}${attachedImagesNote(attachedPaths)}${skippedImagesNote(saved.skipped)}${profileNote ? `\n\n${profileNote}` : ""}${autoDirective}`;
              // Every assistant message the last Claude run streamed, so the chat record keeps a list written before a tool call.
              let streamedTexts: string[] = [];
              const claudeAskText = msg.text;
              const runClaudeIn = (cwdPath: string) => {
                const claudeBoardFile = join(cwdPath, "BUILD_PLAN.md");
                let claudePrevOpenRows: number | undefined;
                let claudePrevWorkSig: string | undefined;
                let claudeStalls = 0;
                const readClaudeWorkSig = (): string => {
                  try {
                    const out = execFileSync(
                      "git",
                      ["ls-files", "--others", "--exclude-standard"],
                      {
                        cwd: cwdPath,
                        windowsHide: true,
                        timeout: 10_000,
                        maxBuffer: 4 * 1024 * 1024,
                        encoding: "utf8",
                      },
                    );
                    const diff = execFileSync("git", ["diff"], {
                      cwd: cwdPath,
                      windowsHide: true,
                      timeout: 15_000,
                      maxBuffer: 20 * 1024 * 1024,
                      encoding: "utf8",
                    });
                    return createHash("sha256").update(diff).update("\0").update(out).digest("hex");
                  } catch {
                    return `${Date.now()}`;
                  }
                };
                const claudeContinue =
                  !prepared.readOnly && !prepared.useSandbox && isBuildPlanRequest(claudeAskText)
                    ? () => {
                        if (!existsSync(claudeBoardFile)) return null;
                        let openRows = 0;
                        try {
                          openRows = countOpenAgentRows(
                            readFileSync(claudeBoardFile, "utf8"),
                            claudeAskText,
                          );
                        } catch {
                          return null;
                        }
                        if (openRows <= 0) return null;
                        const workSig = readClaudeWorkSig();
                        const madeBoardProgress =
                          claudePrevOpenRows !== undefined && openRows < claudePrevOpenRows;
                        const madeCodeProgress =
                          claudePrevWorkSig !== undefined && workSig !== claudePrevWorkSig;
                        if (
                          claudePrevOpenRows !== undefined &&
                          !madeBoardProgress &&
                          !madeCodeProgress
                        ) {
                          claudeStalls += 1;
                          if (claudeStalls >= 8) return null;
                        } else {
                          claudeStalls = 0;
                        }
                        claudePrevOpenRows = openRows;
                        claudePrevWorkSig = workSig;
                        return `DO NOT STOP YET: ${openRows} open [AGENT] item(s) remain in BUILD_PLAN.md. Continue completing and verifying them now, updating each row from 🔲 to ✅ with evidence (command/test run and result), leaving [HUMAN]/[ADB]/[AUTO] rows untouched. Repeat until 0 agent items remain.`;
                      }
                    : undefined;
                return runClaudeTurn(
                  claudePrompt,
                  async (text, resume) => {
                    const narration: string[] = [];
                    const session = new ClaudeSession({
                      runtime: narratedRuntime(createCliClaudeRuntime(), narration),
                      model,
                      cwd: cwdPath,
                      permissionMode,
                      ...(attachedPaths.length ? { addDirs: [attachDir] } : {}),
                      ...(resume ? { resume } : {}),
                    });
                    const run = await session.run(text);
                    streamedTexts = narration;
                    if (run.stopReason.startsWith("error:")) {
                      throw new ClaudeRunError(run.stopReason, run.texts.join("\n"), run.toolUses);
                    }
                    return {
                      stopReason: run.stopReason,
                      sessionId: run.sessionId,
                      texts: run.texts,
                      usage: run.usage,
                    };
                  },
                  () => interruptActiveClaude(),
                  undefined,
                  claudeContinue,
                );
              };
              let out: Awaited<ReturnType<typeof runClaudeTurn>>;
              if (prepared.useSandbox) {
                const wt = await withTempWorktree((wtPath) => runClaudeIn(wtPath), lock.path);
                out = wt.result;
                if (wt.diff || wt.changedFiles.length) {
                  const patch = saveSandboxPatch(lock.path, wt.diff, wt.changedFiles);
                  broadcast({
                    type: "sandbox_result",
                    id: patch.id,
                    files: patch.changedFiles,
                    diff: patch.diff,
                  });
                }
              } else {
                out = await runClaudeIn(lock.path);
              }
              const finalText = out.texts[out.texts.length - 1] || out.texts[0] || "";
              const claudeStopped =
                out.stopReason === "interrupted" || out.stopReason === "cancelled";
              if (!claudeStopped && replyHitTokenLimit(finalText, out.stopReason)) {
                throw new Error(finalText || `Model hit ${out.stopReason}`);
              }
              rememberTurn(
                "claude",
                withImageTag(msg.text, attachedPaths.length),
                recordedReply(turnRecord(streamedTexts, out.texts), out.stopReason),
                {
                  startedAt: turnStartedAt,
                  model: pick.label,
                  effort: pick.effort || pick.level,
                  chatId: activeChat.get(ws),
                },
              );
              // A Claude Code turn counts in the cost ledger: the chat it ran in, and the repo it ran against.
              {
                const repo = lockedRepo();
                for (const entry of turnCostEntries({
                  ts: Date.now(),
                  chatId: activeChat.get(ws),
                  repoName: repo?.name,
                  repoPath: repo?.path,
                  model: pick.label,
                  effort: pick.effort || pick.level,
                  inputTokens: out.usage?.inputTokens,
                  outputTokens: out.usage?.outputTokens,
                  totalTokens: normalizeCliUsage(out.usage)?.totalTokens,
                  costUsd: normalizeCliUsage(out.usage)?.costUsd,
                })) {
                  recordCostEntry(entry);
                }
              }
              send(ws, {
                type: "prompt_result",
                leg: "claude",
                mode: chatMode,
                model: pick.label,
                effort: pick.effort,
                stopReason: out.stopReason,
                text: finalText,
                // Separate messages are separate paragraphs; a single newline would run them together.
                detail: out.texts.join("\n\n").slice(0, 4000) || "Submitted to Claude Code (cloud)",
              });
              // Stop / interrupt: do not toast "Reply ready".
              if (!claudeStopped) {
                publishTurnNotice("Iris · Claude Code", finalText.slice(0, 180) || "Reply ready");
              }
              broadcast({
                type: "turn_complete",
                leg: "claude",
                model: pick.label,
                stopReason: out.stopReason,
                text: claudeStopped ? "Stopped" : (finalText || "Reply ready").slice(0, 180),
              });
              pendingNewChat = false;
              pushFilesRefresh();
              broadcastChat(activeChat.get(ws));
              setTimeout(() => broadcastChat(activeChat.get(ws)), 1500);
              sent = true;
              break;
            }
            if (leg === "pool" || leg === "ollama" || leg === "llamacpp") {
              const prefsNow = await readPrefs(files.prefs);
              const approval = parseApprovalLevel(prefsNow.approval) ?? DEFAULT_APPROVAL_LEVEL;
              const turbo = !prepared.readOnly && (prepared.useSandbox || approval === "turbo");
              const cp =
                prepared.readOnly || prepared.useSandbox
                  ? null
                  : await createCheckpoint(msg.text, lock.path).catch(() => null);
              const poolImages = msg.images;
              const poolPromptText = msg.text;
              const pmChoice = normalizePmModeChoice(msg.pmMode);
              const pmAuto =
                pmChoice === "auto"
                  ? shouldAutoEnablePm({
                      text: poolPromptText,
                      stage1: routed.stage1,
                      triageTier: triage?.usedLlm ? triage.tier : undefined,
                      repoFileCount: repoChanges.length,
                    })
                  : {
                      enabled: pmChoice === "on",
                      reason: pmChoice === "on" ? "manual toggle on" : "manual toggle off",
                    };
              const poolPmMode = pmAuto.enabled;
              if (pmChoice === "auto" && pmAuto.enabled) {
                streamLegStep(streamId, {
                  kind: "note",
                  text: `Stage 1: PM mode auto-enabled — ${pmAuto.reason}`,
                  at: Date.now(),
                });
              }
              const poolNewChat = Boolean(msg.newChat || pendingNewChat);
              const runPoolIn = (cwdPath?: string) =>
                runPoolTurn(prompt, model, {
                  images: poolImages,
                  turbo,
                  pmMode: poolPmMode,
                  readOnly: prepared.readOnly,
                  goal: Boolean(prefsNow.goal && !prepared.readOnly && !prepared.useSandbox),
                  ...(prefsNow.autoCommit && !prepared.readOnly && !prepared.useSandbox
                    ? {
                        autoCommit: (paths: string[]) =>
                          autoCommitVerifiedEdit(lock.path, poolPromptText.slice(0, 80), paths),
                      }
                    : {}),
                  ...(cwdPath ? { cwd: cwdPath } : {}),
                  inflightId: streamId,
                  chatKey: activeChat.get(ws) ?? "unified",
                  // The prompt has the lock line and the earlier chat wrapped around the user's text. The chat
                  // remembers only the text: the rest is rebuilt on every turn and was filling a local window.
                  historyPrompt: routed.sentText,
                  newChat: poolNewChat,
                  onEvent: (event) => {
                    // Only mutating tools lock the pool run against model failover; thoughts and reads can safely retry elsewhere.
                    if (
                      event.kind === "edit" ||
                      (event.kind === "tool" &&
                        /^(edit_file|write_file|delete_file|atomic_edit|ast_rewrite|git_helper|lsp_symbol|notebook_edit|shell_session|device_action|mcp_call|propose_patch|propose_command|spawn_subagents)$/i.test(
                          String((event as { name?: string }).name || ""),
                        ))
                    ) {
                      runStarted = true;
                    }
                    if (event.kind === "plan" && Array.isArray(event.steps)) {
                      broadcast({ type: "plan_update", steps: event.steps });
                      return;
                    }
                    if (
                      event.kind === "checklist" ||
                      event.kind === "proof_receipt" ||
                      event.kind === "turbo_decision"
                    ) {
                      broadcast({ type: "supervisor_receipt", ...event });
                    }
                    streamLegStep(streamId, {
                      ...(event as Parameters<typeof streamLegStep>[1]),
                      at: Date.now(),
                    });
                  },
                  onQuestion: (question, choices) =>
                    new Promise((resolve) => {
                      const id = randomUUID();
                      void requestTimedPhoneApproval(
                        id,
                        (labels) => {
                          send(ws, {
                            type: "tool_approval",
                            id,
                            summary: question,
                            detail: question,
                            labels,
                          });
                        },
                        PHONE_APPROVAL_TIMEOUT_MS,
                        choices,
                      ).then((decision) =>
                        resolve(
                          choices.includes(decision)
                            ? decision
                            : (choices[choices.length - 1] ?? ""),
                        ),
                      );
                    }),
                  onApproval: turbo
                    ? async () => true
                    : (summary, detail) =>
                        new Promise((resolve) => {
                          const id = randomUUID();
                          void requestPhoneApproval(id, () => {
                            send(ws, {
                              type: "tool_approval",
                              id,
                              summary,
                              ...(detail ? { detail } : {}),
                            });
                          }).then((decision) => resolve(/allow|accept|yes/i.test(decision)));
                        }),
                });
              let out: Awaited<ReturnType<typeof runPoolTurn>>;
              if (prepared.useSandbox) {
                const wt = await withTempWorktree((wtPath) => runPoolIn(wtPath), lock.path);
                out = wt.result;
                if (wt.diff || wt.changedFiles.length) {
                  const patch = saveSandboxPatch(lock.path, wt.diff, wt.changedFiles);
                  broadcast({
                    type: "sandbox_result",
                    id: patch.id,
                    files: patch.changedFiles,
                    diff: patch.diff,
                  });
                }
              } else {
                out = await runPoolIn();
              }
              const poolPlan = planQuotaSwitch({
                text: out.text,
                stopReason: out.stopReason,
                ranTools: out.steps.length > 0,
                pick,
                quota,
                now: Date.now(),
                original: routed.sentText,
                handoffs: tokenHandoffs,
              });
              if (poolPlan) {
                failures.push(`pool: ${out.text}`);
                await continueAfterQuota(poolPlan, pick);
                continue;
              }
              // A run that stopped short (step cap, loop guard, timeout) failed on this rung. Climb one rung and give the
              // next model the same request, with a note of what the stopped attempt did. Only the stop reason decides:
              // a finished reply that begins "Stopped:" is a success.
              if (shouldClimb(out)) {
                const rungBefore = rungAt;
                const tierBefore = tier;
                refusedModels.add(pick.id);
                await shiftAfter(pick, true);
                const climbed = rungAt !== rungBefore || tier !== tierBefore;
                const at = order.findIndex((m) => m.id === pick.id);
                const climbTo = order
                  .slice(at + 1)
                  .find((m) => !dead.has(m.leg) && !refusedModels.has(m.id));
                if (climbed && climbTo) {
                  recordPromptFailure({
                    source: "pool",
                    leg: "pool",
                    model: out.model,
                    stopReason: out.stopReason,
                    cwd: lock.path,
                    prompt: msg.text,
                    reply: out.text,
                    elapsedMs: Date.now() - turnStartedAt,
                    steps: out.steps,
                    streamId,
                    usage: out.usage,
                    dedupKey: `turn:${streamId}:${pick.id}`,
                  });
                  prompt = climbHandoff(prompt, {
                    label: pick.label,
                    stopReason: out.stopReason,
                    steps: out.steps,
                  });
                  failures.push(`${pick.label}: stopped (${out.stopReason})`);
                  broadcast({
                    type: "turn_failover",
                    from: pick.label,
                    to: climbTo.label,
                    reason: `stopped: ${out.stopReason}`,
                  });
                  streamLegStep(streamId, {
                    kind: "note",
                    text: `${pick.label} stopped (${out.stopReason}). ${climbTo.label} takes the same request, with a handoff.`,
                    at: Date.now(),
                  });
                  continue;
                }
              }
              pendingNewChat = false;
              broadcast({ type: "plan_update", steps: [] });
              if (cp)
                broadcast({ type: "checkpoint_ready", checkpoint: { id: cp.id, label: cp.label } });
              rememberTurn("pool", msg.text, recordedReply([out.text], out.stopReason), {
                startedAt: turnStartedAt,
                model: out.model,
                effort: pick.effort || pick.level,
                chatId: turnChatId,
              });
              {
                const repo = lockedRepo();
                // A chat with no id (the unified chat) still counts under its own row.
                const ledgerChatId = turnChatId ?? "unified";
                const inTok = Number(out.usage?.inputTokens || 0);
                const outTok = Number(out.usage?.outputTokens || 0);
                const costUsd = Number(out.usage?.costUsd || 0);
                const totalTok = normalizeCliUsage(out.usage)?.totalTokens;
                const now = Date.now();
                if (ledgerChatId) {
                  recordCostEntry({
                    ts: now,
                    kind: "chat",
                    targetId: ledgerChatId,
                    targetLabel: repo?.name
                      ? `${repo.name} · ${ledgerChatId.slice(0, 8)}`
                      : ledgerChatId,
                    model: out.model,
                    effort: pick.effort || pick.level,
                    totalTokens: totalTok,
                    inputTokens: inTok,
                    outputTokens: outTok,
                    costUsd,
                    turns: 1,
                  });
                }
                if (repo?.path) {
                  recordCostEntry({
                    ts: now,
                    kind: "repo",
                    targetId: repo.path,
                    targetLabel: repo.name || repo.path,
                    model: out.model,
                    effort: pick.effort || pick.level,
                    totalTokens: totalTok,
                    inputTokens: inTok,
                    outputTokens: outTok,
                    costUsd,
                    turns: 1,
                  });
                }
              }
              broadcast({
                type: "prompt_result",
                leg: "pool",
                mode: chatMode,
                model: out.model,
                effort: pick.effort,
                turnUsage: out.usage,
                ...(out.snapshotId ? { snapshotId: out.snapshotId } : {}),
                text: out.text,
                stopReason: out.stopReason,
                detail: out.text.slice(0, 4000),
              });
              finishLegStream(streamId, out.text, out.stopReason || "submitted", out.usage);
              if (isFailureStopReason(out.stopReason, out.text)) {
                recordPromptFailure({
                  source: "pool",
                  leg: "pool",
                  model: out.model,
                  stopReason: out.stopReason,
                  cwd: lock.path,
                  prompt: msg.text,
                  reply: out.text,
                  elapsedMs: Date.now() - turnStartedAt,
                  steps: out.steps,
                  streamId,
                  usage: out.usage,
                  dedupKey: `turn:${streamId}`,
                });
              }
              const poolStopped =
                out.stopReason === "cancelled" || out.stopReason === "interrupted";
              if (!poolStopped) {
                publishTurnNotice("Iris · Pool", out.text.slice(0, 180) || "Reply ready");
              }
              broadcast({
                type: "turn_complete",
                leg: "pool",
                model: out.model,
                stopReason: out.stopReason,
                text: poolStopped ? "Stopped" : (out.text || "Reply ready").slice(0, 180),
              });
              pendingNewChat = false;
              pushFilesRefresh();
              broadcastChat(activeChat.get(ws));
              sent = true;
              break;
            }
            if (CLI_LEGS.has(leg)) {
              const cliLeg = leg as CliLegId;
              const spec = await resolveCliSpec(cliLeg, cliLegReadiness);
              if (!spec) {
                const state = await cliLegReadiness(cliLeg);
                throw new Error(state.reason ?? `${CLI_LEG_LABELS[cliLeg]} is not ready`);
              }
              const approval =
                parseApprovalLevel((await readPrefs(files.prefs)).approval) ??
                DEFAULT_APPROVAL_LEVEL;
              setPromptStage(`${pick.label} is working…`);
              // Set once a tool runs. A quota notice after that is reported, not run again elsewhere.
              let ranTools = false;
              if (msg.images?.length) {
                chatLog.warn("images not sent to CLI leg", { leg, received: msg.images.length });
              }
              const cliMedia = cliMediaFromPrompt(leg, msg.media);
              if (cliMedia.tooLarge) {
                send(ws, {
                  type: "error",
                  reason: "attachment_too_large",
                  detail: cliMedia.tooLarge,
                });
                sent = true;
                break;
              }
              const cliNewChat = Boolean(msg.newChat || pendingNewChat);
              const runCliIn = (cwdPath: string) =>
                runCliPrompt({
                  media: cliMedia.media,
                  spec,
                  level: prepared.readOnly ? "ask" : approval,
                  readOnly: prepared.readOnly,
                  levelNow: async () =>
                    prepared.readOnly
                      ? "ask"
                      : (parseApprovalLevel((await readPrefs(files.prefs)).approval) ??
                        DEFAULT_APPROVAL_LEVEL),
                  text: withReplyStyle(prompt),
                  cwd: cwdPath,
                  chatKey: activeChat.get(ws) ?? "unified",
                  newChat: cliNewChat,
                  branchFromChatKey: pendingBranchFrom,
                  branchAtMessageId: pendingBranchAt,
                  sessions: cliSessions,
                  configFor: cliConfigFor(cliLeg, pick),
                  askPhone: async (summary) =>
                    prepared.readOnly
                      ? false
                      : parseApprovalLevel((await readPrefs(files.prefs)).approval) === "turbo"
                        ? true
                        : askPhoneApproval(ws, summary),
                  stream: (event) => {
                    // First ACP event means the agent has the prompt — do not failover after this.
                    runStarted = true;
                    if (event.kind === "tool" || event.kind === "edit" || event.kind === "result") {
                      ranTools = true;
                    }
                    if (
                      event.kind === "checklist" ||
                      event.kind === "proof_receipt" ||
                      event.kind === "turbo_decision"
                    ) {
                      broadcast({ type: "supervisor_receipt", ...event });
                    }
                    streamLegStep(streamId, event);
                  },
                  trackRun: trackCliRun,
                  runs: cliRuns,
                });
              let out: Awaited<ReturnType<typeof runCliPrompt>>;
              if (prepared.useSandbox) {
                const wt = await withTempWorktree((wtPath) => runCliIn(wtPath), lock.path);
                out = wt.result;
                if (wt.diff || wt.changedFiles.length) {
                  const patch = saveSandboxPatch(lock.path, wt.diff, wt.changedFiles);
                  broadcast({
                    type: "sandbox_result",
                    id: patch.id,
                    files: patch.changedFiles,
                    diff: patch.diff,
                  });
                }
              } else {
                out = await runCliIn(lock.path);
              }
              pendingNewChat = false;
              pendingBranchFrom = null;
              pendingBranchAt = null;
              if (out.mediaSkipped.length) {
                chatLog.warn("media not sent to CLI leg", { leg, files: out.mediaSkipped.length });
              }
              // What the turn consumed, and any limit it hit. A limit parks the leg until its cooldown ends.
              const turnUsage = normalizeCliUsage(out.usage);
              cliUsage.recordTurn(cliLeg, turnUsage);
              rememberLegContext(cliLeg, turnUsage);
              const turnLimit = limitFromTurn({ stopReason: out.stopReason, text: out.text });
              if (turnLimit) cliUsage.limit(cliLeg, turnLimit);
              else if (!out.stopReason.startsWith("error") && out.stopReason !== "cancelled") {
                cliUsage.clearLimit(cliLeg);
              }
              // Idle timeout with no tools: try the next model. With tools, surface an error — not "Reply ready".
              if (out.stopReason === "timeout") {
                failures.push(`${leg}: timed out waiting for a reply`);
                if (actionForCliTimeout(ranTools) === "failover") {
                  await shiftAfter(pick, true);
                  dead.add(leg);
                  continue;
                }
                const timeoutDetail = out.text || `${pick.label} stalled with no further output.`;
                recordPromptFailure({
                  source: "cli",
                  category: "timeout",
                  leg: cliLeg,
                  model: pick.label,
                  stopReason: "timeout",
                  cwd: lock.path,
                  prompt: msg.text,
                  error: timeoutDetail,
                  elapsedMs: Date.now() - turnStartedAt,
                  streamId,
                  usage: turnUsage ?? undefined,
                  dedupKey: `turn:${streamId}`,
                });
                rememberTurn(cliLeg, msg.text, `⚠️ ${timeoutDetail}`, {
                  startedAt: turnStartedAt,
                  model: pick.label,
                  effort: pick.effort || pick.level,
                  chatId: turnChatId,
                });
                pushChat(ws);
                broadcast({
                  type: "error",
                  reason: "leg_timeout",
                  detail: timeoutDetail,
                  legs: snap.legs,
                });
                broadcast({
                  type: "turn_complete",
                  leg: cliLeg,
                  model: pick.label,
                  stopReason: "timeout",
                  text: "Timed out",
                });
                pushFilesRefresh();
                sent = true;
                break;
              }
              // A quota or token limit is not an answer. The next model takes the prompt, and finishes it
              // when this one already started the work.
              const plan = planQuotaSwitch({
                text: out.text,
                stopReason: out.stopReason,
                ranTools,
                pick,
                quota,
                now: Date.now(),
                original: routed.sentText,
                handoffs: tokenHandoffs,
              });
              if (plan) {
                failures.push(`${leg}: ${out.text}`);
                await continueAfterQuota(plan, pick);
                continue;
              }
              if (replyHitTokenLimit(out.text, out.stopReason)) {
                throw new Error(out.text || `Model hit ${out.stopReason}`);
              }
              rememberTurn(cliLeg, msg.text, recordedReply([out.text], out.stopReason), {
                startedAt: turnStartedAt,
                model: pick.label,
                effort: pick.effort || pick.level,
                chatId: turnChatId,
                // The reply's last message: the phone branches the chat from it.
                messageId: out.lastMessageId,
              });
              {
                const repo = lockedRepo();
                // A chat with no id (the unified chat) still counts under its own row.
                const ledgerChatId = turnChatId ?? "unified";
                const u = turnUsage as {
                  inputTokens?: number;
                  outputTokens?: number;
                  costUsd?: number;
                } | null;
                const inTok = Number(u?.inputTokens || 0);
                const outTok = Number(u?.outputTokens || 0);
                const costUsd = Number(u?.costUsd || 0);
                const now = Date.now();
                if (ledgerChatId) {
                  recordCostEntry({
                    ts: now,
                    kind: "chat",
                    targetId: ledgerChatId,
                    targetLabel: repo?.name
                      ? `${repo.name} · ${ledgerChatId.slice(0, 8)}`
                      : ledgerChatId,
                    model: pick.label,
                    effort: pick.effort || pick.level,
                    totalTokens: turnUsage?.totalTokens,
                    inputTokens: inTok,
                    outputTokens: outTok,
                    costUsd,
                    turns: 1,
                  });
                }
                if (repo?.path) {
                  recordCostEntry({
                    ts: now,
                    kind: "repo",
                    targetId: repo.path,
                    targetLabel: repo.name || repo.path,
                    model: pick.label,
                    effort: pick.effort || pick.level,
                    totalTokens: turnUsage?.totalTokens,
                    inputTokens: inTok,
                    outputTokens: outTok,
                    costUsd,
                    turns: 1,
                  });
                }
              }
              pushChat(ws);
              broadcast({
                type: "prompt_result",
                leg: cliLeg,
                model: pick.label,
                effort: pick.effort,
                approval,
                stopReason: out.stopReason,
                configErrors: out.configErrors,
                permissions: out.permissions.map(
                  (p: { title: string; kind: string | null; decision: string }) => ({
                    title: p.title,
                    kind: p.kind,
                    decision: p.decision,
                  }),
                ),
                turnUsage,
                // The newest message of this reply: the phone sends it back to branch the chat from here.
                replyMessageId: out.lastMessageId,
                text: out.text,
                detail: out.text.slice(0, 4000) || `Stopped: ${out.stopReason}`,
              });
              finishLegStream(streamId, out.text, out.stopReason, turnUsage ?? undefined);
              if (isFailureStopReason(out.stopReason, out.text)) {
                recordPromptFailure({
                  source: "cli",
                  leg: cliLeg,
                  model: pick.label,
                  stopReason: out.stopReason,
                  cwd: lock.path,
                  prompt: msg.text,
                  error: out.text || `Stopped: ${out.stopReason}`,
                  reply: out.text,
                  elapsedMs: Date.now() - turnStartedAt,
                  streamId,
                  usage: turnUsage ?? undefined,
                  dedupKey: `turn:${streamId}`,
                });
              }
              // Cancelled by Stop: do not toast "Reply ready" or look like a finished answer.
              if (out.stopReason !== "cancelled") {
                publishTurnNotice(
                  `Iris · ${CLI_LEG_LABELS[cliLeg]}`,
                  out.text.slice(0, 180) || "Reply ready",
                );
              }
              broadcast({
                type: "turn_complete",
                leg: cliLeg,
                model: pick.label,
                stopReason: out.stopReason,
                text:
                  out.stopReason === "cancelled"
                    ? "Stopped"
                    : (out.text || "Reply ready").slice(0, 180),
              });
              pendingNewChat = false;
              pushFilesRefresh();
              broadcastChat(activeChat.get(ws));
              setTimeout(() => broadcastChat(activeChat.get(ws)), 1500);
              sent = true;
              break;
            }
          } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            const quotaPlan = planQuotaSwitchFromError(err, {
              pick,
              quota,
              now: Date.now(),
              original: routed.sentText,
              handoffs: tokenHandoffs,
            });
            if (quotaPlan) {
              failures.push(`${leg}: ${detail}`);
              await continueAfterQuota(quotaPlan, pick);
              continue;
            }
            if (!mayFailOver(err, runStarted)) {
              // The prompt may already be running on this leg. Another leg would run it a second time.
              recordPromptFailure({
                source: "code",
                category: "unconfirmed",
                leg,
                model: pick.label,
                stopReason: "error:unconfirmed",
                cwd: lock.path,
                prompt: msg.text,
                error: detail,
                elapsedMs: Date.now() - turnStartedAt,
                streamId,
                dedupKey: `turn:${streamId}`,
              });
              rememberTurn(leg, msg.text, `⚠️ ${detail}`, {
                startedAt: turnStartedAt,
                model: pick.label,
                effort: pick.effort || pick.level,
                chatId: turnChatId,
              });
              pushChat(ws);
              broadcast({ type: "error", reason: "leg_unconfirmed", detail, legs: snap.legs });
              broadcast({
                type: "turn_complete",
                leg,
                model: pick.label,
                stopReason: "error",
                text: "Leg failed",
              });
              pushFilesRefresh();
              sent = true;
              break;
            }
            if (refusedBeforeRun(err)) {
              // Claude Code refused this model before it ran a tool (e.g. Fable without credits or expired login).
              // Nothing ran, so the next model in the order may take the prompt.
              if (leg === "claude") {
                clearClaudeStatusCache();
                dead.add("claude");
              }
              if (CLI_LEGS.has(leg)) invalidateCliReadiness(leg as CliLegId);
              const nextPick = order.find(
                (m) => !dead.has(m.leg) && !refusedModels.has(m.id) && m.id !== pick.id,
              );
              const noteText = nextPick
                ? `${pick.label} is unavailable (${detail.slice(0, 120)}). Failing over → ${nextPick.label}.`
                : `${pick.label} is unavailable (${detail.slice(0, 120)}).`;
              streamLegStep(streamId, {
                kind: "note",
                text: noteText,
                at: Date.now(),
              });
              broadcast({
                type: "turn_failover",
                from: pick.label,
                to: nextPick?.label ?? null,
                reason: detail.slice(0, 240),
              });
              holdForCredits(pick.id, Date.now());
              refusedModels.add(pick.id);
              failures.push(`${leg}: ${detail}`);
              continue;
            }
            if (leg === "claude") {
              // Claude Code may already have edited files. Never re-run the prompt on another leg.
              const claudeErr = claudeFailureText(detail);
              recordPromptFailure({
                source: "code",
                category: /run limit|printed nothing|timed out|stalled/i.test(detail)
                  ? "timeout"
                  : "error",
                leg: "claude",
                model: pick.label,
                stopReason: /run limit/i.test(detail)
                  ? "error:run_limit"
                  : /printed nothing|stalled/i.test(detail)
                    ? "error:stalled"
                    : "error:claude_failed",
                cwd: lock.path,
                prompt: msg.text,
                error: detail,
                elapsedMs: Date.now() - turnStartedAt,
                streamId,
                dedupKey: `turn:${streamId}`,
              });
              rememberTurn("claude", msg.text, `⚠️ ${claudeErr}`, {
                startedAt: turnStartedAt,
                model: pick.label,
                effort: pick.effort || pick.level,
                chatId: turnChatId,
              });
              pushChat(ws);
              broadcast({
                type: "error",
                reason: "claude_failed",
                detail: claudeErr,
                legs: snap.legs,
              });
              broadcast({
                type: "turn_complete",
                leg: "claude",
                model: pick.label,
                stopReason: "error",
                text: "Claude failed",
              });
              pushFilesRefresh();
              sent = true;
              break;
            }
            // A failed run is harder work than the tier it ran on: escalate before the next leg/model takes it.
            await shiftAfter(pick, true);
            const poolOutOfFunds =
              leg === "pool" &&
              /ECONNREFUSED|fetch failed|not running|Monthly pool cap|\b402\b|payment required|insufficient.*(?:balance|credits|funds|diem)|out of tokens|no tokens/i.test(
                detail,
              );
            if (leg === "pool" && !poolOutOfFunds) {
              // One Venice/pool model returning 400/500/429 should skip only that model, not kill the whole pool leg.
              refusedModels.add(pick.id);
            } else {
              dead.add(leg);
              if (poolOutOfFunds) {
                for (const m of order) {
                  if (m.leg === "pool") refusedModels.add(m.id);
                }
              }
            }
            const nextAfterFail = order.find(
              (m) => !dead.has(m.leg) && !refusedModels.has(m.id) && m.id !== pick.id,
            );
            broadcast({
              type: "turn_failover",
              from: pick.label,
              to: nextAfterFail?.label ?? null,
              reason: detail.slice(0, 240),
            });
            failures.push(`${leg}: ${detail}`);
          }
        }
        if (!sent) {
          const at = Date.now();
          const noLegMsg = [
            failures.join("\n"),
            noLegDetail(snap.legs, pinnedLeg(routed.mode, routed.pick.leg), disabledTiers),
          ]
            .filter(Boolean)
            .join("\n\n");
          rememberTurn(routed.pick.leg, msg.text, `⚠️ ${noLegMsg || "No available leg"}`, {
            startedAt: turnStartedAt,
            model: routed.pick.label,
            effort: routed.pick.effort || routed.pick.level,
            chatId: turnChatId,
          });
          pushChat(ws);
          streamLegStep(streamId, { kind: "end", stopReason: "error:no_available_leg", at });
          broadcast({
            type: "error",
            reason: "no_available_leg",
            detail: noLegMsg,
            legs: snap.legs,
          });
          broadcast({
            type: "turn_complete",
            stopReason: "error",
            text: "No available leg",
          });
          pushFilesRefresh();
        }
      } finally {
        turnsInFlight = Math.max(0, turnsInFlight - 1);
        repoTurnEnded(lock.path);
        setPromptStage(null);
        endStreamTurn();
      }
    }
  };
  // A message that fails inside is answered with host_error, sealed when the socket is sealed.
  const guarded = withHostErrorReply(dispatch);
  /** Plain JSON. Refused once a socket has a session key: after that, every message is sealed. */
  const onText = async (ws: WebSocket, text: string) => {
    if (sessionKeyOf(ws)) {
      ws.close(1008, "sealed_only");
      return;
    }
    // A message from an unpaired socket starts its idle window again. A paired socket has already left the gate.
    pending.touch(ws);
    await guarded(ws, text);
  };
  /** A sealed frame. It opens with the socket's key, or the socket is closed. */
  const onBinary = async (ws: WebSocket, bytes: Uint8Array) => {
    const key = sessionKeyOf(ws);
    if (!key) {
      ws.close(1008, "not_sealed");
      return;
    }
    let text: string;
    try {
      text = openText(key, bytes);
    } catch {
      ws.close(1008, "bad_seal");
      return;
    }
    pending.touch(ws);
    await guarded(ws, text);
  };

  /**
   * Called for each new socket: it gets a fresh challenge, or is refused when too many unpaired sockets are open. A socket
   * that closes leaves the connected set and gives its pending slot back.
   */
  const openSocket = (ws: WebSocket, info: ConnInfo) => {
    const nonce = newChallenge();
    challenges.set(ws, { hex: nonce.hex, info });
    if (isPcConnection(info)) pcSockets.add(ws);
    ws.once("close", () => sockets.delete(ws));
    const admitted = admitPendingSocket(
      pending,
      ws,
      () => {
        if (!paired.has(ws)) ws.close(1000, "pair_timeout");
      },
      // A refusal is written down, so a phone that is turned away leaves a trace for the next diagnosis.
      () =>
        recordPairTiming({ reply: "refused", reason: "too_many_pending", ms: 0, byToken: false }),
    );
    if (!admitted) {
      send(ws, { type: "error", reason: "too_many_pending" });
      ws.close(1013, "too_many_pending");
      return;
    }
    send(ws, { type: "challenge", nonce: nonce.hex });
  };
  return Object.assign(onText, { open: openSocket, binary: onBinary });
}

export { snapshotLegs } from "./legs.js";
