import type { BotToolContext, PeerAnswer } from "./bot-peer-tools.js";
import type { BotAttachment } from "./bot-threads.js";
import type { IrisBot } from "./bots-schedules.js";
import {
  isModelSkipped,
  orderReplyModels,
  rankVeniceBotModels,
  tierCandidates,
} from "./bot-router.js";
import { filterLocalModels } from "./bot-multimodel.js";
import { isLocalModelId, canonicalLocalModelId } from "./local-model-ref.js";
import { isProviderHeld, providerOf } from "./bot-provider-holds.js";
import { DEFAULT_REPLY_TIER, type Tier } from "./tier-shift.js";
import type { BotTurnOpts, BotTurnResult } from "./bot-run-types.js";

export const VENICE_LAST_RESORT = "pool:venice/openai-gpt-54-mini";

/** One model per provider, in the order given. Keeps the fallbacks spread over the subscriptions. */
function firstPerProvider(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    const p = providerOf(id);
    if (seen.has(p)) continue;
    seen.add(p);
    out.push(id);
  }
  return out;
}

/**
 * The models to try, in order: the pick, then the rest of its reply tier, then models from other providers, then
 * the local model (Ollama / LM Studio) so a reply can always be made. A provider whose balance is spent (see
 * bot-provider-holds) is left out for every bot. A pinned model is tried first, unless its provider is spent.
 * Models with 3+ recent failures for this bot are skipped. `disabled` mirrors Chat's switched-off routing tiers.
 */
export function modelCandidates(
  bot: IrisBot,
  picked: { modelId: string; archetype: Parameters<typeof rankVeniceBotModels>[0] },
  avail: string[],
  tier: Tier = DEFAULT_REPLY_TIER,
  deep = false,
  disabled: readonly Tier[] = [],
  now = Date.now(),
): string[] {
  const providerLive = (id: string) => !isProviderHeld(providerOf(id), now);
  if (bot.model && providerLive(picked.modelId)) return [picked.modelId];
  const band = orderReplyModels(
    tierCandidates(rankVeniceBotModels(picked.archetype, avail), tier, disabled).list,
    { deep, botId: bot.id },
  ).map((m) => m.modelId);
  const ordered = [...new Set([picked.modelId, ...band])];
  const usable = ordered.filter((id) => providerLive(id) && !isModelSkipped(bot.id, id, now));
  const top = usable.slice(0, 3);
  const spread = firstPerProvider(usable)
    .filter((id) => !top.includes(id))
    .slice(0, 2);
  const local = filterLocalModels(avail)
    .map((id) =>
      isLocalModelId(id) ? canonicalLocalModelId(id) : id.startsWith("pool:") ? id : `pool:${id}`,
    )
    .find((id) => providerLive(id) && !isModelSkipped(bot.id, id, now));
  const last = providerLive(VENICE_LAST_RESORT) ? [VENICE_LAST_RESORT] : [];
  return [...new Set([...top, ...spread, ...last, ...(local ? [local] : [])])];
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
