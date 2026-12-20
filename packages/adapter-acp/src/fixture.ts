import { randomUUID } from "node:crypto";
import type { Readable, Writable } from "node:stream";
import { NdjsonRpc, type JsonRpcId, type JsonRpcMessage } from "./rpc.js";

export type FixtureOptions = {
  streamDelayMs?: number;
  requireApproval?: boolean;
  elicit?: boolean;
  /** Advertise sessionCapabilities.fork. Default true. */
  fork?: boolean;
  /** When set, initialize advertises quota and quota/status returns this snapshot. */
  quota?: { pools: Array<Record<string, unknown>> };
  /** session/prompt fails with ACP quota exceeded (-32003). */
  promptQuotaExceeded?: boolean;
};

/** In-process ACP fixture: streams, elicits, permission options, cancel, load, mode and config. */
export class FixtureAgent {
  private readonly rpc: NdjsonRpc;
  private readonly sessions = new Map<string, { cancelled: boolean }>();
  private ready = false;
  private readonly streamDelayMs: number;
  private readonly requireApproval: boolean;
  private readonly elicit: boolean;
  private readonly fork: boolean;
  private readonly quota: FixtureOptions["quota"];
  private readonly promptQuotaExceeded: boolean;
  /** The outcome the client answered the last permission request with. */
  lastPermissionOutcome: unknown = null;
  lastMode: string | null = null;
  lastForkedFrom: string | null = null;
  lastLoadCwd: string | null = null;
  lastForkMessageId: string | null = null;
  lastConfig: { configId: string; value: string } | null = null;
  quotaStatusCalls = 0;

  constructor(stdin: Readable, stdout: Writable, opts: FixtureOptions = {}) {
    this.streamDelayMs = opts.streamDelayMs ?? 5;
    this.requireApproval = opts.requireApproval ?? true;
    this.elicit = opts.elicit ?? false;
    this.fork = opts.fork ?? true;
    this.quota = opts.quota;
    this.promptQuotaExceeded = opts.promptQuotaExceeded ?? false;
    this.rpc = new NdjsonRpc(stdout, stdin);
    this.rpc.on("message", (msg: JsonRpcMessage) => void this.onMessage(msg));
  }

  close(): void {
    this.rpc.close();
  }

  /** Sends a quota/status_update, replacing the snapshot the client holds. */
  pushQuota(snapshot: { pools: Array<Record<string, unknown>> }): void {
    this.rpc.notify("quota/status_update", snapshot);
  }

  private async onMessage(msg: JsonRpcMessage): Promise<void> {
    if (msg.method === "session/cancel") {
      const sid = (msg.params as { sessionId?: string } | undefined)?.sessionId;
      const s = sid ? this.sessions.get(sid) : undefined;
      if (s) s.cancelled = true;
      return;
    }
    if (msg.id === undefined || msg.id === null || !msg.method) return;
    try {
      await this.dispatch(msg.id, msg.method, msg);
    } catch (err) {
      this.rpc.respondError(msg.id, -32603, err instanceof Error ? err.message : String(err));
    }
  }

  private async dispatch(id: JsonRpcId, method: string, msg: JsonRpcMessage): Promise<void> {
    if (method === "initialize") {
      this.ready = true;
      this.rpc.respond(id, {
        protocolVersion: 1,
        agentCapabilities: {
          loadSession: true,
          baseUrlOverride: true,
          ...(this.fork ? { sessionCapabilities: { fork: {} } } : {}),
          ...(this.quota ? { quota: {} } : {}),
        },
        agentInfo: { name: "iris-fixture-agent", version: "0.0.0" },
        authMethods: [],
      });
      return;
    }
    if (!this.ready) {
      this.rpc.respondError(id, -32600, "not initialized");
      return;
    }
    const params = (msg.params ?? {}) as {
      sessionId?: string;
      modeId?: string;
      configId?: string;
      value?: string;
      messageId?: string;
    };
    if (method === "authenticate") {
      this.rpc.respond(id, {});
      return;
    }
    if (method === "session/new") {
      const sessionId = `sess_${randomUUID().slice(0, 8)}`;
      this.sessions.set(sessionId, { cancelled: false });
      this.rpc.respond(id, { sessionId });
      return;
    }
    if (method === "session/load") {
      if (!params.sessionId || !this.sessions.has(params.sessionId)) {
        this.rpc.respondError(id, -32002, "unknown session");
        return;
      }
      this.lastLoadCwd = (msg.params as { cwd?: string } | undefined)?.cwd ?? null;
      this.rpc.respond(id, {});
      return;
    }
    if (method === "session/fork") {
      if (!this.fork) {
        this.rpc.respondError(id, -32601, "method not found: session/fork");
        return;
      }
      if (!params.sessionId || !this.sessions.has(params.sessionId)) {
        this.rpc.respondError(id, -32002, "unknown session");
        return;
      }
      this.lastForkedFrom = params.sessionId;
      this.lastForkMessageId = typeof params.messageId === "string" ? params.messageId : null;
      const sessionId = `sess_${randomUUID().slice(0, 8)}`;
      this.sessions.set(sessionId, { cancelled: false });
      this.rpc.respond(id, { sessionId });
      return;
    }
    if (method === "session/set_mode") {
      this.lastMode = params.modeId ?? null;
      this.rpc.respond(id, {});
      return;
    }
    if (method === "session/set_config_option") {
      this.lastConfig = { configId: params.configId ?? "", value: params.value ?? "" };
      this.rpc.respond(id, {});
      return;
    }
    if (method === "quota/status") {
      this.quotaStatusCalls += 1;
      this.rpc.respond(id, this.quota ?? { pools: [] });
      return;
    }
    if (method === "session/prompt") {
      await this.handlePrompt(id, msg);
      return;
    }
    this.rpc.respondError(id, -32601, `method not found: ${method}`);
  }

  private async handlePrompt(id: JsonRpcId, msg: JsonRpcMessage): Promise<void> {
    const params = msg.params as {
      sessionId: string;
      prompt: Array<{ type: string; text?: string }>;
    };
    const session = this.sessions.get(params.sessionId);
    if (!session) {
      this.rpc.respondError(id, -32000, "unknown session");
      return;
    }
    if (this.promptQuotaExceeded) {
      this.rpc.respondError(id, -32003, "5-hour limit reached", {
        poolId: "plan",
        meterId: "five_hour",
      });
      return;
    }
    const text = params.prompt.find((p) => p.type === "text")?.text ?? "";
    await this.emitUpdate(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: `echo:${text}` },
    });
    if (await this.stopIfCancelled(id, session)) return;
    if (this.elicit) {
      await this.rpc.request("session/elicitation", {
        sessionId: params.sessionId,
        message: "Confirm proceed?",
      });
    }
    if (await this.stopIfCancelled(id, session)) return;
    if (this.requireApproval) {
      const toolCallId = `tool_${randomUUID().slice(0, 6)}`;
      await this.emitUpdate(params.sessionId, {
        sessionUpdate: "tool_call",
        toolCallId,
        title: "run_tests",
        status: "pending",
      });
      this.lastPermissionOutcome = await this.rpc.request("session/request_permission", {
        sessionId: params.sessionId,
        toolCall: { toolCallId, title: "run_tests", kind: "execute" },
        options: [
          { optionId: "allow-once", name: "Allow once", kind: "allow_once" },
          { optionId: "allow-always", name: "Always allow", kind: "allow_always" },
          { optionId: "reject-once", name: "Reject", kind: "reject_once" },
        ],
      });
    }
    if (await this.stopIfCancelled(id, session)) return;
    await this.emitUpdate(params.sessionId, {
      sessionUpdate: "agent_message_chunk",
      content: { type: "text", text: " done" },
    });
    this.rpc.respond(id, { stopReason: "end_turn" });
  }

  private async stopIfCancelled(id: JsonRpcId, session: { cancelled: boolean }): Promise<boolean> {
    if (!session.cancelled) return false;
    this.rpc.respond(id, { stopReason: "cancelled" });
    return true;
  }

  private async emitUpdate(sessionId: string, update: Record<string, unknown>): Promise<void> {
    await new Promise((r) => setTimeout(r, this.streamDelayMs));
    this.rpc.notify("session/update", { sessionId, update });
  }
}
