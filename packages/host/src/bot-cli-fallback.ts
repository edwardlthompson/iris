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

const BOT_CLI_LEGS: readonly CliLegId[] = ["antigravity", "cursor", "grok"];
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
 * Tries ready CLI legs (Antigravity, Cursor, Grok) when cloud pool providers are exhausted,
 * before falling back to slower local Ollama/LM Studio models.
 */
export async function tryBotCliFallback(opts: {
  botId: string;
  prompt: string;
  cwd: string;
  level: ApprovalLevel;
  askPhone: (summary: string) => Promise<boolean>;
  onAttempt?: (attempt: { model: string; ok: boolean; detail?: string; ms: number }) => void;
}): Promise<BotCliFallbackResult | null> {
  for (const leg of BOT_CLI_LEGS) {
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
