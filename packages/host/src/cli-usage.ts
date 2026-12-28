import { isBillingRefusal } from "./leg-limit-patterns.js";

/** What one turn consumed, as the CLI reported it. A field the CLI does not report stays out. */
export type CliTurnUsage = {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
  costUsd?: number;
  /** Tokens in the context window after the turn, from an ACP usage_update. */
  contextUsed?: number;
  /** The size of the context window, from an ACP usage_update. */
  contextSize?: number;
};

/** "exhausted" is a spent plan. "rate" is a short pause that clears on its own. */
export type LimitKind = "exhausted" | "rate";

export type TurnLimit = { kind: LimitKind; message: string };

/** How long a leg stays out after a limit. A spent plan waits for a reset; a rate limit clears in minutes. */
export const LIMIT_COOLDOWN_MS: Record<LimitKind, number> = {
  exhausted: 60 * 60_000,
  rate: 2 * 60_000,
};

/** Grok reports cost in USD ticks: 10^10 ticks make one dollar. */
const TICKS_PER_USD = 1e10;

/** Longest normal reply that can be read as a limit notice. A long answer may only mention limits. */
const SHORT_REPLY = 200;

const EXHAUSTED_PATTERNS = [
  /usage limit (reached|exceeded)/i,
  /hit your ([a-z0-9-]+ ){0,3}limit/i,
  /reached your ([a-z0-9-]+ ){0,3}limit/i,
  /(?:5-hour|5h|weekly|daily|monthly) (?:limit|quota)/i,
  /spending cap/i,
  /out of (?:usage )?credits/i,
  /status 402|payment required/i,
  /free_user_usage_limit|pro_user_usage_limit/i,
  /quota (?:reached|exceeded|exhausted)/i,
  /servicequotaexceededexception/i,
];

const RATE_PATTERNS = [
  /rate[ _-]limit/i,
  /too many requests/i,
  /status 429|\b429\b|\b529\b/i,
  /resource[ _]exhausted/i,
  /throttlingexception|overloaded_error/i,
  /-32003\b/,
];

const count = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined;

/** Reads a prompt response's usage object: Antigravity and Grok report tokens, and Grok reports cost. */
export function normalizeCliUsage(raw: unknown): CliTurnUsage | null {
  if (!raw || typeof raw !== "object") return null;
  const u = raw as Record<string, unknown>;
  const inputTokens = count(u.inputTokens);
  const outputTokens = count(u.outputTokens);
  const totalTokens = count(u.totalTokens);
  const ticks = count(u.costUsdTicks);
  const costUsd = count(u.costUsd) ?? (ticks === undefined ? undefined : ticks / TICKS_PER_USD);
  // ACP's usage_update reports the context window: `used` tokens of a `size` window. Other usage objects have no such fields.
  const isContext = u.sessionUpdate === "usage_update";
  const contextUsed = isContext ? count(u.used) : undefined;
  const contextSize = isContext ? count(u.size) : undefined;
  const out: CliTurnUsage = {
    ...(contextUsed === undefined || !contextSize ? {} : { contextUsed }),
    ...(contextSize ? { contextSize } : {}),
    ...(inputTokens === undefined ? {} : { inputTokens }),
    ...(outputTokens === undefined ? {} : { outputTokens }),
    ...(totalTokens === undefined ? {} : { totalTokens }),
    ...(costUsd === undefined ? {} : { costUsd }),
  };
  return Object.keys(out).length ? out : null;
}

/** The kind of limit a message names, or null. The wording is taken from the CLIs' own messages. */
export function limitKindOf(text: string): LimitKind | null {
  if (isBillingRefusal(text) || EXHAUSTED_PATTERNS.some((p) => p.test(text))) return "exhausted";
  if (RATE_PATTERNS.some((p) => p.test(text))) return "rate";
  return null;
}

/** Whether a finished turn hit a limit. Failed turns count any limit; normal replies count only a short notice. */
export function limitFromTurn(turn: { stopReason: string; text: string }): TurnLimit | null {
  if (turn.stopReason.startsWith("error")) {
    const text = `${turn.stopReason}\n${turn.text}`;
    const kind = limitKindOf(text);
    return kind ? { kind, message: text.trim().slice(0, 300) } : null;
  }
  if (turn.text.length <= SHORT_REPLY && limitKindOf(turn.text) === "exhausted") {
    return { kind: "exhausted", message: turn.text.trim().slice(0, 300) };
  }
  return null;
}
