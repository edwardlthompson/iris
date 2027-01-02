import {
  startAcpTurn,
  minimalEnv,
  type AcpMedia,
  type AcpTurnHandle,
  type AcpTurnOptions,
  type PermissionRequest,
  type SessionUpdate,
} from "@iris/adapter-acp";
import { needsPhoneApproval, type ApprovalLevel } from "./approval-ladder.js";
import { needsFreshApproval } from "./cli-leg-escalation.js";
import { legConfigOptions, legKeyEnv, legSignedIn, type CliLegSpec } from "./cli-leg-specs.js";
import { getGithubAuthEnv } from "./github-auth.js";
import { runMuseExecTurn } from "./muse-exec-runner.js";
import { loadMcpServerConfigs } from "./pool-mcp.js";

/** A turn that goes quiet this long is stopped. Pauses while a permission waits for the phone. */
export const CLI_IDLE_TIMEOUT_MS = 12 * 60_000;

export type CliConfigFor = NonNullable<AcpTurnOptions["configFor"]>;

export type CliLegRunInput = {
  spec: CliLegSpec;
  level: ApprovalLevel;
  /** Re-reads the ladder each permission so a Turbo switch mid-turn (or prefs sync) takes effect. */
  levelNow?: () => ApprovalLevel | Promise<ApprovalLevel>;
  prompt: string;
  cwd: string;
  resumeSessionId?: string | null;
  forkFromSessionId?: string | null;
  /** With a fork, stop the copied chat after this message (Antigravity 1.5.28 and newer). */
  forkAtMessageId?: string | null;
  configOptions?: Array<{ configId: string; value: string }>;
  configFor?: CliConfigFor;
  /** Audio, video and PDF files for a leg that takes them inline. Other legs never receive any. */
  media?: AcpMedia[];
  idleTimeoutMs?: number;
  /** Asks the phone about one permission. True means allow. A timeout or a throw means deny. */
  askPhone: (summary: string, request: PermissionRequest) => Promise<boolean>;
  /** A CI fix turn: a push, or a call to an outside tool, asks the phone at every level (FU-01). */
  pushGate?: boolean | undefined;
  onUpdate?: (update: SessionUpdate) => void;
};

/** One line for the phone's approval prompt: the tool kind and what it will do. */
export function summarizeRequest(request: PermissionRequest): string {
  const kind = request.toolCall.kind ?? "tool";
  return `${kind}: ${request.toolCall.title}`.slice(0, 300);
}

/**
 * Runs one turn on a command-line leg. The leg's own permission requests pass through the approval
 * ladder: a request the level does not ask about is allowed, and every other one waits for the phone.
 */
export function runCliLegTurn(input: CliLegRunInput): AcpTurnHandle {
  const { spec, level } = input;
  if (spec.id === "muse") return runMuseExecTurn(input);
  return startAcpTurn({
    launch: {
      command: spec.command,
      args: spec.args,
      cwd: input.cwd,
      env: {
        ...minimalEnv(),
        ...(spec.githubAuthEnv === false ? {} : getGithubAuthEnv()),
        ...legKeyEnv(spec, process.env, legSignedIn(spec)),
      },
    },
    prompt: input.prompt,
    cwd: input.cwd,
    resumeSessionId: input.resumeSessionId ?? null,
    forkFromSessionId: input.forkFromSessionId ?? null,
    forkAtMessageId: input.forkAtMessageId ?? null,
    mode: spec.modeFor(level),
    configOptions: legConfigOptions(spec, level, input.configOptions ?? []),
    ...(input.configFor ? { configFor: input.configFor } : {}),
    authMethodId: spec.authMethodId,
    media: input.media ?? [],
    mcpServers: loadMcpServerConfigs(input.cwd).map((s) =>
      s.url
        ? { type: "http", name: s.name, url: s.url, headers: s.headers ?? {} }
        : { type: "stdio", name: s.name, command: s.command, args: s.args ?? [], env: s.env ?? {} },
    ),
    idleTimeoutMs: input.idleTimeoutMs ?? CLI_IDLE_TIMEOUT_MS,
    decide: async (request: PermissionRequest) => {
      const fresh = needsFreshApproval(request, input.cwd, { pushGate: input.pushGate === true });
      const current = input.levelNow ? await input.levelNow() : level;
      if (!fresh && !needsPhoneApproval(current, request.toolCall.kind)) return "allow";
      const summary = fresh
        ? `${fresh}: ${summarizeRequest(request)}`.slice(0, 300)
        : summarizeRequest(request);
      return (await input.askPhone(summary, request)) ? "allow" : "reject";
    },
    ...(input.onUpdate ? { onUpdate: input.onUpdate } : {}),
  });
}
