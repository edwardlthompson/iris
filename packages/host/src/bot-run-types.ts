import type { PeerAnswer } from "./bot-peer-tools.js";
import type { BotCallBudget } from "./bot-peers.js";
import { appendBotThread, type BotAttachment, type BotTiming } from "./bot-threads.js";
import type { IrisBot } from "./bots-schedules.js";
import { explicitLockPath } from "./workspace-lock.js";
import { formatSkillsPrompt } from "./skill-loader.js";
import type { PoolTurnUsage } from "./pool-runtime.js";
import type { PoolImage } from "./pool-tools.js";
import { asksToSave, FILE_SAVE_PROMPT_NOTE } from "./bot-file-saves.js";

export type BotReply = {
  text: string;
  model: string;
  why: string;
  usage: PoolTurnUsage;
  stopReason: string;
  /** True when the pool could not answer and Venice answered directly. */
  fromVenice: boolean;
  documents: BotAttachment[];
  /** Set when the run stopped at a step that needs approval: that step. */
  heldFor?: string | undefined;
  /** The model's reasoning for the reply, when the model sent any. Kept with the reply to read back. */
  thinking?: string | undefined;
  /** How the reply was reached: first token, total time, model calls, each attempt, and the model picked. */
  timing: BotTiming;
};

/** A failed turn keeps its timing too, so its attempts and their refusals can be read back. */
export type BotTurnResult =
  { ok: true; reply: BotReply } | { ok: false; error: string; timing?: BotTiming | undefined };

/** A peer answer, with the bot that gave it and the question it answers. */
export type PeerRecord = PeerAnswer & { from: string; question: string };

/** A reply while the model writes it: what it is doing and since when, the answer text so far, the model, and its reasoning so far. */
export type LiveBotReply = {
  phase: "waiting" | "thinking" | "writing";
  since: number;
  text: string;
  model: string;
  /** The model's reasoning so far. Shown while the reply is written, and kept with the reply after it. */
  thinking: string;
};

/** The longest reasoning kept for one reply. A longer one keeps its start and says it was cut. */
export const THINKING_CAP = 20_000;

/** Appends reasoning text, keeping at most THINKING_CAP characters. */
export function appendThinking(soFar: string, more: string): string {
  if (soFar.length >= THINKING_CAP) return soFar;
  return (soFar + more).slice(0, THINKING_CAP);
}

/**
 * Throttles live replies to at most once every `everyMs`. Null (turn finished) flushes immediately.
 */
export function liveReplySender(
  send: (live: LiveBotReply | null) => void,
  everyMs = 250,
): { update: (live: LiveBotReply | null) => void } {
  let sentAt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: { live: LiveBotReply | null } | undefined;
  const flush = () => {
    timer = undefined;
    if (!pending) return;
    const out = pending.live;
    pending = undefined;
    sentAt = Date.now();
    send(out);
  };
  return {
    update(live) {
      pending = { live };
      if (live === null) {
        if (timer !== undefined) clearTimeout(timer);
        flush();
        return;
      }
      if (timer !== undefined) return;
      const wait = everyMs - (Date.now() - sentAt);
      if (wait <= 0) flush();
      else timer = setTimeout(flush, wait);
    },
  };
}

/** One step a bot wants the owner to allow. */
export type BotApprovalRequest = {
  bot: string;
  askedBy?: string | undefined;
  summary: string;
  detail: string;
};

export type BotTurnOpts = {
  bot: IrisBot;
  text: string;
  askedBy?: string | undefined;
  chain: string[];
  budget: BotCallBudget;
  listBots: () => IrisBot[];
  onPeer: (record: PeerRecord) => void;
  approve?: ((request: BotApprovalRequest) => Promise<boolean>) | undefined;
  holdForApproval?: boolean | undefined;
  images?: PoolImage[] | undefined;
  onLive?: ((live: LiveBotReply) => void) | undefined;
};

/** Writes a peer answer into the thread of the bot the user is reading (the root of the chain). */
export function recordPeerAnswer(threadBotId: string, p: PeerRecord): void {
  appendBotThread(threadBotId, {
    role: "peer",
    from: p.from,
    question: p.question,
    text: p.text,
    ok: p.ok,
    attachments: p.attachments.length ? p.attachments : undefined,
  });
}

/**
 * A repo bot that reads only the repo chosen in Iris cannot run until one is chosen. "all" needs no chosen repo, and
 * neither does a bot pinned to a repo of its own on the phone.
 */
export function botNeedsLockedRepo(bot: Pick<IrisBot, "mode" | "repoScope" | "repoName">): boolean {
  return bot.mode === "repo" && bot.repoScope !== "all" && !bot.repoName;
}

/** A repo bot that reads every local repo is read-only and reaches them through the catalog tools. */
export function botReadsAllRepos(bot: Pick<IrisBot, "mode" | "repoScope">): boolean {
  return bot.mode === "repo" && bot.repoScope === "all";
}

export const ALL_REPOS_NOTE =
  "You can read every local repo. Call list_repos first, then pass a repo name to read_file, list_files, grep_search or git_diff. You are read-only here: do not edit, write or run anything.";

export function botPrompt(bot: IrisBot, text: string, askedBy?: string): string {
  const skillsBlock = bot.skills?.length
    ? `${formatSkillsPrompt(bot.skills, explicitLockPath() || process.cwd())}\n\n`
    : "";
  if (askedBy) {
    return `${skillsBlock}Persona (${bot.name}): ${bot.systemPrompt}\n\nAnother Iris bot, ${askedBy}, asks you: ${text}\n\nAnswer that question on its own terms, in a few sentences. Do not greet or sign off.`;
  }
  const reposBlock = botReadsAllRepos(bot) ? `${ALL_REPOS_NOTE}\n\n` : "";
  return `${skillsBlock}Persona (${bot.name}): ${bot.systemPrompt}\n\n${reposBlock}[Tip: Remember and reuse exact statistics, numbers, and facts from earlier in this conversation and your saved memory. You can display charts, graphs, and interactive HTML/SVG/JS media inline using <svg>...</svg> or \`\`\`html ... \`\`\` with <canvas>/<script> — rendered unsandboxed inline in chat.]${asksToSave(text) ? `\n\n${FILE_SAVE_PROMPT_NOTE}` : ""}\n\nUser: ${text}`;
}
