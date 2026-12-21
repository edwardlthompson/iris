import type { JsonRpcId } from "./rpc.js";
import {
  AcpClient,
  type PermissionRequest,
  type SessionResult,
  type SessionUpdate,
} from "./client.js";
import type { PermissionDecision } from "./permission.js";
import { MessageText } from "./message-text.js";
import { killTree, spawnAcp, type AcpLaunch } from "./spawn.js";
import {
  AcpRpcError,
  isQuotaExceeded,
  updateIsQuotaExceeded,
  type RouterQuotaView,
} from "./quota.js";
import { mediaPromptBlocks, type AcpMedia } from "./media.js";
import { isPlanModeId, refusesRemoteSignInAndPlan } from "./remote-guard.js";
import type { ChildProcessWithoutNullStreams } from "node:child_process";

export type TurnPermission = { title: string; kind: string | null; decision: PermissionDecision };

export type AcpTurnOptions = {
  launch: AcpLaunch;
  prompt: string;
  cwd: string;
  resumeSessionId?: string | null;
  /** Branch this session with session/fork instead of replaying the thread. Ignored by agents that do not advertise fork. */
  forkFromSessionId?: string | null;
  /** With a fork, stop the copied history after this step (session/fork messageId). */
  forkAtMessageId?: string | null;
  mode?: string | null;
  /** Shorthand for a session/set_config_option with configId "model". */
  model?: string | null;
  /** Other session config options, such as reasoning effort. Each one the agent refuses is reported. */
  configOptions?: Array<{ configId: string; value: string }>;
  /** Picks config options from what the new session offers, e.g. the model ids the agent lists. */
  configFor?: (session: SessionResult) => Array<{ configId: string; value: string }>;
  authMethodId?: string | null;
  /** Files attached to this prompt. Sent only as the agent's initialize reply says it accepts them. */
  media?: AcpMedia[];
  /** MCP servers to forward in session/new, session/load, and session/fork (A-041). */
  mcpServers?: unknown[];
  /** Ends a turn that has produced nothing for this long. Paused while a permission waits for the phone. */
  idleTimeoutMs: number;
  /** How long the agent has to honour a cancel before its process tree is killed. */
  cancelGraceMs?: number;
  /** Answers each permission request. A throw or a missing answer means reject. */
  decide: (request: PermissionRequest) => Promise<PermissionDecision>;
  /** Answers mid-turn MCP/ACP elicitation prompts. Unset replies with an empty string so turns never hang. */
  onElicitation?: (request: {
    id: JsonRpcId;
    message?: string;
    schema?: unknown;
  }) => Promise<string>;
  onUpdate?: (update: SessionUpdate) => void;
};

export type AcpTurnResult = {
  stopReason: string;
  sessionId: string | null;
  resumed: boolean;
  /** True when the session came from session/fork. */
  forked: boolean;
  /** Whether the agent advertised session/fork. Null when the turn never got as far as initialize. */
  canFork: boolean | null;
  text: string;
  usage: unknown;
  configErrors: string[];
  permissions: TurnPermission[];
  /** Remaining percents from the agent's quota snapshot, when it advertises quota. */
  quota: RouterQuotaView | null;
  /** Names of attached files not sent because the agent does not accept that kind of file. */
  mediaSkipped: string[];
  /** The agent's own name and version from initialize. Null when the turn never got that far. */
  agent: { name: string; version: string } | null;
  /** The id of the newest message in this reply, for branching a chat from it. Null when the agent gave no ids. */
  lastMessageId: string | null;
};

export type AcpTurnHandle = {
  result: Promise<AcpTurnResult>;
  cancel: () => void;
  pid: number | undefined;
};

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Starts one prompt turn on its own agent process. The process tree is gone when the result settles. */
export function startAcpTurn(opts: AcpTurnOptions): AcpTurnHandle {
  const child = spawnAcp(opts.launch);
  const client = new AcpClient(child.stdin, child.stdout);
  client.on("elicitation", (req) => {
    void (async () => {
      try {
        const answer = opts.onElicitation ? await opts.onElicitation(req) : "";
        client.answerElicitation(req.id, answer);
      } catch {
        client.answerElicitation(req.id, "");
      }
    })();
  });
  const replyText = new MessageText();
  const permissions: TurnPermission[] = [];
  let usage: unknown = null;
  let openApprovals = 0;
  let idle: ReturnType<typeof setTimeout> | undefined;
  let grace: ReturnType<typeof setTimeout> | undefined;
  let stopOverride: string | null = null;
  let finished = false;
  let sessionId: string | null = null;
  let resumed = false;
  let forked = false;
  let canFork: boolean | null = null;
  let mediaSkipped: string[] = [];
  let mediaSent = 0;
  // session/load replays the earlier conversation as updates before it answers. Only updates after the
  // prompt is sent belong to this turn, so the replay is not counted as the reply or shown as live steps.
  let promptSent = false;
  const configErrors: string[] = [];
  let stopWith: (reason: string) => void = () => {};
  const stopped = new Promise<string>((resolve) => {
    stopWith = resolve;
  });
  const failure = new Promise<never>((_, reject) => {
    child.on("error", (err) => {
      if (stopOverride) return;
      reject(err);
    });
    child.on("exit", (code, signal) => {
      // A Stop kill must not become error:stdio closed — stopOverride already names the reason.
      if (stopOverride) return;
      reject(new Error(`agent exited (${code ?? signal ?? "unknown"})`));
    });
  });
  failure.catch(() => {});

  const armIdle = (): void => {
    clearTimeout(idle);
    if (finished || openApprovals > 0 || stopOverride) return;
    idle = setTimeout(() => beginStop("timeout"), opts.idleTimeoutMs);
  };

  const beginStop = (reason: string): void => {
    if (finished || stopOverride) return;
    stopOverride = reason;
    clearTimeout(idle);
    try {
      client.cancel();
    } catch {
      /* the session has not started yet */
    }
    // Owner Stop: resolve cancelled first, then kill. Killing first races the exit handler into an error.
    if (reason === "cancelled") {
      stopWith(reason);
      try {
        killTree(child.pid);
      } catch {
        /* already gone */
      }
      return;
    }
    grace = setTimeout(() => stopWith(reason), opts.cancelGraceMs ?? 5_000);
  };

  client.on("update", (u: SessionUpdate) => {
    if (!promptSent) return;
    const update = u.update;
    replyText.add(update);
    if (update.sessionUpdate === "usage_update") usage = update;
    if (updateIsQuotaExceeded(update)) stopOverride = "error:quota exceeded";
    try {
      opts.onUpdate?.(u);
    } catch {
      /* a broken listener must not stop the turn */
    }
    armIdle();
  });

  client.on("permission", (req: PermissionRequest) => {
    openApprovals += 1;
    clearTimeout(idle);
    const title = req.toolCall.title;
    const kind = req.toolCall.kind ?? null;
    void opts
      .decide(req)
      .catch((): PermissionDecision => "reject")
      .then((decision) => {
        client.answerPermission(req, decision);
        permissions.push({ title, kind, decision });
      })
      .catch(() => {})
      .finally(() => {
        openApprovals -= 1;
        armIdle();
      });
  });

  client.on("request", (msg: { id?: JsonRpcId | null; method?: string }) => {
    if (msg.id !== undefined && msg.id !== null) {
      client.rejectRequest(msg.id, -32601, `Iris does not support ${msg.method ?? "this request"}`);
    }
  });

  const result = (stopReason: string): AcpTurnResult => ({
    stopReason,
    sessionId,
    resumed,
    forked,
    canFork,
    text: replyText.text(),
    usage,
    configErrors: [...configErrors],
    permissions: [...permissions],
    quota: client.agentSupportsQuota ? client.quota : null,
    mediaSkipped: [...mediaSkipped],
    agent: client.agentIdentity,
    lastMessageId: replyText.messageId(),
  });

  const run = async (): Promise<AcpTurnResult> => {
    await client.initialize();
    canFork = client.agentSupportsFork;
    // Antigravity 1.5.29 refuses sign-in and plan switches sent over Remote Control, so Iris does not send them to it.
    const remoteRefused = refusesRemoteSignInAndPlan(client.agentIdentity);
    if (opts.authMethodId && !remoteRefused) await client.authenticate(opts.authMethodId);
    if (opts.forkFromSessionId && client.agentSupportsFork) {
      try {
        sessionId = await client.forkSession(
          opts.forkFromSessionId,
          opts.cwd,
          opts.forkAtMessageId,
          opts.mcpServers ?? [],
        );
        forked = true;
      } catch {
        /* the agent does not know this session: start a new one below */
      }
    }
    if (!sessionId && opts.resumeSessionId && client.agentSupportsLoad) {
      try {
        await client.loadSession(opts.resumeSessionId, opts.cwd, opts.mcpServers ?? []);
        sessionId = opts.resumeSessionId;
        resumed = true;
      } catch {
        /* the agent does not know this session: start a new one below */
      }
    }
    if (!sessionId) sessionId = await client.newSession(opts.cwd, opts.mcpServers ?? []);
    if (opts.mode && !(remoteRefused && isPlanModeId(opts.mode))) await client.setMode(opts.mode);
    const wanted = [
      ...(opts.model ? [{ configId: "model", value: opts.model }] : []),
      ...(opts.configOptions ?? []),
      ...(opts.configFor?.(client.sessionInfo ?? {}) ?? []),
    ];
    for (const option of wanted) {
      try {
        await client.setConfig(option.configId, option.value);
      } catch (err) {
        configErrors.push(`${option.configId}=${option.value}: ${errorText(err)}`);
      }
    }
    if (stopOverride) return result(stopOverride);
    armIdle();
    promptSent = true;
    const media = mediaPromptBlocks(opts.media ?? [], client.agentPromptCapabilities);
    mediaSkipped = media.skipped;
    mediaSent = media.blocks.length;
    const reply = client.prompt(opts.prompt, media.blocks).then(
      (r) => {
        const reported = r.usage ?? r._meta?.usage ?? null;
        if (reported) usage = reported;
        return r.stopReason;
      },
      (err: unknown) => {
        if (isQuotaExceeded(err)) return "error:quota exceeded";
        // -32602 on a prompt that carried media means the agent refused the files, not the text.
        if (mediaSent > 0 && err instanceof AcpRpcError && err.code === -32602) {
          return `error:media rejected: ${err.message}`;
        }
        return `error:${errorText(err)}`;
      },
    );
    const reason = await Promise.race([reply, stopped]);
    return result(stopOverride ?? reason);
  };

  const done = (async (): Promise<AcpTurnResult> => {
    try {
      return await Promise.race([run(), failure]);
    } catch (err) {
      // Stop during initialize/load rejects pending RPC as "stdio closed"; keep the owner's reason.
      return result(stopOverride ?? `error:${errorText(err)}`);
    } finally {
      finished = true;
      clearTimeout(idle);
      clearTimeout(grace);
      client.close();
      await shutdown(child);
    }
  })();

  return { result: done, cancel: () => beginStop("cancelled"), pid: child.pid };
}

/** Closes the agent's input so it can exit cleanly, then kills whatever is still running. */
async function shutdown(child: ChildProcessWithoutNullStreams): Promise<void> {
  if (child.exitCode === null && child.signalCode === null) {
    try {
      child.stdin.end();
    } catch {
      /* already closed */
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, 1_500);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
    });
  }
  killTree(child.pid);
}
