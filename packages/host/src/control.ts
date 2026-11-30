import type { WebSocket } from "ws";
import { killTree } from "@iris/adapter-acp";
import {
  cdpAgentBusy,
  cdpBusyWindows,
  focusEditorTab,
  listEditorTabs,
  openCursorRepoNewChat,
} from "@iris/adapter-cursor";
import {
  focusAntigravityEditor,
  listAntigravityEditors,
  openAntigravityRepoNewChat,
} from "@iris/adapter-antigravity";
import {
  ClaudeSession,
  createCliClaudeRuntime,
  interruptActiveClaude,
  onAgentEvent,
} from "@iris/adapter-claude";
import { runClaudeTurn, steerClaudeTurn } from "./claude-turn.js";
import { splitTurns } from "./chat-turns.js";
import { editorFocusReply } from "./editor-focus.js";
import { mayFailOver, refusedBeforeRun } from "./leg-failover.js";
import { creditHoldNotes, creditHolds, holdForCredits, holdUntil } from "./credit-memory.js";
import { holdNote } from "./quota-holds.js";
import { cardBusy } from "./busy-state.js";
import { describeNoLeg } from "./no-leg-detail.js";
import { checkCliReply } from "./quota-hold.js";
import { runCliPrompt } from "./cli-leg-prompt.js";
import { withReplyStyle } from "./reply-style.js";
import { createCliSessionStore } from "./cli-sessions.js";
import { CLI_LEG_LABELS, resolveCliSpec } from "./cli-leg-registry.js";
import {
  cliLegReadiness,
  cliStatusReader,
  setCliLimitSource,
  setCliUsageReader,
} from "./cli-leg-shared.js";
import { createCliUsageStore } from "./cli-usage-store.js";
import { limitFromTurn, normalizeCliUsage } from "./cli-usage.js";
import { stopCliRuns, trackCliRun } from "./cli-active-run.js";
import { createCliRunRegistry, reapStaleCliRuns } from "./cli-run-registry.js";
import { listProcessLines } from "./process-table.js";
import { cliConfigFor, type CliLegId } from "./cli-leg-specs.js";
import { DEFAULT_APPROVAL_LEVEL, parseApprovalLevel } from "./approval-ladder.js";
import { createCliInstaller } from "./cli-install-handler.js";
import { createInstallRuntime } from "./cli-install-runtime.js";
import { CLI_CATALOG, type CliToolId } from "./cli-setup-catalog.js";

/** Most recent stream steps sent with each live-feed poll. */
const LIVE_STREAM_MAX = 200;
import { ClaudeRunError, claudeFailureText } from "./claude-failure.js";
import type { PairingService } from "./pairing.js";
import { snapshotLegs } from "./legs.js";
import { keyedTtlSingleFlight, ttlSingleFlight } from "./ttl-single-flight.js";
import { buildRunnerTally } from "./run-tally.js";
import { routePrompt } from "./route-prompt.js";
import { legFilter, pinnedLeg } from "./leg-scope.js";
import { withHostErrorReply } from "./host-error.js";
import { fallbackOrder } from "./model-ladder.js";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  PHONE_APPROVAL_TIMEOUT_MS,
  requestPhoneApproval,
  requestTimedPhoneApproval,
  settleApproval,
} from "./approvals.js";
import { deviceTokenOk, issueDeviceToken } from "./devices.js";
import { setupLeg } from "./leg-setup.js";
import { rememberTurn, withHandoff } from "./thread-handoff.js";
import { outOfTokens, tokenHandoffPrompt, type TokenHandoff } from "./token-handoff.js";
import { publishTurnNotice } from "./turn-notice.js";
import { readPrefs, savePrefs } from "./prefs.js";
import { lockedRepo, setLockedRepo } from "./workspace-lock.js";
import { listRepoCatalog } from "./repo-catalog.js";
import {
  listChanges,
  listRepoFiles,
  lockPath,
  readDiff,
  readNamedFile,
  searchRepoFiles,
} from "./workspace-file.js";
import { runPoolTurn } from "./pool-runtime.js";
import {
  antigravityBrainBusy,
  latestAntigravityActivity,
  latestAntigravityTurnMeta,
} from "./sources-antigravity.js";
import { liveFeedHead, liveFeedSince, readLiveEditSnapshot } from "./live-edit.js";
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
import { recordPairTiming } from "./pair-timing.js";
import { listAllHistory, loadChatView } from "./unified-chat.js";

export type ControlDeps = {
  pairing: PairingService;
  fingerprint: string;
  /** The host's current transport rungs, sent on pairing so the phone can refresh its ladder. */
  rungs?: () => unknown[];
  /** Where the paired-device list, the prefs and the CLI sessions are kept. Unset: the files under ~/.iris. */
  stateDir?: string;
};

function stateFile(dir: string | undefined, name: string): string | undefined {
  return dir ? join(dir, name) : undefined;
}

type InMsg =
  | { type: "pair"; code?: string; token?: string }
  | { type: "status" }
  | { type: "stream_history"; limit?: number }
  | { type: "chat"; id?: string }
  | { type: "history"; leg?: string }
  | { type: "editors"; leg?: string; query?: string }
  | { type: "editor_focus"; name: string; leg?: string }
  | { type: "cli_status" }
  | { type: "stop" }
  | { type: "cli_install"; confirmed?: boolean; tools?: string[] }
  | { type: "cli_signin"; confirmed?: boolean; tool: string }
  | { type: "file"; name: string }
  | { type: "changes" }
  | { type: "live_edit"; file?: string; since?: number }
  | { type: "new_chat" }
  | { type: "file_index" }
  | { type: "diff"; name: string }
  | {
      type: "prompt";
      text: string;
      model?: string;
      preset?: string;
      leg?: string;
      newChat?: boolean;
      /** Sent while a run is going (phone "steer" mode). Submitted as a normal prompt. */
      steer?: boolean;
      images?: { data: string; name?: string; type?: string }[];
    }
  | { type: "approval"; id?: string; decision: string }
  | { type: "prefs"; preset?: string; model?: string; leg?: string; approval?: string }
  | { type: "setup"; leg?: string }
  | { type: "repos" }
  | { type: "repo_lock"; path: string };

function send(ws: WebSocket, obj: unknown): void {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(obj));
}

/** Legs that run as a command-line agent over ACP, not through an open desktop window. */
const CLI_LEGS = new Set<string>(["cursor", "antigravity", "grok"]);

/** Sends one tool request to the phone and waits. No answer in time, or a Deny, means no. */
function askPhoneApproval(ws: WebSocket, summary: string): Promise<boolean> {
  const id = randomUUID();
  return requestTimedPhoneApproval(
    id,
    (labels) => send(ws, { type: "tool_approval", id, summary, labels }),
    PHONE_APPROVAL_TIMEOUT_MS,
  ).then((decision) => /allow|accept|yes/i.test(decision));
}

let turnsInFlight = 0;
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

/** Why a prompt found no leg to run it: the pinned leg, each leg's reason, and every hold with its reset time. */
function noLegDetail(
  legs: Parameters<typeof describeNoLeg>[0]["legs"],
  leg: string | undefined,
): string {
  return describeNoLeg({
    legs,
    pinned: leg ?? null,
    holdNotes: Object.values(creditHoldNotes(Date.now())),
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

async function pushChat(ws: WebSocket, id?: string): Promise<void> {
  const agBusy = antigravityBrainBusy() || (await cdpAgentBusy(9000));
  const windows = await cdpBusyWindows(9222);
  const curBusy = windows.some((w) => w.busy);
  const irisBusy = turnsInFlight > 0 || agBusy || curBusy;
  // Claude Code sessions run outside Iris (the desktop app, a terminal), from their hook markers.
  const claudeRuns = readClaudeSessions().filter((s) => s.running);
  // The run card follows Iris's own turn. Other apps' busy windows and Claude Code sessions still list as runners.
  const busy = cardBusy({
    turnsInFlight,
    promptStage,
    cursorWindowBusy: curBusy,
    antigravityBusy: agBusy,
    claudeSessionsOutside: claudeRuns.length,
  });
  const view = loadChatView(id);
  const agMeta = agBusy ? latestAntigravityTurnMeta() : { startedAt: null, label: null };
  const activity = irisBusy ? latestAntigravityActivity() || latestToolSummary(view.items) : null;
  const activeLabel = agMeta.label || (curBusy ? "Cursor Agent" : null);
  const runners = buildRunnerTally({
    windows,
    antigravity: {
      busy: agBusy,
      activity: agBusy ? latestAntigravityActivity() : null,
      since: agMeta.startedAt,
    },
    fallback: { busy: irisBusy, label: activeLabel || "Agent", activity, since: agMeta.startedAt },
    cursorFallback: latestToolSummary(view.items),
    claude: claudeRuns.map((s) => ({
      label: `Claude Code · ${s.folder}`,
      activity: null,
      since: s.since,
    })),
  });
  const split = splitTurns(view.items, irisBusy);
  send(ws, {
    type: "chat",
    source: view.source,
    id: view.id,
    title: view.title,
    items: split.chat,
    stream: split.stream,
    busy,
    busySince: agMeta.startedAt ?? claudeRuns[0]?.since ?? null,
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

export function createControlHandler(deps: ControlDeps) {
  const paired = new WeakMap<WebSocket, string>();
  // Callers within the time to live share one status snapshot and one change list (see ttl-single-flight.ts).
  const legsSnapshot = ttlSingleFlight(() => snapshotLegs(), LEGS_SNAPSHOT_TTL_MS);
  const changesFor = keyedTtlSingleFlight((cwd: string) => listChanges(cwd), CHANGES_TTL_MS);
  const sockets = new Set<WebSocket>();
  const activeChat = new WeakMap<WebSocket, string | undefined>();
  let pendingNewChat = false;
  const broadcast = (obj: unknown) => {
    for (const sock of sockets) send(sock, obj);
  };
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
      streamLegStep(turnId, { kind: "thought", part: "text", text: text.slice(0, 4000), at });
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

  // A Claude Code turn that started outside Iris ends here, so the phones and desktop clear their run card.
  startClaudeActivityWatch((done) => {
    broadcast({
      type: "turn_complete",
      leg: "claude",
      model: `Claude Code · ${done.folder}`,
      text: (done.text || "Reply ready").slice(0, 180),
    });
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

  // A message that fails inside is answered with host_error (see host-error.ts), never left to reject.
  const handle = async (ws: WebSocket, text: string) => {
    let msg: InMsg;
    try {
      msg = JSON.parse(text) as InMsg;
    } catch {
      send(ws, { type: "error", reason: "bad_json" });
      return;
    }

    if (msg.type === "approval") {
      const ok = msg.id ? settleApproval(msg.id, msg.decision) : false;
      send(ws, { type: "approval_result", id: msg.id ?? null, ok, decision: msg.decision });
      return;
    }

    if (msg.type === "pair") {
      const pairStartedAt = Date.now();
      const byToken = msg.token ? await deviceTokenOk(msg.token, files.devices) : false;
      const result = byToken
        ? deps.pairing.pair(deps.fingerprint)
        : deps.pairing.pair(msg.code ?? "");
      if (!result.ok) {
        recordPairTiming({
          reply: "error",
          reason: result.reason,
          ms: Date.now() - pairStartedAt,
          byToken,
        });
        send(ws, { type: "error", reason: result.reason });
        return;
      }
      paired.set(ws, result.sessionId);
      sockets.add(ws);
      const token = byToken && msg.token ? msg.token : await issueDeviceToken(files.devices);
      // The phone gives a pairing a few seconds to answer, and a fresh snapshot can take longer. So the reply goes
      // out now with the last snapshot (empty before the first one), and a fresh snapshot follows as a status.
      const snap = legsSnapshot.peek();
      const prefs = await readPrefs(files.prefs);
      recordPairTiming({ reply: "paired", ms: Date.now() - pairStartedAt, byToken });
      send(ws, {
        type: "paired",
        sessionId: result.sessionId,
        fingerprint: deps.fingerprint,
        token,
        rungs: deps.rungs?.() ?? [],
        prefs,
        bestLeg: snap?.bestLeg ?? null,
        legs: snap?.legs ?? [],
        models: snap?.models ?? [],
        usage: snap?.usage ?? null,
        pickedModel: snap?.pickedModel ?? null,
      });
      void legsSnapshot()
        .then((fresh) => {
          if (!sockets.has(ws)) return;
          send(ws, {
            type: "status",
            paired: true,
            fingerprint: deps.fingerprint,
            bestLeg: fresh.bestLeg,
            legs: fresh.legs,
            models: fresh.models,
            usage: fresh.usage,
            pickedModel: fresh.pickedModel,
          });
        })
        .catch(() => undefined);
      pushChat(ws);
      return;
    }

    if (!paired.has(ws) && msg.type !== "status") {
      if (
        msg.type === "prompt" ||
        msg.type === "chat" ||
        msg.type === "history" ||
        msg.type === "editors" ||
        msg.type === "editor_focus" ||
        msg.type === "file" ||
        msg.type === "file_index" ||
        msg.type === "changes" ||
        msg.type === "live_edit" ||
        msg.type === "new_chat" ||
        msg.type === "cli_status" ||
        msg.type === "cli_install" ||
        msg.type === "cli_signin" ||
        msg.type === "diff"
      ) {
        send(ws, { type: "error", reason: "not_paired" });
        return;
      }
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

    if (msg.type === "setup") {
      const detail = setupLeg(msg.leg || "");
      send(ws, { type: "setup_result", leg: msg.leg ?? null, detail });
      return;
    }

    if (msg.type === "prefs") {
      const prefs = await savePrefs(
        { preset: msg.preset, model: msg.model, leg: msg.leg, approval: msg.approval },
        files.prefs,
      );
      broadcast({ type: "prefs", ...prefs });
      // The model for a command-line leg is set on its own session when a prompt runs. The window is not touched.
      return;
    }

    if (msg.type === "status") {
      const snap = await legsSnapshot();
      send(ws, {
        type: "status",
        paired: paired.has(ws),
        fingerprint: deps.fingerprint,
        bestLeg: snap.bestLeg,
        legs: snap.legs,
        models: snap.models,
        usage: snap.usage,
        pickedModel: snap.pickedModel,
      });
      return;
    }

    if (msg.type === "editors") {
      const hits = await searchRepoFiles(msg.query?.trim() || "");
      send(ws, { type: "editors", tabs: hits.map((name) => ({ name, label: name, disk: true })) });
      return;
    }

    if (msg.type === "file_index") {
      const files = await listRepoFiles();
      send(ws, { type: "file_index", files, total: files.length });
      return;
    }

    if (msg.type === "changes") {
      send(ws, { type: "changes", files: await changesFor(lockPath()) });
      return;
    }

    if (msg.type === "live_edit") {
      const snap = await readLiveEditSnapshot(msg.file);
      const events = liveFeedSince(Number(msg.since) || 0);
      const view = loadChatView(activeChat.get(ws));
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

    if (msg.type === "new_chat") {
      pendingNewChat = true;
      activeChat.delete(ws);
      const lock = lockedRepo();
      send(ws, { type: "new_chat_ack", repo: lock.name });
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
      const file = await readNamedFile(msg.name);
      send(
        ws,
        file
          ? { type: "file", name: msg.name, path: file.path, text: file.text }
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

    if (msg.type === "repos") {
      const lock = lockedRepo();
      send(ws, { type: "repos", lock, repos: await listRepoCatalog(lock) });
      return;
    }

    if (msg.type === "repo_lock") {
      try {
        const prev = lockedRepo().path;
        const lock = setLockedRepo(msg.path);
        if (prev !== lock.path) {
          pendingNewChat = true;
          activeChat.delete(ws);
          void (async () => {
            if (!(await cdpAgentBusy(9222))) {
              await openCursorRepoNewChat({ repoPath: lock.path, repoName: lock.name }).catch(
                () => null,
              );
            }
            if (!(await cdpAgentBusy(9000)) && !antigravityBrainBusy()) {
              await openAntigravityRepoNewChat({ repoPath: lock.path, repoName: lock.name }).catch(
                () => null,
              );
            }
          })();
        }
        send(ws, { type: "repos", lock, repos: await listRepoCatalog(lock) });
      } catch (err) {
        send(ws, {
          type: "error",
          reason: "repo_lock",
          detail: err instanceof Error ? err.message : String(err),
        });
      }
      return;
    }

    if (msg.type === "history") {
      try {
        const conversations = await listAllHistory();
        send(ws, { type: "history", conversations });
      } catch (err) {
        send(ws, { type: "history", conversations: [], error: String(err) });
      }
      return;
    }

    if (msg.type === "stream_history") {
      send(ws, { type: "stream_history", turns: recentStreamTurns(Number(msg.limit) || 5) });
      return;
    }

    if (msg.type === "chat") {
      if (!msg.id || msg.id === "unified") activeChat.delete(ws);
      else activeChat.set(ws, msg.id);
      await pushChat(ws, activeChat.get(ws));
      return;
    }

    if (msg.type === "stop") {
      // The phone's Stop ends the command-line run and the Claude run in progress. Each reports its own reply.
      stopCliRuns();
      interruptActiveClaude();
      return;
    }

    if (msg.type === "prompt") {
      if (msg.steer && steerClaudeTurn(msg.text)) {
        send(ws, {
          type: "prompt_result",
          leg: "claude",
          stopReason: "submitted",
          detail: "Steering Claude Code: stopping this step and resuming with your message.",
        });
        return;
      }
      const turnStartedAt = Date.now();
      setPromptStage("Sending your prompt…");
      const streamTurn = beginStreamTurn(msg.text);
      const streamId = streamTurn.turn;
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
        streamLegStep(streamId, {
          kind: "end",
          stopReason: "error:no_available_leg",
          at: Date.now(),
        });
        endStreamTurn();
        send(ws, {
          type: "error",
          reason: "no_available_leg",
          detail: noLegDetail(snap.legs, pinnedLeg(msg.preset, msg.leg)),
          legs: snap.legs,
        });
        return;
      }

      const cursorLeft = snap.usage.products.find((p) => p.id === "cursor")?.d7Left ?? null;
      const groups = snap.antiGroups;
      const poolLeg = snap.legs.find((l) => l.id === "pool" && l.connected);
      const poolProd = snap.usage.products.find((p) => p.id === "pool");
      const quota = {
        cursorLeft,
        groups,
        claudeOn: snap.legs.some((l) => l.id === "claude" && l.connected),
        antiOn: snap.legs.some((l) => l.id === "antigravity" && l.connected),
        grokOn: snap.legs.some((l) => l.id === "grok" && l.connected),
        poolOn: Boolean(poolLeg),
        poolLeft: poolProd?.d7Left ?? null,
        poolModel: poolLeg?.model ?? null,
        poolModels: snap.poolModels,
        creditsOut: creditHolds(Date.now()),
      };
      const routed = routePrompt({
        text: msg.text,
        preset: msg.preset,
        model: msg.model,
        fallbackModel: snap.pickedModel ?? undefined,
        quota,
      });
      streamLegStep(streamId, { kind: "note", text: routed.note, at: Date.now() });
      // A route with nothing left to run does not name a model it cannot use.
      setPromptStage(routed.nothingFunded ? null : `Routing to ${routed.pick.label}…`);
      // A model that runs out of tokens hands the work on: the next agent gets the request and what was done so far.
      let prompt = withHandoff(msg.text);
      const tokenHandoffs: TokenHandoff[] = [];
      const funded = fallbackOrder(
        routed.preset === "manual" ? "max" : (routed.preset ?? "max"),
        quota,
      );
      const baseOrder = [routed.pick, ...funded.filter((m) => m.id !== routed.pick.id)];
      // Only a Manual model pick is pinned, to its own leg. Auto and the presets may run on any leg.
      const order = baseOrder.filter(legFilter(pinnedLeg(routed.mode, routed.pick.leg)));
      const dead = new Set<string>();
      // Models Claude Code refused before any tool ran, for example Fable without usage credits.
      const refusedModels = new Set<string>();
      const failures: string[] = [];
      const lock = lockedRepo();
      // The command-line legs run in this repo. Open window titles no longer matter, so none are compared.
      send(ws, { type: "repo_alert", repo: lock.name, mismatches: [] });
      turnsInFlight += 1;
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
              const model = pick.id.slice(pick.id.indexOf(":") + 1);
              setPromptStage(`${pick.label} is working…`);
              // Steer messages stop the run and resume the same Claude session with the new text.
              const out = await runClaudeTurn(
                prompt,
                async (text, resume) => {
                  const session = new ClaudeSession({
                    runtime: createCliClaudeRuntime(),
                    model,
                    ...(resume ? { resume } : {}),
                  });
                  const run = await session.run(text);
                  if (run.stopReason.startsWith("error:")) {
                    throw new ClaudeRunError(run.stopReason, run.texts.join("\n"), run.toolUses);
                  }
                  return { stopReason: run.stopReason, sessionId: run.sessionId, texts: run.texts };
                },
                () => interruptActiveClaude(),
              );
              const finalText = out.texts[out.texts.length - 1] || out.texts[0] || "";
              rememberTurn("claude", msg.text, finalText || out.stopReason, {
                startedAt: turnStartedAt,
                model: pick.label,
                effort: pick.effort || pick.level,
              });
              send(ws, {
                type: "prompt_result",
                leg: "claude",
                model: pick.label,
                effort: pick.effort,
                stopReason: out.stopReason,
                // Separate messages are separate paragraphs; a single newline would run them together.
                detail: out.texts.join("\n\n").slice(0, 4000) || "Submitted to Claude Code (cloud)",
              });
              // The final reply is the notification moment: tray balloon here, phone and desktop via turn_complete.
              publishTurnNotice("Iris · Claude Code", finalText.slice(0, 180) || "Reply ready");
              broadcast({
                type: "turn_complete",
                leg: "claude",
                model: pick.label,
                text: (finalText || "Reply ready").slice(0, 180),
              });
              void pushChat(ws, activeChat.get(ws));
              setTimeout(() => void pushChat(ws, activeChat.get(ws)), 1500);
              sent = true;
              break;
            }
            if (leg === "pool") {
              const out = await runPoolTurn(prompt, model, {
                images: msg.images,
                onApproval: (summary) =>
                  new Promise((resolve) => {
                    const id = randomUUID();
                    void requestPhoneApproval(id, () => {
                      send(ws, { type: "tool_approval", id, summary });
                    }).then((decision) => resolve(/allow|accept|yes/i.test(decision)));
                  }),
              });
              rememberTurn("pool", msg.text, out.text, { startedAt: turnStartedAt });
              send(ws, {
                type: "prompt_result",
                leg: "pool",
                model: out.model,
                effort: pick.effort,
                text: out.text,
                stopReason: out.stopReason,
                detail: out.text.slice(0, 4000),
              });
              finishLegStream(streamId, out.text, out.stopReason || "submitted");
              publishTurnNotice("Iris · Pool", out.text.slice(0, 180) || "Reply ready");
              broadcast({
                type: "turn_complete",
                leg: "pool",
                model: out.model,
                text: (out.text || "Reply ready").slice(0, 180),
              });
              void pushChat(ws, activeChat.get(ws));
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
              runStarted = true;
              setPromptStage(`${pick.label} is working…`);
              // Set once a tool runs. A quota notice after that is reported, not run again elsewhere.
              let ranTools = false;
              const out = await runCliPrompt({
                spec,
                level: approval,
                text: withReplyStyle(prompt),
                cwd: lock.path,
                chatKey: activeChat.get(ws) ?? "unified",
                newChat: Boolean(msg.newChat || pendingNewChat),
                sessions: cliSessions,
                configFor: cliConfigFor(cliLeg, pick),
                askPhone: (summary) => askPhoneApproval(ws, summary),
                stream: (event) => {
                  if (event.kind === "tool" || event.kind === "edit" || event.kind === "result") {
                    ranTools = true;
                  }
                  streamLegStep(streamId, event);
                },
                trackRun: trackCliRun,
                runs: cliRuns,
              });
              pendingNewChat = false;
              // What the turn consumed, and any limit it hit. A limit parks the leg until its cooldown ends.
              const turnUsage = normalizeCliUsage(out.usage);
              cliUsage.recordTurn(cliLeg, turnUsage);
              const turnLimit = limitFromTurn({ stopReason: out.stopReason, text: out.text });
              if (turnLimit) cliUsage.limit(cliLeg, turnLimit);
              else if (!out.stopReason.startsWith("error") && out.stopReason !== "cancelled") {
                cliUsage.clearLimit(cliLeg);
              }
              // A quota notice is not an answer. Its models are held until the reset. With no tool run, the
              // prompt moves to the next model; otherwise the notice is the reply and nothing runs again.
              const check = checkCliReply({
                text: out.text,
                ranTools,
                pick,
                quota,
                now: Date.now(),
              });
              if (check.kind !== "answer") {
                const held = holdNote(pick.label, check.retryAt);
                for (const id of check.holdIds) holdUntil(id, check.retryAt, held);
                streamLegStep(streamId, { kind: "note", text: check.note, at: Date.now() });
                if (check.kind === "retry") {
                  for (const id of check.holdIds) refusedModels.add(id);
                  failures.push(`${leg}: ${out.text}`);
                  continue;
                }
              }
              rememberTurn(cliLeg, msg.text, out.text || out.stopReason, {
                startedAt: turnStartedAt,
                model: pick.label,
                effort: pick.effort || pick.level,
              });
              send(ws, {
                type: "prompt_result",
                leg: cliLeg,
                model: pick.label,
                effort: pick.effort,
                approval,
                stopReason: out.stopReason,
                configErrors: out.configErrors,
                permissions: out.permissions.map((p) => ({
                  title: p.title,
                  kind: p.kind,
                  decision: p.decision,
                })),
                turnUsage,
                text: out.text,
                detail: out.text.slice(0, 4000) || `Stopped: ${out.stopReason}`,
              });
              finishLegStream(streamId, out.text, out.stopReason, turnUsage ?? undefined);
              publishTurnNotice(
                `Iris · ${CLI_LEG_LABELS[cliLeg]}`,
                out.text.slice(0, 180) || "Reply ready",
              );
              broadcast({
                type: "turn_complete",
                leg: cliLeg,
                model: pick.label,
                text: (out.text || "Reply ready").slice(0, 180),
              });
              void pushChat(ws, activeChat.get(ws));
              setTimeout(() => void pushChat(ws, activeChat.get(ws)), 1500);
              sent = true;
              break;
            }
          } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            if (outOfTokens(err)) {
              // This model is drained: skip it for now and give its work to the next agent in line.
              holdForCredits(pick.id, Date.now());
              refusedModels.add(pick.id);
              failures.push(`${leg}: ${detail}`);
              tokenHandoffs.push({ from: pick.label, partial: detail });
              streamLegStep(streamId, {
                kind: "note",
                text: `${pick.label} ran out of tokens, so the work moves to the next agent in line.`,
                at: Date.now(),
              });
              prompt = withHandoff(tokenHandoffPrompt(msg.text, tokenHandoffs));
              continue;
            }
            if (!mayFailOver(err, runStarted)) {
              // The prompt may already be running on this leg. Another leg would run it a second time.
              send(ws, { type: "error", reason: "leg_unconfirmed", detail, legs: snap.legs });
              sent = true;
              break;
            }
            if (refusedBeforeRun(err)) {
              // Claude Code refused this model before it ran a tool, e.g. Fable without usage credits.
              // Nothing ran, so the next model in the order may take the prompt.
              streamLegStep(streamId, {
                kind: "note",
                text: `${pick.label} has no usage credits, so the prompt moves to the next model.`,
                at: Date.now(),
              });
              holdForCredits(pick.id, Date.now());
              refusedModels.add(pick.id);
              failures.push(`${leg}: ${detail}`);
              continue;
            }
            if (leg === "claude") {
              // Claude Code may already have edited files. Never re-run the prompt on another leg.
              send(ws, {
                type: "error",
                reason: "claude_failed",
                detail: claudeFailureText(detail),
                legs: snap.legs,
              });
              sent = true;
              break;
            }
            dead.add(leg);
            failures.push(`${leg}: ${detail}`);
          }
        }
        if (!sent) {
          const at = Date.now();
          streamLegStep(streamId, { kind: "end", stopReason: "error:no_available_leg", at });
          send(ws, {
            type: "error",
            reason: "no_available_leg",
            detail: [
              failures.join("\n"),
              noLegDetail(snap.legs, pinnedLeg(routed.mode, routed.pick.leg)),
            ]
              .filter(Boolean)
              .join("\n\n"),
            legs: snap.legs,
          });
        }
      } finally {
        turnsInFlight = Math.max(0, turnsInFlight - 1);
        setPromptStage(null);
        endStreamTurn();
      }
    }
  };
  return withHostErrorReply(handle);
}

export { snapshotLegs } from "./legs.js";
