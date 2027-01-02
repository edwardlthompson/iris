import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { promisify } from "node:util";
import { enqueueMidTurnMessage, pendingMidTurnCount } from "./openbot-steer.js";
import { formatChiefOfStaffDigest, listBotFindings } from "./openbot-routines.js";
import { replitLegStatus, saveReplitLegState, type ReplitMode } from "./replit-leg.js";
import {
  createVoiceLiveSession,
  getVoiceLiveStatusSnapshot,
  saveVoiceLivePref,
} from "./voice-live-plugins.js";

const execFileAsync = promisify(execFile);
import { exportFileName, uniqueExportName } from "./export-names.js";
import {
  deleteBotMemoryLine,
  deleteProfileFact,
  listBotMemoryLines,
  readProfileFacts,
  setProfileFact,
  updateBotMemoryLine,
} from "./bot-memory.js";
import {
  deleteBotWorkspaceFile,
  listBotWorkspaceAndDocs,
  openBotFileInDefaultApp,
  readBotFileForViewer,
  revealBotFileInExplorer,
} from "./bot-files.js";
import { listBotSkills, readBotSkill, saveBotSkill, deleteBotSkill } from "./bot-skills.js";
import { deleteBotKb, ingestBotKb, ingestBotKbFile, listBotKb } from "./bot-kb.js";
import {
  appendSubThreadEntry,
  createBotSubThread,
  deleteBotSubThread,
  listBotSubThreads,
  readSubThread,
  searchBotThreads,
  setBotThreadVote,
  updateBotSubThreadMeta,
} from "./bot-threads.js";
import { listPeerExchanges } from "./bot-peers.js";
import { ingestMediaAttachment } from "./media-ingest.js";
import { summarizeMeetingTranscript } from "./meeting-notes.js";
import { callHaAssist } from "./connectors/home-assistant.js";
import { publishMqttMessage } from "./connectors/mqtt.js";
import {
  deleteLocalTask,
  listGitLabIssues,
  listLocalTasks,
  parseVCardContacts,
  saveLocalTask,
} from "./connectors/tasks-contacts.js";
import { globalSearchBots } from "./bot-global-search.js";
import { generateTwoHostPodcast } from "./audio-gen.js";
import { buildIrisBotBundle, parseIrisBotBundle } from "./bot-bundle.js";
import { runCodeInterpreter } from "./code-interpreter.js";
import { callHaService, listHaEntities, resolveHaConfig } from "./connectors/home-assistant.js";
import { requestNodeAction, type NodeActionKind, type NodePlatform } from "./node-actions.js";
import { finishTaskRecording, recordTaskStep, startTaskRecording } from "./teach-task.js";
import { BOT_TEXT_MAX, listSchedules, saveBot, saveSchedule } from "./bots-schedules.js";
import {
  listAllSkillsWithShadowing,
  listSkillResources,
  loadSkillContent,
  readSkillResource,
  safeSkillSlug,
  setSkillDisabled,
} from "./skill-loader.js";
import {
  checkSkillDependencies,
  exportSkillBundle,
  importSkillBundle,
  matchSkillsForTurn,
  proposeSkillDraft,
  scanSkillSecurity,
} from "./skill-runtime.js";
import { ensureStarterSkills } from "./starter-skills.js";
import {
  appendGroupMessage,
  listBotGroups,
  readGroupMessages,
  saveBotGroup,
  setPrimaryBot,
  suggestRoutineFromHistory,
} from "./bot-groups.js";
import { listBotPages, patchBotPage, readBotPage, writeBotPage } from "./bot-pages.js";
import {
  addTypedMemory,
  consolidateDreamsDigest,
  IDENTITY_DOC_NAMES,
  listTypedMemory,
  readIdentityDoc,
  writeIdentityDoc,
  type IdentityDocName,
  type MemoryTier,
} from "./bot-identity.js";
import { listBotProjects, saveBotProject } from "./bot-projects.js";
import { botSpendThisMonth, pickCrossFamilyReviewer, runModelBakeoff } from "./bot-multimodel.js";
import { listBots } from "./bots-schedules.js";
import {
  cancelSignInHandoff,
  completeSignInHandoff,
  listPendingHandoffs,
} from "./browser/handoff.js";
import {
  deleteBotSecret,
  listBotSecretOrigins,
  saveBotSecret,
  type SecretFields,
} from "./browser/secrets.js";
import {
  buildOAuthAuthorizeUrl,
  buildPkceChallenge,
  CONNECTOR_TEMPLATES,
  exchangeOAuthCode,
  loadConnectorCredentials,
  type ConnectorTemplate,
} from "./mcp-http.js";
import { probePoolStatus, runPoolTurn } from "./pool-runtime.js";
import { listDeviceScopes, setDeviceScope, type DeviceRole } from "./device-scopes.js";
import {
  checkPluginUpdates,
  fetchPluginRegistry,
  inspectPluginManifest,
  installPluginFromJson,
  loadCursorPluginFromRepo,
  previewPluginPermissions,
  searchInstalledPlugins,
  uninstallPlugin,
} from "./plugin-runtime.js";
import { detectOsKeychainBackend } from "./os-keychain.js";
import {
  deletePushSub,
  dispatchPushAlert,
  listPushSubs,
  savePushSub,
  type PushSubProvider,
} from "./push-subs.js";
import { buildScheduleCalendar } from "./triggers/calendar-view.js";
import { completeCommitment, extractCommitments, listCommitments } from "./triggers/commitments.js";
import { buildRollupDigest } from "./triggers/escalation.js";
import { RunLimiter } from "./triggers/limits.js";
import { veniceJudge } from "./triggers/judge.js";
import { dryRunRoutine, listRoutines } from "./triggers/routines.js";
import {
  listDeadLetters,
  popDeadLetter,
  pushRoutineEvent,
  type ExternalEventKind,
} from "./triggers/webhook-server.js";
import { applyBrandKitToPrompt, listBrandKits, saveBrandKit } from "./image-brand-kit.js";
import { buildXyGridJobs, type XyGridSpec } from "./image-xy-grid.js";
import { COMFY_SUPPORT_ASSETS } from "./image-models.js";
import { listComfyWorkflows, saveComfyWorkflow } from "./image-studio-pro.js";
import {
  createEncryptedBackup,
  restoreEncryptedBackup,
  type EncryptedBackupArchive,
} from "./backup-restore.js";
import { runFirstRunProbe } from "./first-run-doctor.js";
import {
  getSyncedState,
  patchSyncedState,
  type SyncedWorkspaceState,
} from "./cross-device-sync.js";
import { scanOutboundForSecrets } from "./untrusted-guard.js";

export type ExtraBotMsg =
  | { type: "bot_secret_save"; botId: string; origin: string; fields: SecretFields }
  | { type: "bot_secrets_list"; botId: string }
  | { type: "bot_secret_delete"; botId: string; origin: string }
  | { type: "handoff_list"; botId?: string }
  | { type: "handoff_complete"; id: string }
  | { type: "handoff_cancel"; id: string }
  | { type: "bot_bakeoff"; prompt: string; models: string[] }
  | { type: "bot_spend_get"; botId: string }
  | { type: "bot_cross_review"; authorModel: string; text: string }
  | { type: "bot_memory_list"; botId: string }
  | { type: "bot_memory_update"; botId: string; index: number; text: string }
  | { type: "bot_memory_delete"; botId: string; index: number }
  | { type: "profile_facts_get" }
  | { type: "profile_fact_set"; key: string; value: string }
  | { type: "profile_fact_delete"; key: string }
  | { type: "skills_list" }
  | { type: "skills_detailed_list" }
  | { type: "skill_resources"; slug: string }
  | { type: "skill_resource_read"; slug: string; relPath: string }
  | { type: "skill_check_deps"; slug: string }
  | { type: "skill_scan_security"; slug?: string; content?: string }
  | { type: "skill_export_bundle"; slug: string }
  | { type: "skill_import_bundle"; json: string }
  | { type: "skill_toggle_disabled"; slug: string; disabled: boolean }
  | { type: "skill_match_prompt"; prompt: string; files?: string[] }
  | { type: "skill_propose_draft"; slug: string; description: string; steps: string[] }
  | { type: "skill_read"; slug: string }
  | {
      type: "skill_save";
      slug: string;
      content: string;
      name?: string;
      description?: string;
      instructions?: string;
    }
  | { type: "skill_delete"; slug: string; name?: string }
  | { type: "bot_set_primary"; botId: string }
  | { type: "bot_routine_suggest"; botId: string; recentPrompts: string[] }
  | { type: "bot_groups_list" }
  | { type: "bot_group_save"; name: string; botIds: string[]; id?: string }
  | { type: "bot_group_messages"; groupId: string }
  | { type: "bot_group_send"; groupId: string; text: string }
  | { type: "bot_pages_list" }
  | { type: "bot_kb_list"; botId: string }
  | { type: "bot_kb_add"; botId: string; title: string; text: string; source?: string }
  | { type: "bot_kb_ingest_file"; botId: string; filePath: string; title?: string }
  | { type: "bot_kb_delete"; botId: string; id: string }
  | { type: "bot_global_search"; query: string; limit?: number }
  | { type: "home_assistant_list"; domain?: string }
  | {
      type: "home_assistant_call";
      domain: string;
      service: string;
      entityId?: string;
      data?: Record<string, unknown>;
      approved?: boolean;
    }
  | {
      type: "code_interpreter_run";
      sessionId?: string;
      language: "python" | "node";
      code: string;
      timeoutMs?: number;
    }
  | { type: "teach_task_start"; sessionId?: string; title?: string }
  | {
      type: "teach_task_step";
      sessionId?: string;
      action: "navigate" | "click" | "fill" | "extract" | "secure_fill";
      url?: string;
      selector?: string;
      text?: string;
    }
  | { type: "teach_task_finish"; sessionId?: string; save?: boolean }
  | { type: "bot_bundle_export"; botId: string; includeKb?: boolean }
  | { type: "bot_bundle_import"; json: string }
  | { type: "bot_audio_overview"; botId?: string; title?: string; summary: string }
  | {
      type: "bot_node_action";
      action: NodeActionKind;
      url?: string;
      text?: string;
      selector?: string;
      target?: NodePlatform;
      approved?: boolean;
    }
  | { type: "bot_file_delete"; id: string; path: string }
  | { type: "bot_file_reveal"; id: string; kind?: string; path?: string; docId?: string }
  | { type: "bot_subthreads_list"; botId: string }
  | { type: "bot_subthread_create"; botId: string; title?: string }
  | {
      type: "bot_subthread_meta";
      botId: string;
      threadId: string;
      title?: string;
      archived?: boolean;
      starred?: boolean;
      tags?: string[];
    }
  | { type: "bot_subthread_delete"; botId: string; threadId: string }
  | { type: "bot_subthread_read"; botId: string; threadId: string; limit?: number }
  | {
      type: "bot_subthread_append";
      botId: string;
      threadId: string;
      role: "user" | "bot";
      text: string;
    }
  | { type: "bot_peer_exchanges"; botId?: string }
  | { type: "meeting_summarize"; title?: string; transcript: string }
  | { type: "bot_media_ingest"; filePath: string; maxFrames?: number; everySec?: number }
  | { type: "home_assistant_assist"; text: string }
  | {
      type: "mqtt_publish";
      host: string;
      port?: number;
      topic: string;
      payload: string;
      username?: string;
      password?: string;
      approved?: boolean;
    }
  | { type: "contacts_parse_vcf"; vcf: string; query?: string }
  | { type: "tasks_list" }
  | { type: "task_save"; id?: string; title: string; due?: string; tags?: string[]; done?: boolean }
  | { type: "task_delete"; id: string }
  | { type: "gitlab_issues_list"; projectPath: string; baseUrl?: string }
  | {
      type: "bot_feedback";
      botId?: string;
      id?: string;
      index?: number;
      idx?: number;
      vote: "up" | "down" | null;
    }
  | { type: "bot_search"; query: string }
  | { type: "identity_doc_get"; name?: string }
  | { type: "identity_doc_save"; name?: string; content?: string }
  | { type: "identity_dreams_consolidate"; botId?: string }
  | { type: "typed_memory_list"; botId?: string }
  | {
      type: "typed_memory_add";
      botId?: string;
      tier?: string;
      text?: string;
      source?: string;
      confidence?: number;
      expiresAt?: number;
    }
  | { type: "bot_projects_list" }
  | {
      type: "bot_project_save";
      id?: string;
      name?: string;
      instructions?: string;
      botIds?: string[];
    }
  | { type: "bot_page_read"; slug: string }
  | { type: "bot_page_write"; slug: string; content: string }
  | { type: "bot_page_patch"; slug: string; target: string; replacement: string }
  | { type: "connectors_list" }
  | {
      type: "connector_auth_url";
      id: ConnectorTemplate["id"];
      clientId: string;
      redirectUri: string;
      state?: string;
    }
  | {
      type: "connector_auth_exchange";
      id: ConnectorTemplate["id"];
      code: string;
      codeVerifier: string;
      clientId: string;
      redirectUri: string;
      clientSecret?: string;
    }
  | { type: "document_save_desktop"; filename: string; base64: string }
  | { type: "bot_files_list"; id: string }
  | { type: "bot_file_get"; id: string; kind?: string; path?: string; docId?: string }
  | {
      type: "bot_file_open";
      id: string;
      kind?: string;
      path?: string;
      docId?: string;
      resolveOnly?: boolean;
    }
  | { type: "device_scopes_list" }
  | {
      type: "device_scope_set";
      deviceId: string;
      role: DeviceRole;
      label?: string;
      allowedBotIds?: string[];
    }
  | { type: "plugin_inspect_bundle"; rawJson: string }
  | { type: "plugin_install_json"; rawJson: string }
  | { type: "plugin_load_cursor"; repoRoot?: string }
  | { type: "plugin_search"; query?: string }
  | { type: "plugin_uninstall"; name: string }
  | { type: "plugin_registry_fetch"; url: string }
  | { type: "push_subs_list" }
  | {
      type: "push_sub_save";
      label?: string;
      provider?: PushSubProvider;
      endpoint: string;
      authToken?: string;
    }
  | { type: "push_sub_delete"; id: string }
  | { type: "push_sub_test"; title?: string; body?: string }
  | { type: "os_keychain_status" }
  | { type: "schedule_calendar"; days?: number }
  | { type: "routine_dry_run"; id: string; sampleContext?: string }
  | { type: "routine_event_emit"; kind: ExternalEventKind; detail: string }
  | { type: "routine_dlq_list" }
  | { type: "routine_dlq_pop"; id: string }
  | { type: "commitments_list" }
  | { type: "commitment_done"; id: string }
  | { type: "commitment_extract"; text: string }
  | { type: "rollup_digest_get"; kind?: "evening" | "weekly" }
  | { type: "workflow_save_comfy"; name: string; raw: string }
  | { type: "workflow_list_comfy" }
  | { type: "brand_kit_list" }
  | {
      type: "brand_kit_save";
      id?: string;
      name: string;
      palette: string[];
      fontStyle?: string;
      negativeConstraints?: string;
      styleTokens?: string;
    }
  | { type: "brand_kit_apply"; id: string; prompt: string }
  | { type: "xy_grid_build"; spec: XyGridSpec }
  | { type: "comfy_support_assets" }
  | { type: "backup_export"; passphrase?: string }
  | { type: "backup_restore"; archive: EncryptedBackupArchive; passphrase?: string }
  | { type: "first_run_probe" }
  | { type: "sync_state_get" }
  | { type: "sync_state_patch"; patch?: Partial<SyncedWorkspaceState> }
  | { type: "untrusted_scan_secrets"; text?: string }
  | { type: "bot_steer"; botId: string; text: string; id?: string }
  | { type: "bot_findings_list"; limit?: number; sinceMs?: number }
  | { type: "chief_of_staff_digest"; limit?: number; maxChars?: number }
  | { type: "replit_leg_status" }
  | {
      type: "replit_leg_set";
      patch?: {
        mode?: ReplitMode;
        workspaceUrl?: string;
        cooldownEndsAt?: number;
        weeklyResetAt?: number;
      };
    }
  | { type: "voice_live_status" }
  | { type: "voice_live_set"; mode?: string; voice?: string; model?: string }
  | { type: "voice_live_session"; engine?: string; voice?: string; model?: string }
  | { type: "media_key"; publicKey?: string };

/** Handles Phases 2, 3b, 4c, 5, 6, and 7 WS routes. Returns true when handled. */
export async function handleBotExtraMessage(
  raw: { type: string } & Record<string, unknown>,
  reply: (msg: Record<string, unknown>) => void,
  broadcastAll: (msg: Record<string, unknown>) => void,
  opts?: { onGroupDispatch?: (groupId: string, text: string) => Promise<void> | void },
): Promise<boolean> {
  const m = raw as ExtraBotMsg;
  switch (m.type) {
    case "bot_secret_save":
      saveBotSecret(m.botId, m.origin, m.fields || {});
      reply({ type: "bot_secrets", botId: m.botId, origins: listBotSecretOrigins(m.botId) });
      return true;
    case "bot_secrets_list":
      reply({ type: "bot_secrets", botId: m.botId, origins: listBotSecretOrigins(m.botId) });
      return true;
    case "bot_secret_delete":
      deleteBotSecret(m.botId, m.origin);
      reply({ type: "bot_secrets", botId: m.botId, origins: listBotSecretOrigins(m.botId) });
      return true;
    case "handoff_list":
      reply({ type: "handoffs", items: listPendingHandoffs(m.botId) });
      return true;
    case "handoff_complete":
      reply({ type: "handoff_updated", item: completeSignInHandoff(m.id) });
      return true;
    case "handoff_cancel":
      reply({ type: "handoff_updated", item: cancelSignInHandoff(m.id) });
      return true;
    case "bot_spend_get":
      reply({ type: "bot_spend", botId: m.botId, spentUsd: botSpendThisMonth(m.botId) });
      return true;
    case "bot_bakeoff": {
      const results = await runModelBakeoff(m.prompt, m.models || [], async (model, p) => {
        const res = await runPoolTurn(p, model, { chatOnly: true });
        return { text: res.text, costUsd: res.usage.costUsd };
      });
      reply({ type: "bot_bakeoff_result", results });
      return true;
    }
    case "bot_cross_review": {
      const avail = (await probePoolStatus()).models;
      const reviewer = pickCrossFamilyReviewer(m.authorModel, avail);
      if (!reviewer) {
        reply({
          type: "bot_cross_review_result",
          ok: false,
          error: "No cross-family model available.",
        });
        return true;
      }
      const res = await runPoolTurn(
        `Critique this draft concisely for bugs, gaps, and edge cases:\n\n${m.text}`,
        reviewer,
        { chatOnly: true },
      );
      reply({ type: "bot_cross_review_result", ok: true, reviewer: res.model, text: res.text });
      return true;
    }
    case "bot_memory_list":
      reply({ type: "bot_memory", botId: m.botId, lines: listBotMemoryLines(m.botId) });
      return true;
    case "bot_memory_update":
      updateBotMemoryLine(m.botId, m.index, m.text);
      reply({ type: "bot_memory", botId: m.botId, lines: listBotMemoryLines(m.botId) });
      return true;
    case "bot_memory_delete":
      deleteBotMemoryLine(m.botId, m.index);
      reply({ type: "bot_memory", botId: m.botId, lines: listBotMemoryLines(m.botId) });
      return true;
    case "profile_facts_get":
      reply({ type: "profile_facts", facts: readProfileFacts() });
      return true;
    case "profile_fact_set":
      reply({ type: "profile_facts", facts: setProfileFact(m.key, m.value) });
      return true;
    case "profile_fact_delete":
      deleteProfileFact(m.key);
      reply({ type: "profile_facts", facts: readProfileFacts() });
      return true;
    case "skills_detailed_list": {
      ensureStarterSkills();
      reply({ type: "skills_detailed_result", skills: listAllSkillsWithShadowing(process.cwd()) });
      return true;
    }
    case "skill_resources": {
      reply({
        type: "skill_resources_result",
        slug: m.slug,
        resources: listSkillResources(String(m.slug || ""), process.cwd()),
      });
      return true;
    }
    case "skill_resource_read": {
      reply({
        type: "skill_resource_content",
        slug: m.slug,
        ...readSkillResource(String(m.slug || ""), String(m.relPath || ""), process.cwd()),
      });
      return true;
    }
    case "skill_check_deps": {
      const hit = listAllSkillsWithShadowing(process.cwd()).find(
        (s) => s.name.toLowerCase() === String(m.slug || "").toLowerCase(),
      );
      if (!hit) {
        reply({ type: "skill_deps_result", slug: m.slug, ok: false, error: "Skill not found." });
        return true;
      }
      reply({ type: "skill_deps_result", slug: hit.name, ...checkSkillDependencies(hit) });
      return true;
    }
    case "skill_scan_security": {
      const text =
        typeof m.content === "string"
          ? m.content
          : loadSkillContent(String(m.slug || ""), process.cwd());
      reply({ type: "skill_security_result", slug: m.slug, ...scanSkillSecurity(text) });
      return true;
    }
    case "skill_export_bundle": {
      const bundle = exportSkillBundle(String(m.slug || ""), process.cwd());
      reply({
        type: "skill_bundle_exported",
        slug: m.slug,
        ok: Boolean(bundle),
        ...(bundle ? { bundle } : { error: "Skill not found." }),
      });
      return true;
    }
    case "skill_import_bundle": {
      const res = importSkillBundle(String(m.json || ""));
      reply({
        type: "skill_bundle_imported",
        ...res,
        skills: listAllSkillsWithShadowing(process.cwd()),
      });
      return true;
    }
    case "skill_toggle_disabled": {
      const disabledList = setSkillDisabled(String(m.slug || ""), m.disabled === true);
      reply({
        type: "skills_detailed_result",
        disabledList,
        skills: listAllSkillsWithShadowing(process.cwd()),
      });
      return true;
    }
    case "skill_match_prompt": {
      const hits = matchSkillsForTurn({
        prompt: String(m.prompt || ""),
        ...(Array.isArray(m.files) ? { files: m.files.map(String) } : {}),
        skills: listAllSkillsWithShadowing(process.cwd()),
      });
      reply({
        type: "skill_match_result",
        matches: hits.map((h) => ({ name: h.skill.name, score: h.score, reason: h.reason })),
      });
      return true;
    }
    case "skill_propose_draft": {
      reply({
        type: "skill_draft_proposed",
        ...proposeSkillDraft({
          slug: String(m.slug || "proposed-skill"),
          description: String(m.description || "Custom skill"),
          steps: Array.isArray(m.steps) ? m.steps.map(String) : [],
        }),
      });
      return true;
    }
    case "skills_list":
      reply({ type: "skills", items: listBotSkills() });
      return true;
    case "skill_read": {
      const slug = String(m.slug || "");
      const pkgText = loadSkillContent(slug, process.cwd());
      if (pkgText) {
        reply({
          type: "skill_detail",
          skill: { slug: safeSkillSlug(slug) || slug, content: pkgText },
        });
      } else {
        reply({ type: "skill_detail", skill: readBotSkill(slug) });
      }
      return true;
    }
    case "skill_save":
      reply({
        type: "skill_saved",
        skill: saveBotSkill(m.slug, m.content),
        items: listBotSkills(),
      });
      return true;
    case "skill_delete":
      deleteBotSkill(m.slug);
      reply({ type: "skills", items: listBotSkills() });
      return true;
    case "bot_set_primary":
      setPrimaryBot(m.botId);
      broadcastAll({ type: "bots_list", bots: listBots() });
      return true;
    case "bot_routine_suggest":
      reply({
        type: "bot_routine_suggestion",
        suggestion: suggestRoutineFromHistory(m.botId, m.recentPrompts || []),
      });
      return true;
    case "bot_groups_list":
      reply({ type: "bot_groups", groups: listBotGroups() });
      return true;
    case "bot_group_save":
      saveBotGroup(m.name, m.botIds || [], m.id);
      reply({ type: "bot_groups", groups: listBotGroups() });
      return true;
    case "bot_group_messages":
      reply({
        type: "bot_group_thread",
        groupId: m.groupId,
        messages: readGroupMessages(m.groupId),
      });
      return true;
    case "bot_group_send":
      appendGroupMessage(m.groupId, { sender: "You", role: "user", text: m.text });
      reply({
        type: "bot_group_thread",
        groupId: m.groupId,
        messages: readGroupMessages(m.groupId),
      });
      if (opts?.onGroupDispatch) {
        void Promise.resolve(opts.onGroupDispatch(m.groupId, m.text)).catch(() => {});
      }
      return true;
    case "bot_kb_list":
      reply({
        type: "bot_kb_result",
        botId: String(m.botId || ""),
        items: listBotKb(String(m.botId || "")),
      });
      return true;
    case "bot_kb_add":
      reply({
        type: "bot_kb_result",
        botId: String(m.botId || ""),
        items: ingestBotKb(String(m.botId || ""), {
          title: String(m.title || "Note"),
          text: String(m.text || ""),
          ...(typeof m.source === "string" ? { source: m.source } : {}),
        }),
      });
      return true;
    case "bot_kb_ingest_file": {
      const res = await ingestBotKbFile(
        String(m.botId || ""),
        String(m.filePath || ""),
        typeof m.title === "string" ? m.title : undefined,
      );
      reply({
        type: "bot_kb_result",
        botId: String(m.botId || ""),
        ok: res.ok,
        items: res.items ?? listBotKb(String(m.botId || "")),
        ...(res.error ? { error: res.error } : {}),
      });
      return true;
    }
    case "bot_global_search": {
      const hits = globalSearchBots(
        listBots().map((b) => ({ id: b.id, name: b.name })),
        String(m.query || ""),
        Number(m.limit ?? 40),
      );
      reply({ type: "bot_global_search_result", hits });
      return true;
    }
    case "home_assistant_list": {
      const cfg = resolveHaConfig();
      if (!cfg) {
        reply({
          type: "home_assistant_result",
          ok: false,
          error: "Set HA_URL and HA_TOKEN to enable Home Assistant.",
        });
        return true;
      }
      reply({ type: "home_assistant_result", ...(await listHaEntities(cfg, m.domain)) });
      return true;
    }
    case "home_assistant_call": {
      const cfg = resolveHaConfig();
      if (!cfg) {
        reply({
          type: "home_assistant_result",
          ok: false,
          error: "Set HA_URL and HA_TOKEN to enable Home Assistant.",
        });
        return true;
      }
      reply({
        type: "home_assistant_result",
        ...(await callHaService(cfg, {
          domain: String(m.domain || ""),
          service: String(m.service || ""),
          ...(typeof m.entityId === "string" ? { entityId: m.entityId } : {}),
          ...(m.data ? { data: m.data } : {}),
          approved: m.approved === true,
        })),
      });
      return true;
    }
    case "code_interpreter_run": {
      const res = await runCodeInterpreter({
        ...(typeof m.sessionId === "string" ? { sessionId: m.sessionId } : {}),
        language: m.language === "node" ? "node" : "python",
        code: String(m.code || ""),
        ...(typeof m.timeoutMs === "number" ? { timeoutMs: m.timeoutMs } : {}),
      });
      reply({ type: "code_interpreter_result", ...res });
      return true;
    }
    case "teach_task_start": {
      const sid = String(m.sessionId || "default");
      startTaskRecording(sid, String(m.title || "Recorded Task"));
      reply({ type: "teach_task_status", sessionId: sid, recording: true });
      return true;
    }
    case "teach_task_step": {
      const sid = String(m.sessionId || "default");
      const steps = recordTaskStep(sid, {
        action: m.action,
        ...(typeof m.url === "string" ? { url: m.url } : {}),
        ...(typeof m.selector === "string" ? { selector: m.selector } : {}),
        ...(typeof m.text === "string" ? { text: m.text } : {}),
      });
      reply({ type: "teach_task_status", sessionId: sid, recording: true, steps: steps.length });
      return true;
    }
    case "teach_task_finish": {
      const sid = String(m.sessionId || "default");
      const out = finishTaskRecording(sid);
      if (!out) {
        reply({
          type: "teach_task_status",
          sessionId: sid,
          recording: false,
          error: "No active recording.",
        });
        return true;
      }
      if (m.save !== false) saveBotSkill(out.slug, out.skillMd);
      reply({ type: "teach_task_done", sessionId: sid, ...out });
      return true;
    }
    case "bot_bundle_export": {
      const bot = listBots().find((b) => b.id === String(m.botId || ""));
      if (!bot) {
        reply({ type: "bot_bundle_error", error: "Bot not found." });
        return true;
      }
      const schedules = listSchedules().filter((s) => s.botId === bot.id);
      const skills = (bot.skills || [])
        .map((slug) => ({ slug, content: loadSkillContent(slug, process.cwd()) || "" }))
        .filter((s) => s.content);
      const kb = m.includeKb
        ? listBotKb(bot.id).map((k) => ({ title: k.title, source: k.source, text: k.text }))
        : undefined;
      const bundle = buildIrisBotBundle({ bot, schedules, skills, ...(kb ? { kb } : {}) });
      reply({ type: "bot_bundle_exported", botId: bot.id, bundle });
      return true;
    }
    case "bot_bundle_import": {
      const parsed = parseIrisBotBundle(String(m.json || ""));
      if (!parsed) {
        reply({ type: "bot_bundle_error", error: "Invalid .irisbot.json bundle." });
        return true;
      }
      // Rule R-06: an over-length text refuses the whole bundle before anything is saved, so no half-import is left.
      const tooLong = [parsed.bot.systemPrompt, ...parsed.schedules.map((s) => s.prompt)].find(
        (text) => String(text ?? "").trim().length > BOT_TEXT_MAX,
      );
      if (tooLong !== undefined) {
        reply({
          type: "bot_bundle_error",
          error: `A bot instruction or schedule prompt in this bundle is ${String(tooLong).trim().length.toLocaleString("en-US")} characters. The limit is 4,000. Shorten it and import again.`,
        });
        return true;
      }
      const bot = saveBot(parsed.bot);
      for (const s of parsed.schedules) saveSchedule({ ...s, botId: bot.id });
      for (const sk of parsed.skills) saveBotSkill(sk.slug, sk.content);
      if (parsed.kb) {
        for (const k of parsed.kb) ingestBotKb(bot.id, k);
      }
      broadcastAll({ type: "bots_list", bots: listBots() });
      reply({ type: "bot_bundle_imported", bot });
      return true;
    }
    case "bot_audio_overview": {
      const out = await generateTwoHostPodcast({
        title: String(m.title || "Iris Overview"),
        summary: String(m.summary || ""),
      });
      reply({ type: "bot_audio_overview_result", botId: m.botId, ...out });
      return true;
    }
    case "bot_node_action": {
      if (m.approved !== true) {
        reply({
          type: "bot_node_action_result",
          ok: false,
          error: "Device node action requires owner approval.",
        });
        return true;
      }
      const res = await requestNodeAction({
        action: m.action,
        ...(typeof m.url === "string" ? { url: m.url } : {}),
        ...(typeof m.text === "string" ? { text: m.text } : {}),
        ...(typeof m.selector === "string" ? { selector: m.selector } : {}),
        ...(m.target ? { target: m.target } : {}),
      });
      reply({ type: "bot_node_action_result", ...res });
      return true;
    }
    case "bot_file_delete": {
      const id = String(m.id || "");
      const out = deleteBotWorkspaceFile(id, String(m.path || ""));
      reply({ type: "bot_files", id, files: listBotWorkspaceAndDocs(id), deleted: out });
      return true;
    }
    case "bot_file_reveal": {
      const id = String(m.id || "");
      const kind = m.kind === "document" ? "document" : "workspace";
      const out = revealBotFileInExplorer(id, {
        kind,
        ...(typeof m.path === "string" ? { path: m.path } : {}),
        ...(typeof m.docId === "string" ? { docId: m.docId } : {}),
      });
      reply({ type: "bot_file_revealed", id, ...out });
      return true;
    }
    case "bot_subthreads_list":
      reply({ type: "bot_subthreads", botId: m.botId, items: listBotSubThreads(m.botId) });
      return true;
    case "bot_subthread_create": {
      const created = createBotSubThread(m.botId, m.title);
      reply({ type: "bot_subthreads", botId: m.botId, items: listBotSubThreads(m.botId), created });
      return true;
    }
    case "bot_subthread_meta":
      reply({
        type: "bot_subthreads",
        botId: m.botId,
        items: updateBotSubThreadMeta(m.botId, m.threadId, {
          ...(typeof m.title === "string" ? { title: m.title } : {}),
          ...(typeof m.archived === "boolean" ? { archived: m.archived } : {}),
          ...(typeof m.starred === "boolean" ? { starred: m.starred } : {}),
          ...(Array.isArray(m.tags) ? { tags: m.tags.map(String) } : {}),
        }),
      });
      return true;
    case "bot_subthread_delete":
      reply({
        type: "bot_subthreads",
        botId: m.botId,
        items: deleteBotSubThread(m.botId, m.threadId),
      });
      return true;
    case "bot_subthread_read":
      reply({
        type: "bot_subthread_entries",
        botId: m.botId,
        threadId: m.threadId,
        entries: readSubThread(m.botId, m.threadId, Number(m.limit ?? 60)),
      });
      return true;
    case "bot_subthread_append":
      appendSubThreadEntry(m.botId, m.threadId, { role: m.role, text: String(m.text || "") });
      reply({
        type: "bot_subthread_entries",
        botId: m.botId,
        threadId: m.threadId,
        entries: readSubThread(m.botId, m.threadId, 60),
      });
      return true;
    case "bot_peer_exchanges":
      reply({ type: "bot_peer_exchanges_result", items: listPeerExchanges(m.botId) });
      return true;
    case "meeting_summarize":
      reply({
        type: "meeting_summary_result",
        ...summarizeMeetingTranscript(
          String(m.title || "Meeting Notes"),
          String(m.transcript || ""),
        ),
      });
      return true;
    case "bot_media_ingest":
      reply({
        type: "bot_media_ingest_result",
        ...(await ingestMediaAttachment(String(m.filePath || ""), {
          ...(typeof m.maxFrames === "number" ? { maxFrames: m.maxFrames } : {}),
          ...(typeof m.everySec === "number" ? { everySec: m.everySec } : {}),
        })),
      });
      return true;
    case "home_assistant_assist": {
      const cfg = resolveHaConfig();
      if (!cfg) {
        reply({ type: "home_assistant_result", ok: false, error: "Set HA_URL and HA_TOKEN." });
        return true;
      }
      reply({ type: "home_assistant_result", ...(await callHaAssist(cfg, String(m.text || ""))) });
      return true;
    }
    case "mqtt_publish":
      reply({
        type: "mqtt_publish_result",
        ...(await publishMqttMessage({
          host: String(m.host || ""),
          ...(typeof m.port === "number" ? { port: m.port } : {}),
          topic: String(m.topic || ""),
          payload: String(m.payload || ""),
          ...(typeof m.username === "string" ? { username: m.username } : {}),
          ...(typeof m.password === "string" ? { password: m.password } : {}),
          approved: m.approved === true,
        })),
      });
      return true;
    case "contacts_parse_vcf":
      reply({
        type: "contacts_result",
        contacts: parseVCardContacts(String(m.vcf || ""), String(m.query || "")),
      });
      return true;
    case "tasks_list":
      reply({ type: "tasks_result", tasks: listLocalTasks() });
      return true;
    case "task_save":
      reply({
        type: "tasks_result",
        tasks: saveLocalTask({
          ...(typeof m.id === "string" ? { id: m.id } : {}),
          title: String(m.title || "Task"),
          ...(typeof m.due === "string" ? { due: m.due } : {}),
          ...(Array.isArray(m.tags) ? { tags: m.tags.map(String) } : {}),
          ...(typeof m.done === "boolean" ? { done: m.done } : {}),
        }),
      });
      return true;
    case "task_delete":
      reply({ type: "tasks_result", tasks: deleteLocalTask(String(m.id || "")) });
      return true;
    case "gitlab_issues_list":
      reply({
        type: "gitlab_issues_result",
        ...(await listGitLabIssues(String(m.projectPath || ""), {
          ...(typeof m.baseUrl === "string" ? { baseUrl: m.baseUrl } : {}),
        })),
      });
      return true;
    case "bot_kb_delete":
      reply({
        type: "bot_kb_result",
        botId: String(m.botId || ""),
        items: deleteBotKb(String(m.botId || ""), String(m.id || "")),
      });
      return true;
    case "bot_feedback": {
      const botId = String(m.botId || m.id || "");
      const idx = Number(m.index ?? m.idx ?? -1);
      const vote = m.vote === "up" || m.vote === "down" ? m.vote : null;
      const entries = setBotThreadVote(botId, idx, vote);
      reply({ type: "bot_thread", id: botId, entries });
      return true;
    }
    case "bot_search": {
      const hits = searchBotThreads(
        listBots().map((b) => ({
          id: b.id,
          name: b.name,
          ...(b.folder ? { folder: b.folder } : {}),
        })),
        String(m.query || ""),
      );
      reply({ type: "bot_search_result", hits });
      return true;
    }
    case "identity_doc_get": {
      const name = String(m.name || "SOUL.md") as IdentityDocName;
      if (!IDENTITY_DOC_NAMES.includes(name)) return true;
      reply({ type: "identity_doc_result", name, content: readIdentityDoc(name) });
      return true;
    }
    case "identity_doc_save": {
      const name = String(m.name || "SOUL.md") as IdentityDocName;
      if (!IDENTITY_DOC_NAMES.includes(name)) return true;
      reply({
        type: "identity_doc_result",
        name,
        content: writeIdentityDoc(name, String(m.content || "")),
      });
      return true;
    }
    case "identity_dreams_consolidate": {
      const botId = String(m.botId || "");
      const content = consolidateDreamsDigest(botId ? listBotMemoryLines(botId) : []);
      reply({ type: "identity_doc_result", name: "DREAMS.md", content });
      return true;
    }
    case "typed_memory_list": {
      reply({
        type: "typed_memory_result",
        botId: String(m.botId || ""),
        items: listTypedMemory(String(m.botId || "")),
      });
      return true;
    }
    case "typed_memory_add": {
      const items = addTypedMemory(String(m.botId || ""), {
        tier: String(m.tier || "semantic") as MemoryTier,
        text: String(m.text || ""),
        source: String(m.source || "manual"),
        confidence: Number(m.confidence ?? 0.9),
        ...(typeof m.expiresAt === "number" ? { expiresAt: m.expiresAt } : {}),
      });
      reply({ type: "typed_memory_result", botId: String(m.botId || ""), items });
      return true;
    }
    case "bot_projects_list": {
      reply({ type: "bot_projects_result", projects: listBotProjects() });
      return true;
    }
    case "bot_project_save": {
      const projects = saveBotProject({
        id: typeof m.id === "string" ? m.id : undefined,
        name: String(m.name || "Project"),
        instructions: typeof m.instructions === "string" ? m.instructions : undefined,
        botIds: Array.isArray(m.botIds) ? m.botIds.map(String) : undefined,
      });
      reply({ type: "bot_projects_result", projects });
      return true;
    }
    case "bot_pages_list":
      reply({ type: "bot_pages", pages: listBotPages() });
      return true;
    case "bot_page_read":
      reply({ type: "bot_page", page: readBotPage(m.slug) });
      return true;
    case "bot_page_write":
      reply({ type: "bot_page", page: writeBotPage(m.slug, m.content), pages: listBotPages() });
      return true;
    case "bot_page_patch":
      reply({ type: "bot_page", page: patchBotPage(m.slug, m.target, m.replacement) });
      return true;
    case "connectors_list": {
      const creds = loadConnectorCredentials();
      const connectors = Object.values(CONNECTOR_TEMPLATES).map((t) => ({
        id: t.id,
        name: t.name,
        mcpEndpoint: creds[t.id]?.mcpEndpoint || t.mcpEndpoint,
        configured: Boolean(creds[t.id]?.accessToken || creds[t.id]?.clientId),
      }));
      reply({ type: "connectors", connectors });
      return true;
    }
    case "connector_auth_url": {
      const tpl = CONNECTOR_TEMPLATES[m.id];
      if (!tpl) {
        reply({
          type: "error",
          reason: "unknown_connector",
          detail: `Unknown connector: ${String(m.id)}`,
        });
        return true;
      }
      const pkce = buildPkceChallenge();
      const url = buildOAuthAuthorizeUrl(
        tpl,
        m.clientId,
        m.redirectUri,
        pkce.challenge,
        m.state || "iris",
      );
      reply({ type: "connector_auth", id: tpl.id, url, codeVerifier: pkce.verifier });
      return true;
    }
    case "connector_auth_exchange": {
      const out = await exchangeOAuthCode({
        connectorId: m.id,
        code: m.code,
        codeVerifier: m.codeVerifier,
        clientId: m.clientId,
        redirectUri: m.redirectUri,
        ...(m.clientSecret ? { clientSecret: m.clientSecret } : {}),
      });
      reply({ type: "connector_auth_done", ...out });
      return true;
    }
    case "document_save_desktop": {
      const dlDir = join(homedir(), "Downloads");
      mkdirSync(dlDir, { recursive: true });
      const safeName = uniqueExportName(
        exportFileName(
          basename(String(m.filename || "document.txt")).replace(/[<>:"/\\|?*]/g, "_") ||
            "document.txt",
        ),
        (n) => existsSync(join(dlDir, n)),
      );
      let target: string | null = join(dlDir, safeName);
      if (process.platform === "win32") {
        const ps = [
          "Add-Type -AssemblyName System.Windows.Forms;",
          "$f = New-Object System.Windows.Forms.Form; $f.TopMost = $true; $f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point(-32000,-32000); $f.ShowInTaskbar = $false;",
          "$d = New-Object System.Windows.Forms.SaveFileDialog;",
          `$d.InitialDirectory = '${dlDir.replace(/'/g, "''")}';`,
          `$d.FileName = '${safeName.replace(/'/g, "''")}';`,
          "$d.Filter = 'All files (*.*)|*.*';",
          "$d.Title = 'Save Iris Document';",
          "if ($d.ShowDialog($f) -eq 'OK') { Write-Output $d.FileName } else { Write-Output '__CANCEL__' }",
          "$f.Dispose();",
        ].join(" ");
        try {
          const { stdout } = await execFileAsync(
            "powershell.exe",
            ["-NoProfile", "-STA", "-Command", ps],
            { windowsHide: false, timeout: 120_000 },
          );
          const picked = stdout.trim();
          if (picked === "__CANCEL__" || !picked) {
            reply({ type: "document_save_cancelled", filename: safeName });
            return true;
          }
          target = picked;
        } catch {
          /* fallback to Downloads if dialog fails */
        }
      }
      writeFileSync(target, Buffer.from(String(m.base64 || ""), "base64"));
      try {
        if (process.platform === "win32") {
          spawn("explorer.exe", ["/select,", target], {
            detached: true,
            stdio: "ignore",
            windowsHide: true,
          }).unref();
        } else if (process.platform === "darwin") {
          spawn("open", ["-R", target], { detached: true, stdio: "ignore" }).unref();
        } else {
          spawn("xdg-open", [dlDir], { detached: true, stdio: "ignore" }).unref();
        }
      } catch {
        /* ignore reveal errors */
      }
      reply({ type: "document_saved_desktop", filename: basename(target), path: target });
      return true;
    }
    case "bot_files_list": {
      const id = String(m.id || "");
      reply({ type: "bot_files", id, files: listBotWorkspaceAndDocs(id) });
      return true;
    }
    case "bot_file_get": {
      const id = String(m.id || "");
      const kind = m.kind === "document" ? "document" : "workspace";
      const view = await readBotFileForViewer(id, {
        kind,
        ...(typeof m.path === "string" ? { path: m.path } : {}),
        ...(typeof m.docId === "string" ? { docId: m.docId } : {}),
      });
      if (!view.ok) {
        reply({ type: "bot_file_error", id, error: view.error });
        return true;
      }
      reply({ type: "bot_file_data", id, ...view });
      return true;
    }
    case "bot_file_open": {
      const id = String(m.id || "");
      const kind = m.kind === "document" ? "document" : "workspace";
      const out = openBotFileInDefaultApp(id, {
        kind,
        ...(typeof m.path === "string" ? { path: m.path } : {}),
        ...(typeof m.docId === "string" ? { docId: m.docId } : {}),
        ...(m.resolveOnly === true ? { resolveOnly: true } : {}),
      });
      if (!out.ok) {
        reply({ type: "bot_file_error", id, error: out.error });
        return true;
      }
      reply({ type: "bot_file_opened", id, filename: out.filename, path: out.fullPath });
      return true;
    }
    case "device_scopes_list":
      reply({ type: "device_scopes_result", scopes: listDeviceScopes() });
      return true;
    case "device_scope_set": {
      const role = (
        ["bot_guest", "viewer", "approver", "executor", "admin"].includes(String(m.role))
          ? m.role
          : "viewer"
      ) as DeviceRole;
      const allowedBotIds = Array.isArray(m.allowedBotIds)
        ? m.allowedBotIds.map((x) => String(x || "").trim()).filter(Boolean)
        : undefined;
      const scopes = setDeviceScope(String(m.deviceId || ""), role, m.label, allowedBotIds);
      reply({ type: "device_scopes_result", scopes });
      broadcastAll({ type: "device_scopes_result", scopes });
      return true;
    }
    case "plugin_inspect_bundle":
      reply({
        type: "plugin_inspect_result",
        manifest: inspectPluginManifest(String(m.rawJson || "")),
      });
      return true;
    case "plugin_install_json": {
      const out = installPluginFromJson(String(m.rawJson || ""));
      reply({ type: "plugin_install_result", ...out });
      return true;
    }
    case "plugin_load_cursor":
      reply({
        type: "plugin_inspect_result",
        manifest: loadCursorPluginFromRepo(String(m.repoRoot || process.cwd())),
      });
      return true;
    case "plugin_search": {
      const plugins = searchInstalledPlugins(String(m.query || ""));
      reply({
        type: "plugin_search_result",
        plugins: plugins.map((p) => ({ ...p, permissions: previewPluginPermissions(p) })),
      });
      return true;
    }
    case "plugin_uninstall": {
      const ok = uninstallPlugin(String(m.name || ""));
      const plugins = searchInstalledPlugins();
      reply({
        type: "plugin_search_result",
        removed: ok,
        plugins: plugins.map((p) => ({ ...p, permissions: previewPluginPermissions(p) })),
      });
      return true;
    }
    case "plugin_registry_fetch": {
      const out = await fetchPluginRegistry(String(m.url || ""));
      reply({
        type: "plugin_registry_result",
        ...out,
        updates: out.ok ? checkPluginUpdates(out.entries) : [],
      });
      return true;
    }
    case "push_subs_list":
      reply({ type: "push_subs_result", subs: listPushSubs() });
      return true;
    case "push_sub_save": {
      const provider = (
        ["ntfy", "unifiedpush", "webpush"].includes(String(m.provider)) ? m.provider : "ntfy"
      ) as PushSubProvider;
      const out = await savePushSub({
        label: String(m.label || provider),
        provider,
        endpoint: String(m.endpoint || ""),
        ...(m.authToken ? { authToken: String(m.authToken) } : {}),
      });
      reply({ type: "push_subs_result", ...out, subs: out.subs ?? listPushSubs() });
      return true;
    }
    case "push_sub_delete":
      reply({ type: "push_subs_result", ok: true, subs: deletePushSub(String(m.id || "")) });
      return true;
    case "push_sub_test": {
      const out = await dispatchPushAlert(
        String(m.title || "Iris Test Alert"),
        String(m.body || "Self-hosted push endpoint is connected."),
      );
      reply({ type: "push_test_result", ...out });
      return true;
    }
    case "os_keychain_status":
      reply({ type: "os_keychain_status_result", backend: detectOsKeychainBackend() });
      return true;
    case "schedule_calendar":
      reply({
        type: "schedule_calendar_result",
        report: buildScheduleCalendar(listSchedules(), new Date(), m.days ?? 7),
        held: listSchedules().filter((s) => Boolean(s.heldStep)),
        dlqCount: listDeadLetters().length,
      });
      return true;
    case "routine_dry_run": {
      const r = listRoutines().find((x) => x.id === m.id);
      if (!r) {
        reply({ type: "routine_dry_run_result", ok: false, error: "Routine not found." });
        return true;
      }
      const res = await dryRunRoutine(
        r,
        Date.now(),
        { judge: veniceJudge(), limiter: new RunLimiter() },
        m.sampleContext,
      );
      reply({ type: "routine_dry_run_result", ok: true, id: r.id, ...res });
      return true;
    }
    case "routine_event_emit":
      pushRoutineEvent(m.kind, String(m.detail || ""));
      reply({ type: "routine_event_queued", ok: true, kind: m.kind });
      return true;
    case "routine_dlq_list":
      reply({
        type: "routine_dlq_result",
        items: listDeadLetters(),
        held: listSchedules().filter((s) => Boolean(s.heldStep)),
      });
      return true;
    case "routine_dlq_pop": {
      const removed = popDeadLetter(String(m.id || ""));
      reply({
        type: "routine_dlq_result",
        removed,
        items: listDeadLetters(),
        held: listSchedules().filter((s) => Boolean(s.heldStep)),
      });
      return true;
    }
    case "commitments_list":
      reply({ type: "commitments_result", items: listCommitments() });
      return true;
    case "commitment_done":
      reply({ type: "commitments_result", items: completeCommitment(String(m.id || "")) });
      return true;
    case "commitment_extract": {
      const added = extractCommitments(String(m.text || ""));
      reply({ type: "commitments_result", added, items: listCommitments() });
      return true;
    }
    case "rollup_digest_get": {
      const kind = m.kind === "weekly" ? "weekly" : "evening";
      const entries = listSchedules()
        .filter((s) => s.lastRunAt)
        .map((s) => ({
          name: s.name,
          ok: s.lastStatus !== "error",
          summary: s.lastSummary || "",
          at: s.lastRunAt || 0,
        }));
      reply({ type: "rollup_digest_result", digest: buildRollupDigest(kind, entries) });
      return true;
    }
    case "workflow_save_comfy":
      reply({ type: "workflow_saved_comfy", workflow: saveComfyWorkflow(m.name, m.raw) });
      return true;
    case "workflow_list_comfy":
      reply({ type: "workflow_list_comfy_result", workflows: listComfyWorkflows() });
      return true;
    case "brand_kit_list":
      reply({ type: "brand_kits_result", kits: listBrandKits() });
      return true;
    case "brand_kit_save":
      reply({
        type: "brand_kits_result",
        kits: saveBrandKit({
          ...(m.id ? { id: m.id } : {}),
          name: m.name,
          palette: m.palette || [],
          ...(m.fontStyle ? { fontStyle: m.fontStyle } : {}),
          ...(m.negativeConstraints ? { negativeConstraints: m.negativeConstraints } : {}),
          ...(m.styleTokens ? { styleTokens: m.styleTokens } : {}),
        }),
      });
      return true;
    case "brand_kit_apply": {
      const kit = listBrandKits().find((k) => k.id === m.id);
      if (!kit) {
        reply({ type: "brand_kit_applied", ok: false, error: "Brand kit not found." });
        return true;
      }
      reply({ type: "brand_kit_applied", ok: true, ...applyBrandKitToPrompt(m.prompt, kit) });
      return true;
    }
    case "xy_grid_build":
      reply({ type: "xy_grid_result", cells: buildXyGridJobs(m.spec) });
      return true;
    case "comfy_support_assets":
      reply({ type: "comfy_support_assets_result", assets: COMFY_SUPPORT_ASSETS });
      return true;
    case "backup_export": {
      const archive = createEncryptedBackup(
        typeof m.passphrase === "string" && m.passphrase.trim()
          ? { passphrase: m.passphrase.trim() }
          : undefined,
      );
      reply({ type: "backup_exported", archive });
      return true;
    }
    case "backup_restore": {
      const targetHome = process.env.IRIS_HOME || join(homedir(), ".iris");
      const out = restoreEncryptedBackup(
        m.archive,
        targetHome,
        typeof m.passphrase === "string" && m.passphrase.trim() ? m.passphrase.trim() : undefined,
      );
      reply({ type: "backup_restored", ...out });
      return true;
    }
    case "first_run_probe":
      reply({ type: "first_run_probe_result", checks: await runFirstRunProbe() });
      return true;
    case "sync_state_get":
      reply({ type: "sync_state_result", state: getSyncedState() });
      return true;
    case "sync_state_patch": {
      const state = patchSyncedState(m.patch || {});
      reply({ type: "sync_state_updated", state });
      broadcastAll({ type: "sync_state_updated", state });
      return true;
    }
    case "untrusted_scan_secrets":
      reply({ type: "untrusted_scan_result", ...scanOutboundForSecrets(String(m.text || "")) });
      return true;
    case "bot_steer": {
      const queued = enqueueMidTurnMessage(String(m.botId || ""), String(m.text || ""), m.id);
      reply({
        type: "bot_steer_queued",
        botId: m.botId,
        queued,
        pending: pendingMidTurnCount(String(m.botId || "")),
      });
      return true;
    }
    case "bot_findings_list":
      reply({
        type: "bot_findings",
        items: listBotFindings({ limit: m.limit, sinceMs: m.sinceMs }),
      });
      return true;
    case "chief_of_staff_digest": {
      const findings = listBotFindings({ limit: m.limit ?? 20 });
      reply({
        type: "chief_of_staff_digest_result",
        digest: formatChiefOfStaffDigest(findings, m.maxChars),
        count: findings.length,
      });
      return true;
    }
    case "replit_leg_status":
      reply({ type: "replit_leg", ...replitLegStatus() });
      return true;
    case "replit_leg_set": {
      try {
        const next = saveReplitLegState(m.patch || {});
        reply({ type: "replit_leg", ok: true, ...replitLegStatus(), state: next });
      } catch (err) {
        reply({
          type: "replit_leg",
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          ...replitLegStatus(),
        });
      }
      return true;
    }
    case "voice_live_status":
      reply({ type: "voice_live_status_result", ...getVoiceLiveStatusSnapshot() });
      return true;
    case "voice_live_set":
      saveVoiceLivePref({ mode: m.mode, voice: m.voice, model: m.model });
      reply({ type: "voice_live_status_result", ok: true, ...getVoiceLiveStatusSnapshot() });
      return true;
    case "voice_live_session":
      reply({
        type: "voice_live_session_result",
        ...(await createVoiceLiveSession({ engine: m.engine, voice: m.voice, model: m.model })),
      });
      return true;
    default:
      return false;
  }
}
