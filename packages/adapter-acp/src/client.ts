import type { Readable, Writable } from "node:stream";
import { EventEmitter } from "node:events";
import { NdjsonRpc, type JsonRpcId, type JsonRpcMessage } from "./rpc.js";
import { ACP_CAPABILITIES } from "./capabilities.js";
import {
  pickPermissionOption,
  setsRiskyEnv,
  type PermissionDecision,
  type PermissionOption,
} from "./permission.js";
import { antigravityAtLeast } from "./remote-guard.js";
import type { Capabilities } from "@iris/protocol";
import type { PromptBlock, PromptCapabilities } from "./media.js";
import {
  advertisesQuota,
  isQuotaExceeded,
  routerQuotaView,
  updateIsQuotaExceeded,
  type RouterQuotaView,
} from "./quota.js";

export type SessionUpdate = {
  sessionId: string;
  update: Record<string, unknown>;
};

export type PermissionRequest = {
  id: JsonRpcId;
  sessionId: string;
  toolCall: { toolCallId: string; title: string; kind?: string; rawInput?: unknown };
  options: PermissionOption[];
};

export type ElicitationRequest = {
  id: JsonRpcId;
  sessionId: string;
  message: string;
};

export type InitResult = {
  protocolVersion: number;
  agentInfo?: { name: string; version: string };
  agentCapabilities?: {
    loadSession?: boolean;
    sessionCapabilities?: { fork?: unknown; [key: string]: unknown };
    promptCapabilities?: PromptCapabilities;
    [key: string]: unknown;
  };
  authMethods?: Array<{ id: string; name?: string }>;
};

/** What session/new, session/load and session/set_* return. Each agent fills different keys. */
export type SessionResult = {
  sessionId?: string;
  modes?: unknown;
  models?: unknown;
  configOptions?: unknown;
};

/** Some agents report usage at the top level of the reply; Grok reports it under `_meta`. */
export type PromptResult = { stopReason: string; usage?: unknown; _meta?: { usage?: unknown } };

/** Per-method reply limits. session/prompt has none: a turn can run for minutes, so the caller watches for idleness. */
export const ACP_TIMEOUTS_MS: Record<string, number> = {
  initialize: 30_000,
  authenticate: 60_000,
  "session/new": 60_000,
  "session/load": 60_000,
  "session/fork": 60_000,
  "session/set_mode": 15_000,
  "session/set_config_option": 15_000,
  "quota/status": 15_000,
};

/** ACP client: initialise → session → prompt / cancel; surfaces tools, permissions and unknown agent requests. */
export class AcpClient extends EventEmitter {
  readonly capabilities: Capabilities = ACP_CAPABILITIES;
  private readonly rpc: NdjsonRpc;
  private sessionId: string | null = null;
  private session: SessionResult | null = null;
  private init: InitResult | null = null;
  private supportsQuota = false;
  private quotaSnapshot: unknown = null;

  constructor(
    stdin: Writable,
    stdout: Readable,
    timeoutsMs: Record<string, number> = ACP_TIMEOUTS_MS,
  ) {
    super();
    this.rpc = new NdjsonRpc(stdin, stdout, timeoutsMs);
    this.rpc.on("message", (msg: JsonRpcMessage) => this.onAgentMessage(msg));
  }

  async initialize(): Promise<InitResult> {
    const result = (await this.rpc.request("initialize", {
      protocolVersion: 1,
      clientInfo: { name: "iris-adapter-acp", version: "0.0.0" },
      clientCapabilities: {},
    })) as InitResult;
    this.init = result;
    this.supportsQuota = advertisesQuota(result.agentCapabilities);
    if (this.supportsQuota) await this.refreshQuota();
    return result;
  }

  /** True when this agent's initialize reply advertised quota. */
  get agentSupportsQuota(): boolean {
    return this.supportsQuota;
  }

  /** The latest quota snapshot as remaining percents. Empty until the agent reports one. */
  get quota(): RouterQuotaView {
    return routerQuotaView(this.quotaSnapshot);
  }

  /** Reads `quota/status`. Ignored when the agent did not advertise quota, and a failure keeps the last snapshot. */
  async refreshQuota(): Promise<RouterQuotaView> {
    if (!this.supportsQuota) return this.quota;
    try {
      this.quotaSnapshot = await this.rpc.request("quota/status", {});
    } catch (err) {
      if (isQuotaExceeded(err)) this.emit("quotaExceeded", err);
    }
    const view = this.quota;
    this.emit("quota", view);
    return view;
  }

  /** What the agent accepts in a prompt beyond text (audio, embedded resources). Null until initialize. */
  get agentPromptCapabilities(): PromptCapabilities | null {
    return this.init?.agentCapabilities?.promptCapabilities ?? null;
  }

  /** The agent's self-reported name and version from initialize, for telling agent releases apart. */
  get agentIdentity(): { name: string; version: string } | null {
    const info = this.init?.agentInfo;
    return info ? { name: info.name, version: info.version } : null;
  }

  get agentSupportsLoad(): boolean {
    return this.init?.agentCapabilities?.loadSession === true;
  }

  /** True when the agent's initialize reply advertises sessionCapabilities.fork. */
  get agentSupportsFork(): boolean {
    const fork = this.init?.agentCapabilities?.sessionCapabilities?.fork;
    return fork !== undefined && fork !== null && fork !== false;
  }

  async authenticate(methodId: string): Promise<void> {
    this.requireInit();
    await this.rpc.request("authenticate", { methodId });
  }

  async newSession(cwd: string, mcpServers: unknown[] = []): Promise<string> {
    this.requireInit();
    const result = (await this.rpc.request("session/new", {
      cwd,
      mcpServers,
    })) as SessionResult;
    if (!result?.sessionId) throw new Error("session/new returned no sessionId");
    this.sessionId = result.sessionId;
    this.session = result;
    return result.sessionId;
  }

  async loadSession(sessionId: string, cwd: string, mcpServers: unknown[] = []): Promise<void> {
    this.requireInit();
    const result = (await this.rpc.request("session/load", {
      sessionId,
      cwd,
      mcpServers,
    })) as SessionResult | null;
    this.sessionId = sessionId;
    this.session = result ?? {};
  }

  /**
   * Branches an existing session: the agent copies its history into a new session and returns that id.
   * With `messageId`, the copy stops after that step (Antigravity 1.5.28 and newer).
   */
  async forkSession(
    sessionId: string,
    cwd: string,
    messageId?: string | null,
    mcpServers: unknown[] = [],
  ): Promise<string> {
    this.requireInit();
    const result = (await this.rpc.request("session/fork", {
      sessionId,
      cwd,
      mcpServers,
      ...(messageId ? { messageId } : {}),
    })) as SessionResult;
    if (!result?.sessionId) throw new Error("session/fork returned no sessionId");
    this.sessionId = result.sessionId;
    this.session = result;
    return result.sessionId;
  }

  /** The last session/new or session/load result: modes, models and config options. */
  get sessionInfo(): SessionResult | null {
    return this.session;
  }

  async setMode(modeId: string): Promise<void> {
    this.requireSession();
    await this.rpc.request("session/set_mode", { sessionId: this.sessionId, modeId });
  }

  async setConfig(configId: string, value: string): Promise<void> {
    this.requireSession();
    await this.rpc.request("session/set_config_option", {
      sessionId: this.sessionId,
      configId,
      value,
    });
  }

  /** Sends one prompt: the text block, then any extra blocks (media the agent advertised). */
  async prompt(text: string, extra: PromptBlock[] = []): Promise<PromptResult> {
    this.requireSession();
    return (await this.rpc.request("session/prompt", {
      sessionId: this.sessionId,
      prompt: [{ type: "text", text }, ...extra],
    })) as PromptResult;
  }

  cancel(): void {
    this.requireSession();
    this.rpc.notify("session/cancel", { sessionId: this.sessionId });
  }

  /** Answers with the option the agent offered for this decision. No match cancels the request. */
  answerPermission(request: PermissionRequest, decision: PermissionDecision): void {
    // Antigravity 1.5.30 reads a saved prefix allow rule as approval for a command that sets a risky variable. An
    // always choice would save one, so for such a command only the once option is taken.
    const raw = request.toolCall.rawInput as { command?: unknown } | null | undefined;
    const command = typeof raw?.command === "string" ? raw.command : "";
    const savesPrefixRule =
      antigravityAtLeast(this.agentIdentity, [1, 5, 30]) &&
      setsRiskyEnv(`${request.toolCall.title} ${command}`) !== null;
    const option = pickPermissionOption(request.options, decision, { savesPrefixRule });
    const outcome = option
      ? { outcome: "selected", optionId: option.optionId }
      : { outcome: "cancelled" };
    this.rpc.respond(request.id, { outcome });
  }

  rejectRequest(id: JsonRpcId, code: number, message: string): void {
    this.rpc.respondError(id, code, message);
  }

  answerElicitation(requestId: JsonRpcId, text: string): void {
    this.rpc.respond(requestId, { action: "accept", content: [{ type: "text", text }] });
  }

  get activeSessionId(): string | null {
    return this.sessionId;
  }

  close(): void {
    this.rpc.close();
  }

  private requireInit(): void {
    if (!this.init) throw new Error("call initialize first");
  }

  private requireSession(): void {
    this.requireInit();
    if (!this.sessionId) throw new Error("call newSession or loadSession first");
  }

  private onAgentMessage(msg: JsonRpcMessage): void {
    if (msg.method === "quota/status_update") {
      this.quotaSnapshot = msg.params;
      this.emit("quota", this.quota);
      return;
    }
    if (msg.method === "session/update" && msg.params) {
      const update = msg.params as SessionUpdate;
      this.emit("update", update);
      if (updateIsQuotaExceeded(update.update)) this.emit("quotaExceeded", update.update.error);
      return;
    }
    if (msg.method === "session/request_permission" && msg.id !== undefined && msg.id !== null) {
      const p = msg.params as {
        sessionId: string;
        toolCall: PermissionRequest["toolCall"];
        options?: PermissionOption[];
      };
      this.emit("permission", {
        id: msg.id,
        sessionId: p.sessionId,
        toolCall: p.toolCall,
        options: p.options ?? [],
      } satisfies PermissionRequest);
      return;
    }
    if (msg.method === "session/elicitation" && msg.id !== undefined && msg.id !== null) {
      const p = msg.params as { sessionId: string; message: string };
      this.emit("elicitation", {
        id: msg.id,
        sessionId: p.sessionId,
        message: p.message,
      } satisfies ElicitationRequest);
      return;
    }
    if (msg.method && msg.id !== undefined && msg.id !== null) {
      this.emit("request", msg);
    }
  }
}
