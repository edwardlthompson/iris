import type { BotToolContext, PeerAnswer } from "./bot-peer-tools.js";
import type { BotAttachment } from "./bot-threads.js";
import type { IrisBot } from "./bots-schedules.js";
import {
  isModelSkipped,
  orderReplyModels,
  rankVeniceBotModels,
  tierCandidates,
} from "./bot-router.js";
import { DEFAULT_REPLY_TIER, type Tier } from "./tier-shift.js";
import type { BotTurnOpts, BotTurnResult } from "./bot-run-types.js";

export const VENICE_LAST_RESORT = "pool:venice/openai-gpt-4o-mini-2024-07-18";

/**
 * The models to try, in order: the pick, then the rest of its reply tier, then a last resort.
 * A pinned model is the only candidate. Models with 3+ recent failures for this bot are skipped.
 * `disabled` mirrors Chat's switched-off routing tiers.
 */
export function modelCandidates(
  bot: IrisBot,
  picked: { modelId: string; archetype: Parameters<typeof rankVeniceBotModels>[0] },
  avail: string[],
  tier: Tier = DEFAULT_REPLY_TIER,
  deep = false,
  disabled: readonly Tier[] = [],
): string[] {
  if (bot.model) return [picked.modelId];
  const band = orderReplyModels(
    tierCandidates(rankVeniceBotModels(picked.archetype, avail), tier, disabled).list,
    { deep, botId: bot.id },
  ).map((m) => m.modelId);
  const usable = [...new Set([picked.modelId, ...band])].filter(
    (id) => !isModelSkipped(bot.id, id),
  );
  return [...usable.slice(0, 3), VENICE_LAST_RESORT].filter((v, i, all) => all.indexOf(v) === i);
}

/** Builds tool context allowing a bot to delegate a sub-question to a peer bot. */
export function buildBotToolContext(
  opts: BotTurnOpts,
  documents: BotAttachment[],
  runner: (next: BotTurnOpts) => Promise<BotTurnResult>,
): BotToolContext {
  return {
    ownerId: opts.bot.id,
    listBots: opts.listBots,
    chain: opts.chain,
    budget: opts.budget,
    documents,
    ask: async (target, message, chain) => {
      const child = await runner({
        bot: target,
        text: message,
        askedBy: opts.bot.name,
        chain,
        budget: opts.budget,
        listBots: opts.listBots,
        onPeer: opts.onPeer,
        approve: opts.approve,
      });
      const answer: PeerAnswer = child.ok
        ? { text: child.reply.text, ok: true, attachments: child.reply.documents }
        : { text: `Could not answer: ${child.error}`, ok: false, attachments: [] };
      opts.onPeer({ ...answer, from: target.name, question: message });
      return answer;
    },
  };
}
