import { homedir } from "node:os";
import { join } from "node:path";
import type { ApprovalLevel } from "./approval-ladder.js";
import { resolveCliSpec } from "./cli-leg-registry.js";
import { cliLegReadiness } from "./cli-leg-shared.js";
import { runCliPrompt, type CliStreamEvent } from "./cli-leg-prompt.js";
import { ClaudeSession, createCliClaudeRuntime } from "@iris/adapter-claude";
import { type CliLegId } from "./cli-leg-specs.js";
import type { AaCategoryLadders } from "./benchmark-ladder.js";
import { createCliRunRegistry } from "./cli-run-registry.js";
import { createCliSessionStore } from "./cli-sessions.js";
import { LIMIT_COOLDOWN_MS, limitKindOf, normalizeCliUsage } from "./cli-usage.js";
import { isProviderHeld, noteProviderExhausted } from "./bot-provider-holds.js";
import { isBillingRefusal } from "./leg-limit-patterns.js";
import { quotaNoticeIn } from "./quota-hold.js";
import { fallbackOrder, ladderInventory, type LadderModel, type Quota } from "./model-ladder.js";
import type { AaScores } from "./aa-order.js";
import { isLegDisconnected } from "./leg-disconnect.js";
import { orderSources } from "./route-source.js";

/** The fixed order, used when no ladder inputs are set. */
/** A bot's fallback leg: a command-line leg, or Claude Code (run through its own session, not ACP). */
export type BotLeg = CliLegId | "claude";
const BOT_CLI_LEGS: readonly BotLeg[] = ["claude", "antigravity", "cursor", "grok"];
/**
 * The ladder rows that run on a fallback leg. Codex rows are ladder rows too, and the chat route runs them, but the bot
 * route has no Codex leg yet: a Codex rung is skipped there, so it is not here.
 */
const LADDER_CLI_LEG: Partial<Record<LadderModel["leg"], BotLeg>> = {
  claude: "claude",
  cursor: "cursor",
  antigravity: "antigravity",
  grok: "grok",
};

/** The quota and AA category ladder the chat path routes by. The bot path reads the same inputs. */
export type BotLadderInputs = {
  quota: Quota;
  aa?: AaScores | undefined;
  /** The per-category AA ladders the coding route picks a rung from. */
  aaLadders?: Partial<AaCategoryLadders> | undefined;
  /** Owner-configured manual source order when `legOrderAuto` is false. */
  sourceOrder?: readonly string[] | undefined;
};
/** The full model id each Claude alias runs, as the live feed names it. */
export const CLAUDE_MODEL_ID = {
  opus: "claude-opus-5-5",
  sonnet: "claude-sonnet-5-5",
  haiku: "claude-haiku-5-5",
} as const;
export type ClaudeAlias = keyof typeof CLAUDE_MODEL_ID;
let ladderSource: (() => Promise<BotLadderInputs | null>) | null = null;

/** Registers where the bot path reads its quota and AA ladder from. Called once by the host at startup. */
export function setBotLadderSource(source: (() => Promise<BotLadderInputs | null>) | null): void {
  ladderSource = source;
}

/** The command-line leg a ladder row runs on, or null when the row is a pool model. */
export function botLegOfRung(leg: LadderModel["leg"]): BotLeg | null {
  return LADDER_CLI_LEG[leg] ?? null;
}

/** The quota and AA ladders the bot route reads, or null before the host has registered them. */
export async function botLadderInputs(): Promise<BotLadderInputs | null> {
  if (!ladderSource) return null;
  return ladderSource().catch(() => null);
}

/**
 * The CLI legs in the order the AA ladder ranks them for this tier. Legs the ladder leaves unfunded are not dropped:
 * they come after the funded ones, so the walk goes on down the list. Without ladder inputs, the fixed order.
 */
export async function botCliLegOrder(tier?: string): Promise<BotLeg[]> {
  const inputs = tier && ladderSource ? await ladderSource().catch(() => null) : null;
  // A leg the owner disconnected in Legs is never a fallback, whatever the ladder says.
  if (!tier || !inputs) return BOT_CLI_LEGS.filter((leg) => !isLegDisconnected(leg));
  const ranked = [
    ...fallbackOrder(tier, inputs.quota, inputs.aa),
    ...ladderInventory(inputs.quota),
  ];
  const ordered = inputs.sourceOrder?.length ? orderSources(inputs.sourceOrder, ranked) : ranked;
  const legs: BotLeg[] = [];
  for (const m of ordered) {
    const leg = LADDER_CLI_LEG[m.leg];
    if (leg && !legs.includes(leg) && !isLegDisconnected(leg)) legs.push(leg);
  }
  return legs;
}
const botCliSessions = createCliSessionStore(
  join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-cli-sessions.json"),
);
/** A billing wall, e.g. Cursor's "Add a payment method" or Claude's "plan has ended / payment is past due". */
/** How long a leg stays out after a billing wall, since nothing on the reply says when it clears. */
const BILLING_HOLD_MS = 6 * 60 * 60 * 1000;

export function billingBlockIn(text: string): boolean {
  const last = (
    text
      .trim()
      .split(/\n\s*\n/)
      .pop() ?? ""
  ).trim();
  return last.length > 0 && last.length <= 350 && isBillingRefusal(last);
}

/** Holds `cli:<leg>` when an error or refusal proves the leg is billed-out, quota-spent, or rate-limited. */
function holdIfLimitOrBilling(hold: string, text: string, now = Date.now()): string | null {
  if (isBillingRefusal(text)) {
    noteProviderExhausted(hold, now, now + BILLING_HOLD_MS);
    return "billing wall";
  }
  const notice = quotaNoticeIn(text, now);
  if (notice) {
    noteProviderExhausted(hold, now, notice.retryAt);
    return "quota notice";
  }
  const kind = limitKindOf(text);
  if (kind) {
    noteProviderExhausted(hold, now, now + LIMIT_COOLDOWN_MS[kind]);
    return kind === "exhausted" ? "quota limit" : "rate limit";
  }
  return null;
}

const botCliRuns = createCliRunRegistry();

/** One Claude Code pass for a bot. The tier picks the model; the approval level picks the permission mode. */
function claudeAliasFor(tier?: string): ClaudeAlias {
  return tier === "expensive" ? "opus" : tier === "savings" ? "haiku" : "sonnet";
}

async function runClaudeLeg(opts: {
  prompt: string;
  cwd: string;
  level: ApprovalLevel;
  alias: ClaudeAlias;
  chatBot?: boolean | undefined;
  signal?: AbortSignal | undefined;
}): Promise<{
  text: string;
  stopReason: string;
  usage?: { inputTokens: number; outputTokens: number } | undefined;
}> {
  const model = opts.alias;
  // Chat/scheduled bots have no Plan/Agent switcher: use "dontAsk" (fail-closed, non-plan) instead of "plan"
  // so Claude Code does not inject Plan mode instructions telling the user to switch the Coding tab pill.
  const permissionMode =
    opts.level === "turbo"
      ? "bypassPermissions"
      : opts.level === "ask" || opts.level === "ultra"
        ? opts.chatBot
          ? "dontAsk"
          : "plan"
        : "acceptEdits";
  const session = new ClaudeSession({
    runtime: createCliClaudeRuntime(),
    model,
    cwd: opts.cwd,
    permissionMode,
    ...(opts.signal ? { signal: opts.signal } : {}),
  });
  const run = await session.run(opts.prompt);
  return { text: run.texts.join("\n"), stopReason: run.stopReason, usage: run.usage };
}

/** Default per-leg CLI timeout for repo/PM bot turns (chat turns pass their own remaining cap). */
export const BOT_CLI_DEFAULT_TIMEOUT_MS = 300_000;

/** The text a CLI leg returns when its own agent loop fails, e.g. "⚠ agent executor error: …". */
const EXECUTOR_ERROR = /^\s*⚠\s*agent executor error/i;

export type BotCliFallbackResult = {
  model: string;
  text: string;
  usage: { inputTokens: number; outputTokens: number; costUsd: number };
};

/**
 * Tries ready CLI legs (Antigravity, Cursor, Grok) when cloud pool providers are exhausted, in the AA ladder's order,
 * before falling back to slower local Ollama/LM Studio models.
 */
export async function tryBotCliFallback(opts: {
  botId: string;
  prompt: string;
  cwd: string;
  level: ApprovalLevel;
  /** The bot's reply tier. The legs are ordered by the AA ladder for this tier. */
  tier?: string;
  askPhone: (summary: string) => Promise<boolean>;
  onAttempt?: (attempt: { model: string; ok: boolean; detail?: string; ms: number }) => void;
  /** Only this leg is tried: the route has already picked it as the next rung. */
  onlyLeg?: BotLeg | undefined;
  /** The Claude alias the route picked for a Claude leg. Otherwise the tier picks it. */
  claudeAlias?: ClaudeAlias | undefined;
  /** Optional abort signal from the caller (e.g. phone Stop button). */
  signal?: AbortSignal | undefined;
  /** Per-leg timeout in ms (defaults to BOT_CLI_DEFAULT_TIMEOUT_MS, never 30s). */
  timeoutMs?: number | undefined;
  /** Optional live stream callback forwarding CLI progress events to the phone (INSP-39). */
  onStream?: ((event: CliStreamEvent) => void) | undefined;
  /** A CI fix turn: a push asks the phone at every level (FU-01). */
  pushGate?: boolean | undefined;
  /** True for chat/scheduled bots (no Coding-tab Plan/Agent switcher). Uses "dontAsk" on Claude instead of "plan". */
  chatBot?: boolean | undefined;
}): Promise<BotCliFallbackResult | null> {
  const picked = opts.onlyLeg ? [opts.onlyLeg] : await botCliLegOrder(opts.tier);
  // The Claude leg has no phone callback and runs with bypassPermissions at Turbo, so a CI fix turn never uses it (FU-01).
  const legs = opts.pushGate ? picked.filter((leg) => leg !== "claude") : picked;
  const timeoutMs = Math.max(1, opts.timeoutMs ?? BOT_CLI_DEFAULT_TIMEOUT_MS);
  for (const leg of legs) {
    if (opts.signal?.aborted) return null;
    const hold = `cli:${leg}`;
    // A leg whose quota is spent is skipped until its reset time, not asked again.
    if (isProviderHeld(hold)) continue;
    const spec =
      leg === "claude" ? null : await resolveCliSpec(leg, cliLegReadiness).catch(() => null);
    if (leg !== "claude" && !spec) continue;
    const t0 = Date.now();
    const alias = opts.claudeAlias ?? claudeAliasFor(opts.tier);
    const modelLabel = leg === "claude" ? CLAUDE_MODEL_ID[alias] : `${leg}/cli`;
    const legAbort = new AbortController();
    let cancelAcp: (() => void) | undefined;
    const cancelLeg = () => {
      legAbort.abort();
      cancelAcp?.();
    };
    const onOuterAbort = () => cancelLeg();
    opts.signal?.addEventListener("abort", onOuterAbort, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          cancelLeg();
          reject(new Error(`${leg} CLI timed out after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
        timer.unref?.();
      });
      const out = await Promise.race([
        leg === "claude"
          ? runClaudeLeg({
              prompt: opts.prompt,
              cwd: opts.cwd,
              level: opts.level,
              alias,
              chatBot: opts.chatBot,
              signal: legAbort.signal,
            })
          : runCliPrompt({
              spec: spec!,
              level: opts.level,
              levelNow: async () => opts.level,
              text: opts.prompt,
              cwd: opts.cwd,
              chatKey: `bot:${opts.botId}`,
              newChat: false,
              sessions: botCliSessions,
              askPhone: opts.askPhone,
              ...(opts.pushGate ? { pushGate: true } : {}),
              stream: (ev) => {
                opts.onStream?.(ev);
              },
              trackRun: (cancel) => {
                cancelAcp = cancel;
                return () => {
                  cancelAcp = undefined;
                };
              },
              runs: botCliRuns,
            }),
        timeoutPromise,
      ]);
      // An executor error is the CLI's own failure, returned as the reply text. It is not an answer: the leg's saved
      // session is dropped so the next reply starts clean, and the next leg is tried.
      if (billingBlockIn(out.text)) {
        noteProviderExhausted(hold, Date.now(), Date.now() + BILLING_HOLD_MS);
        opts.onAttempt?.({
          model: modelLabel,
          ok: false,
          detail: "billing wall",
          ms: Date.now() - t0,
        });
        continue;
      }
      if (EXECUTOR_ERROR.test(out.text)) {
        botCliSessions.forget(leg, `bot:${opts.botId}`);
        opts.onAttempt?.({
          model: modelLabel,
          ok: false,
          detail: out.text.slice(0, 200),
          ms: Date.now() - t0,
        });
        continue;
      }
      if (out.stopReason.startsWith("error") || out.stopReason === "timeout" || !out.text.trim()) {
        const held = holdIfLimitOrBilling(hold, `${out.stopReason}\n${out.text}`);
        opts.onAttempt?.({
          model: modelLabel,
          ok: false,
          detail: held
            ? `${held}: ${(out.text || out.stopReason).slice(0, 200)}`
            : out.text || out.stopReason,
          ms: Date.now() - t0,
        });
        continue;
      }
      // A quota notice or standalone limit reply is not an answer: hold the leg and try the next one.
      const notice = quotaNoticeIn(out.text, Date.now());
      if (notice) {
        noteProviderExhausted(hold, Date.now(), notice.retryAt);
        opts.onAttempt?.({
          model: modelLabel,
          ok: false,
          detail: out.text.trim().slice(0, 300),
          ms: Date.now() - t0,
        });
        continue;
      }
      const shortLimit =
        out.text.trim().length <= 350 ? holdIfLimitOrBilling(hold, out.text) : null;
      if (shortLimit) {
        opts.onAttempt?.({
          model: modelLabel,
          ok: false,
          detail: `${shortLimit}: ${out.text.trim().slice(0, 200)}`,
          ms: Date.now() - t0,
        });
        continue;
      }
      const u = normalizeCliUsage(out.usage) as {
        inputTokens?: number;
        outputTokens?: number;
        costUsd?: number;
      } | null;
      opts.onAttempt?.({ model: modelLabel, ok: true, ms: Date.now() - t0 });
      return {
        model: modelLabel,
        text: out.text,
        usage: {
          inputTokens: Number(u?.inputTokens || 0),
          outputTokens: Number(u?.outputTokens || 0),
          costUsd: Number(u?.costUsd || 0),
        },
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      holdIfLimitOrBilling(hold, msg);
      opts.onAttempt?.({
        model: modelLabel,
        ok: false,
        detail: msg,
        ms: Date.now() - t0,
      });
    } finally {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onOuterAbort);
    }
  }
  return null;
}
