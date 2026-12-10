import { homedir } from "node:os";
import { join } from "node:path";
import type { ApprovalLevel } from "./approval-ladder.js";
import { resolveCliSpec } from "./cli-leg-registry.js";
import { cliLegReadiness } from "./cli-leg-shared.js";
import { runCliPrompt } from "./cli-leg-prompt.js";
import { type CliLegId } from "./cli-leg-specs.js";
import { createCliRunRegistry } from "./cli-run-registry.js";
import { createCliSessionStore } from "./cli-sessions.js";
import { normalizeCliUsage } from "./cli-usage.js";
import { isProviderHeld, noteProviderExhausted } from "./bot-provider-holds.js";
import { quotaNoticeIn } from "./quota-hold.js";
import { fallbackOrder, ladderInventory, type LadderModel, type Quota } from "./model-ladder.js";
import type { AaScores } from "./aa-order.js";

/** The fixed order, used when no ladder inputs are set. */
const BOT_CLI_LEGS: readonly CliLegId[] = ["antigravity", "cursor", "grok"];
/** The ladder rows that run on a command-line leg. Codex and Claude Code are not ladder rows, so they are not here. */
const LADDER_CLI_LEG: Partial<Record<LadderModel["leg"], CliLegId>> = {
  cursor: "cursor",
  antigravity: "antigravity",
  grok: "grok",
};

/** The quota and AA category ladder the chat path routes by. The bot path reads the same inputs. */
export type BotLadderInputs = { quota: Quota; aa?: AaScores | undefined };
let ladderSource: (() => Promise<BotLadderInputs | null>) | null = null;

/** Registers where the bot path reads its quota and AA ladder from. Called once by the host at startup. */
export function setBotLadderSource(source: (() => Promise<BotLadderInputs | null>) | null): void {
  ladderSource = source;
}

/**
 * The CLI legs in the order the AA ladder ranks them for this tier. Legs the ladder leaves unfunded are not dropped:
 * they come after the funded ones, so the walk goes on down the list. Without ladder inputs, the fixed order.
 */
export async function botCliLegOrder(tier?: string): Promise<CliLegId[]> {
  const inputs = tier && ladderSource ? await ladderSource().catch(() => null) : null;
  if (!tier || !inputs) return [...BOT_CLI_LEGS];
  const ranked = [
    ...fallbackOrder(tier, inputs.quota, inputs.aa),
    ...ladderInventory(inputs.quota),
  ];
  const legs: CliLegId[] = [];
  for (const m of ranked) {
    const leg = LADDER_CLI_LEG[m.leg];
    if (leg && !legs.includes(leg)) legs.push(leg);
  }
  return legs;
}
const botCliSessions = createCliSessionStore(
  join(process.env.IRIS_HOME || join(homedir(), ".iris"), "bot-cli-sessions.json"),
);
const botCliRuns = createCliRunRegistry();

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
}): Promise<BotCliFallbackResult | null> {
  for (const leg of await botCliLegOrder(opts.tier)) {
    const hold = `cli:${leg}`;
    // A leg whose quota is spent is skipped until its reset time, not asked again.
    if (isProviderHeld(hold)) continue;
    const spec = await resolveCliSpec(leg, cliLegReadiness).catch(() => null);
    if (!spec) continue;
    const t0 = Date.now();
    try {
      const out = await runCliPrompt({
        spec,
        level: opts.level,
        levelNow: async () => opts.level,
        text: opts.prompt,
        cwd: opts.cwd,
        chatKey: `bot:${opts.botId}`,
        newChat: false,
        sessions: botCliSessions,
        askPhone: opts.askPhone,
        stream: () => {},
        trackRun: () => () => {},
        runs: botCliRuns,
      });
      if (out.stopReason.startsWith("error") || out.stopReason === "timeout" || !out.text.trim()) {
        opts.onAttempt?.({
          model: `${leg}/cli`,
          ok: false,
          detail: out.text || out.stopReason,
          ms: Date.now() - t0,
        });
        continue;
      }
      // A quota notice is not an answer: hold the leg until its reset time and try the next one.
      const notice = quotaNoticeIn(out.text, Date.now());
      if (notice) {
        noteProviderExhausted(hold, Date.now(), notice.retryAt);
        opts.onAttempt?.({
          model: `${leg}/cli`,
          ok: false,
          detail: out.text.trim().slice(0, 300),
          ms: Date.now() - t0,
        });
        continue;
      }
      const u = normalizeCliUsage(out.usage) as {
        inputTokens?: number;
        outputTokens?: number;
        costUsd?: number;
      } | null;
      opts.onAttempt?.({ model: `${leg}/cli`, ok: true, ms: Date.now() - t0 });
      return {
        model: `${leg}/cli`,
        text: out.text,
        usage: {
          inputTokens: Number(u?.inputTokens || 0),
          outputTokens: Number(u?.outputTokens || 0),
          costUsd: Number(u?.costUsd || 0),
        },
      };
    } catch (err) {
      opts.onAttempt?.({
        model: `${leg}/cli`,
        ok: false,
        detail: err instanceof Error ? err.message : String(err),
        ms: Date.now() - t0,
      });
    }
  }
  return null;
}
