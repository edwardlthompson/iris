import type { CliStatusReply, CliToolStatus } from "./cli-setup.js";
import type { LimitKind } from "./cli-usage.js";
import {
  cursorSpec,
  antigravitySpec,
  grokSpec,
  codexSpec,
  museSpec,
  type CliLegId,
  type CliLegSpec,
} from "./cli-leg-specs.js";

/** The catalog tool behind each command-line leg. */
const TOOL_FOR: Record<CliLegId, string> = {
  cursor: "cursor",
  antigravity: "antigravity",
  grok: "grok",
  codex: "codex",
  muse: "muse",
};

const SPEC_FOR: Record<CliLegId, (command: string) => CliLegSpec> = {
  cursor: cursorSpec,
  antigravity: antigravitySpec,
  grok: grokSpec,
  codex: codexSpec,
  muse: museSpec,
};

export const CLI_LEG_LABELS: Record<CliLegId, string> = {
  cursor: "Grok Build",
  antigravity: "Antigravity",
  grok: "Grok Build",
  codex: "OpenAI Codex",
  muse: "Muse Code",
};

export type CliLegDeps = {
  status: () => Promise<CliStatusReply>;
  /** True when the tool is signed in. Checked on this computer, not in the phone. */
  signedIn: (tool: CliToolStatus) => Promise<boolean>;
  /** The limit a leg hit and when it clears, or null when the leg may run. */
  limitedUntil?: (leg: CliLegId) => { kind: LimitKind; until: number } | null;
  now?: () => number;
  /** How long a sign-in answer is kept. Sign-in checks start a process, so they are not repeated on every prompt. */
  signedInTtlMs?: number;
};

function limitReason(label: string, limit: { kind: LimitKind; until: number }): string {
  const when = new Date(limit.until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return limit.kind === "exhausted"
    ? `${label} hit its usage limit. Iris will try again after ${when}.`
    : `${label} is rate limited. Iris will try again after ${when}.`;
}

export type CliLegReadiness = {
  ready: boolean;
  /** True when the CLI tool is installed on this computer but authorization was lost or expired. */
  authLost?: boolean;
  /** Why the leg is not ready, in words the phone can show. */
  reason: string | null;
  tool: CliToolStatus | null;
};

export type CliLegChecker = ((leg: CliLegId) => Promise<CliLegReadiness>) & {
  invalidate?: (leg?: CliLegId) => void;
};

/** Whether a command-line leg can run now: installed, not shadowed, and signed in. */
export function createCliLegReadiness(deps: CliLegDeps): CliLegChecker {
  const now = deps.now ?? Date.now;
  const ttl = deps.signedInTtlMs ?? 60_000;
  const signedCache = new Map<string, { at: number; ok: boolean }>();
  const check: CliLegChecker = async (leg) => {
    const reply = await deps.status();
    const tool = reply.tools.find((t) => t.id === TOOL_FOR[leg]) ?? null;
    const label = CLI_LEG_LABELS[leg];
    if (!tool || !tool.installed || !tool.path) {
      return {
        ready: false,
        authLost: false,
        reason: `${label} is not installed. Open Setup to install it.`,
        tool,
      };
    }
    if (tool.warning) return { ready: false, authLost: false, reason: tool.warning, tool };
    const limit = deps.limitedUntil?.(leg) ?? null;
    if (limit) return { ready: false, authLost: false, reason: limitReason(label, limit), tool };
    const cached = signedCache.get(leg);
    let ok: boolean;
    if (cached && now() - cached.at < ttl) {
      ok = cached.ok;
    } else {
      ok = await deps.signedIn(tool);
      signedCache.set(leg, { at: now(), ok });
    }
    if (!ok)
      return {
        ready: false,
        authLost: true,
        reason: `${label} is not signed in. Open Setup and sign in.`,
        tool,
      };
    return { ready: true, authLost: false, reason: null, tool };
  };
  check.invalidate = (leg) => {
    if (leg) signedCache.delete(leg);
    else signedCache.clear();
  };
  return check;
}

/** The leg's spec, pointed at the command this computer runs, or null when the leg is not ready. */
export async function resolveCliSpec(
  leg: CliLegId,
  readiness: (leg: CliLegId) => Promise<CliLegReadiness>,
): Promise<CliLegSpec | null> {
  const state = await readiness(leg);
  if (!state.ready || !state.tool?.path) return null;
  return SPEC_FOR[leg](state.tool.path);
}
