import type { IrisBot } from "./bots-schedules.js";

/** A bot can be asked by another bot, nested so that no more than this many bots are in one chain (the user's bot counts). */
export const MAX_BOT_CHAIN = 3;
/** Total ask_bot calls one user turn may make, counting nested asks. */
export const MAX_BOT_CALLS = 4;

/** Shared by every bot in one user turn, so nested asks cannot multiply the calls. */
export type BotCallBudget = { left: number };

export function newBotCallBudget(): BotCallBudget {
  return { left: MAX_BOT_CALLS };
}

export type BotPeer = { id: string; name: string; mode: IrisBot["mode"] };

/** The bots a caller may ask right now: every bot that is not already waiting in this chain. */
export function botPeers(bots: IrisBot[], chain: string[]): BotPeer[] {
  return bots
    .filter((b) => !chain.includes(b.id))
    .map((b) => ({ id: b.id, name: b.name, mode: b.mode }));
}

export type BotPeerLookup = { ok: true; bot: IrisBot } | { ok: false; reason: string };

/**
 * Finds the bot named in an ask_bot call and checks the limits. `chain` holds the ids of the bots waiting in this
 * turn, the caller included, so a bot can never be asked while it is still waiting for an answer.
 */
export function lookupPeer(opts: {
  bots: IrisBot[];
  ref: string;
  chain: string[];
  budget: BotCallBudget;
  allowlist?: string[];
}): BotPeerLookup {
  const ref = opts.ref.trim();
  if (!ref) return { ok: false, reason: "Name the bot to ask. Call list_bots to see the names." };
  if (opts.budget.left <= 0) {
    return {
      ok: false,
      reason: `This turn has already asked ${MAX_BOT_CALLS} bots. Answer with what you have.`,
    };
  }
  if (opts.chain.length >= MAX_BOT_CHAIN) {
    return { ok: false, reason: "Bots are nested too deep to ask another. Answer without asking." };
  }
  const key = ref.toLowerCase();
  const bot = opts.bots.find((b) => b.id === ref || b.name.trim().toLowerCase() === key);
  if (!bot) return { ok: false, reason: `No bot named "${ref}". Call list_bots to see the names.` };
  if (
    Array.isArray(opts.allowlist) &&
    !opts.allowlist.includes(bot.id) &&
    !opts.allowlist.includes(bot.name)
  ) {
    return { ok: false, reason: `${bot.name} is outside this bot's allowed peer scope.` };
  }
  if (opts.chain.includes(bot.id)) {
    return {
      ok: false,
      reason: `${bot.name} is already waiting on this answer, so it cannot be asked again.`,
    };
  }
  return { ok: true, bot };
}

export interface PeerExchangeLog {
  id: string;
  fromBotId: string;
  toBotId: string;
  question: string;
  answer: string;
  at: number;
}

const peerLog: PeerExchangeLog[] = [];

/** Record a bot-to-bot ask_bot exchange for live peer-conversation visibility (B-048). */
export function recordPeerExchange(entry: Omit<PeerExchangeLog, "id" | "at">): PeerExchangeLog {
  const rec: PeerExchangeLog = {
    ...entry,
    id: `peer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
  };
  peerLog.push(rec);
  if (peerLog.length > 200) peerLog.shift();
  return rec;
}

export function listPeerExchanges(botId?: string): PeerExchangeLog[] {
  if (!botId) return [...peerLog].reverse();
  return peerLog.filter((e) => e.fromBotId === botId || e.toBotId === botId).reverse();
}
