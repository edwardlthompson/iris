import { CLAUDE_CAPABILITIES } from "./capabilities.js";
import { QuotaStore } from "./quota.js";
import type { ClaudeRuntime, CanUseTool, QueryOptions } from "./runtime.js";
import type { Capabilities } from "@iris/protocol";
import type { TokenUsage } from "./usage.js";

export type ApprovalChannel = {
  request(toolName: string, input: Record<string, unknown>, toolUseID: string): Promise<boolean>;
};

export type SessionResult = {
  texts: string[];
  stopReason: string;
  quota: ReturnType<QuotaStore["get"]>;
  baseUrlUsed: string | null;
  /** Claude session id, for `--resume` on a steer. */
  sessionId?: string | undefined;
  /** Tool calls the run requested, approved or not. Zero means nothing ran. */
  toolUses: number;
  /** Tokens the run read and wrote, when Claude Code reported them. */
  usage?: TokenUsage | undefined;
};

export type ClaudeSessionOptions = {
  runtime: ClaudeRuntime;
  approvals?: ApprovalChannel;
  quota?: QuotaStore;
  /** Pool mode base URL → ANTHROPIC_BASE_URL for the runtime. */
  baseUrl?: string;
  resume?: string;
  screen?: boolean;
  signal?: AbortSignal;
  model?: string;
  cwd?: string;
  permissionMode?: string;
  addDirs?: string[];
  mcpConfig?: string;
  allowedTools?: string[];
};

/** Headless Claude session: query + canUseTool → approvals + quota statusline. */
export class ClaudeSession {
  readonly capabilities: Capabilities = CLAUDE_CAPABILITIES;
  private readonly runtime: ClaudeRuntime;
  private readonly approvals: ApprovalChannel | undefined;
  private readonly quota: QuotaStore;
  private readonly baseUrl: string | undefined;
  private readonly resume: string | undefined;
  private readonly screen: boolean;
  private readonly signal: AbortSignal | undefined;
  private readonly model: string | undefined;
  private readonly cwd: string | undefined;
  private readonly permissionMode: string | undefined;
  private readonly addDirs: string[] | undefined;
  private readonly mcpConfig: string | undefined;
  private readonly allowedTools: string[] | undefined;

  constructor(opts: ClaudeSessionOptions) {
    this.runtime = opts.runtime;
    this.approvals = opts.approvals;
    this.quota = opts.quota ?? new QuotaStore();
    this.baseUrl = opts.baseUrl;
    this.resume = opts.resume;
    this.screen = opts.screen ?? false;
    this.signal = opts.signal;
    this.model = opts.model;
    this.cwd = opts.cwd;
    this.permissionMode = opts.permissionMode;
    this.addDirs = opts.addDirs;
    this.mcpConfig = opts.mcpConfig;
    this.allowedTools = opts.allowedTools;
  }

  async run(prompt: string): Promise<SessionResult> {
    const texts: string[] = [];
    let stopReason = "end_turn";
    const env: NodeJS.ProcessEnv = { ...process.env };
    if (this.baseUrl) env.ANTHROPIC_BASE_URL = this.baseUrl;
    const baseUrlUsed = this.baseUrl ?? env.ANTHROPIC_BASE_URL ?? null;

    const canUseTool: CanUseTool | undefined = this.approvals
      ? async (toolName, input, { toolUseID }) => {
          const ok = await this.approvals!.request(toolName, input, toolUseID);
          return ok ? { behavior: "allow" } : { behavior: "deny", message: "user rejected" };
        }
      : undefined;

    const options: QueryOptions = {
      canUseTool,
      resume: this.resume,
      baseUrl: this.baseUrl,
      screen: this.screen,
      signal: this.signal,
      env,
      model: this.model,
      cwd: this.cwd,
      permissionMode: this.permissionMode,
      addDirs: this.addDirs,
      mcpConfig: this.mcpConfig,
      allowedTools: this.allowedTools,
    };

    let finalText: string | undefined;
    let sessionId: string | undefined;
    let toolUses = 0;
    let usage: TokenUsage | undefined;
    for await (const msg of this.runtime.query(prompt, options)) {
      if (msg.type === "session") sessionId = msg.sessionId;
      else if (msg.type === "assistant") texts.push(msg.text);
      else if (msg.type === "tool_use") toolUses += 1;
      else if (msg.type === "rate_limits") this.quota.record(msg.limits);
      else if (msg.type === "result") {
        stopReason = msg.stopReason;
        if (msg.text) finalText = msg.text;
        if (msg.usage) usage = msg.usage;
      }
    }
    // The closing result carries the whole final reply; intermediate narration is not the answer.
    const out = finalText ? [finalText] : texts;

    return {
      texts: out,
      stopReason,
      quota: this.quota.get(),
      baseUrlUsed,
      sessionId,
      toolUses,
      ...(usage ? { usage } : {}),
    };
  }
}
