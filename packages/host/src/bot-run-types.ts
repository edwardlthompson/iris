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
  /** The live-feed lines for the turn: the route note, the text sent, each session, and the turn-complete line. */
  activity?: BotActivityItem[] | undefined;
};

/** One line of a bot turn's feed, in the same shape the coding chat's feed uses. */
export type BotActivityItem =
  | { kind: "note"; text: string; at: number }
  | { kind: "sent"; text: string; labels: string[]; at: number }
  | { kind: "start"; model: string; at: number }
  | {
      kind: "end";
      stopReason: string;
      at: number;
      elapsedMs: number | null;
      usage: { inputTokens: number; outputTokens: number; totalTokens: number } | null;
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
  /** A CI fix turn: a push asks the phone at every level, and the scheduled run holds it (FU-01, CI-1). */
  pushGate?: boolean | undefined;
  /** Optional abort signal so the user can stop an in-flight bot reply. */
  signal?: AbortSignal | undefined;
  /** Set for a scheduled run. A scheduled bot runs free, like a chat bot, whatever its mode. */
  scheduled?: boolean | undefined;
  /**
   * A scheduled run on cloud (BUILD_PLAN #27): the Cloud-mode path it is locked to, and the reason the run reports. The run
   * uses that one path and nothing else. No other model, Venice, a subscription leg or a local model answers for it, so a
   * refusal stops the run with the reason.
   */
  cloudPath?: { id: string; reason: string } | undefined;
  images?: PoolImage[] | undefined;
  /** Temporary chat mode: do not persist thread or bot memory (X-009). */
  temporary?: boolean | undefined;
  /** Attached text files injected into this prompt (X-009). */
  files?: Array<{ name: string; content: string }> | undefined;
  /** Restrict answer strictly to provided files/KB/citations (X-009). */
  sourcesOnly?: boolean | undefined;
  /** Run multi-step web search/fetch synthesis before answering (B-014). */
  deepResearch?: boolean | undefined;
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
 * A Repo Agent saved to every repo: no repo pinned on the phone and the scope set to "all". It runs free, like a chat bot.
 */
export function botReadsEveryRepo(bot: Pick<IrisBot, "mode" | "repoName" | "repoScope">): boolean {
  return bot.mode === "repo" && bot.repoScope === "all" && !bot.repoName;
}

/**
 * Whether a Repo Agent may edit files in a local repo other than the one it is locked to. The owner turns this on in the
 * bot's settings. A chat bot never edits, so the setting does nothing for it. Off by default.
 */
export function botMayEditOtherRepos(bot: Pick<IrisBot, "mode" | "editOtherRepos">): boolean {
  return bot.mode === "repo" && bot.editOtherRepos === true;
}

/**
 * A bot runs free when it is a chat bot, a scheduled run, or a Repo Agent saved to every repo: it reaches every local
 * repo, the web and the PC's programs, at its own saved approval level. A Repo Agent locked to one repo never reaches others.
 */
export function botRunsFree(
  bot: Pick<IrisBot, "mode" | "repoName" | "repoScope">,
  scheduled = false,
): boolean {
  return bot.mode === "chat" || scheduled || botReadsEveryRepo(bot);
}

/**
 * A locked Repo Agent needs the one repo chosen in Iris, unless it is pinned to a repo of its own on the phone. A free bot
 * needs no repo at all.
 */
export function botNeedsLockedRepo(
  bot: Pick<IrisBot, "mode" | "repoName" | "repoScope">,
  scheduled = false,
): boolean {
  return !botRunsFree(bot, scheduled) && !bot.repoName;
}

/**
 * Every bot can read every local repo. Only the locked repo (the one chosen in Iris) can be edited, so the note says
 * which repos are read-only.
 */
const READ_ALL_REPOS_RULE =
  "Read any local repo: call list_repos first, then pass a repo name to read_file, list_files, grep_search or git_diff. Only the locked repo can be edited: edit_file, write_file and delete_file refuse any other repo.";

export const ALL_REPOS_NOTE = `You can read every local repo, the web and the programs on this PC. ${READ_ALL_REPOS_RULE} Edits and commands wait for the owner's approval.`;

/** The note for a bot whose level lets it edit the locked repo and run without asking. */
export const ALL_REPOS_TURBO_NOTE = `You can read every local repo, the web and the programs on this PC. ${READ_ALL_REPOS_RULE} You are in Turbo here: edits and commands in the locked repo run without asking. Fix root causes and run that repo's tests.`;

const READ_OTHER_EDIT_RULE =
  "Read any local repo: call list_repos first, then pass a repo name to read_file, list_files, grep_search or git_diff. You may also edit another local repo: pass its name as the repo argument of edit_file, write_file or delete_file. Commands still run in the locked repo. A GitHub repo that is not cloned on this PC is read-only.";

/** The note for a Repo Agent that may edit other local repos, at a level that waits for approval. */
export const ALL_REPOS_EDIT_OTHER_NOTE = `You can read every local repo, the web and the programs on this PC. ${READ_OTHER_EDIT_RULE} Edits and commands wait for the owner's approval.`;

/** The note for a Repo Agent that may edit other local repos, in Turbo: edits and commands run without asking. */
export const ALL_REPOS_EDIT_OTHER_TURBO_NOTE = `You can read every local repo, the web and the programs on this PC. ${READ_OTHER_EDIT_RULE} You are in Turbo here: edits and commands run without asking. Fix root causes and run the tests of the repo you changed.`;

/** One local repo a bot may read: its name, the folder it lives in, and its branch. */
export type ReadableRepo = { name: string; path: string; branch: string | null };

/**
 * The repos listed in the prompt, so the model reads them at once. A CLI leg has no list_repos tool,
 * so it cannot find the repos without this list.
 */
export function allReposNote(repos: ReadableRepo[], writable = false, editOther = false): string {
  const lines = repos.map((r) => `- ${r.name} (${r.branch ?? "detached"}): ${r.path}`);
  if (editOther) {
    const rule = writable
      ? "You are in Turbo here: edits and commands run without asking. Fix root causes and run the tests of the repo you changed."
      : "Edits and commands wait for the owner's approval.";
    return `You can read every local repo. They are listed here with the folder each lives in. Read files from those folders. To edit one, pass its name as the repo argument of edit_file, write_file or delete_file. Commands run in the locked repo:\n${lines.join("\n")}\n${rule}`;
  }
  const rule = writable
    ? "You are in Turbo here: edits and commands in the locked repo run without asking. Fix root causes and run that repo's tests."
    : "Edits and commands wait for the owner's approval.";
  return `You can read every local repo. They are listed here with the folder each lives in. Read files from those folders. Only the locked repo can be edited; the others are read-only:\n${lines.join("\n")}\n${rule}`;
}

/**
 * The note a bot's prompt carries about the repos it reads and edits: the list when there is one, else the note for its
 * level. A Repo Agent that may edit other repos gets the edit-other note; every other bot keeps the locked one.
 */
function reposNoteFor(bot: IrisBot, repos: ReadableRepo[], writable: boolean): string {
  const editOther = botMayEditOtherRepos(bot);
  if (repos.length) return allReposNote(repos, writable, editOther);
  if (editOther) return writable ? ALL_REPOS_EDIT_OTHER_TURBO_NOTE : ALL_REPOS_EDIT_OTHER_NOTE;
  return writable ? ALL_REPOS_TURBO_NOTE : ALL_REPOS_NOTE;
}

/**
 * The deepest folder that holds every repo, so a CLI leg started there can read all of them. Pure.
 * Null when there are no repos or they share no folder (for example two different drives).
 */
export function repoRootFor(paths: string[]): string | null {
  const parts = paths
    .filter((p) => p.trim())
    .map((p) => p.replace(/\\/g, "/").replace(/\/+$/, "").split("/"));
  if (!parts.length) return null;
  const first = parts[0]!;
  const shared: string[] = [];
  for (let i = 0; i < first.length; i++) {
    const seg = first[i]!;
    if (!parts.every((p) => p[i] === seg)) break;
    shared.push(seg);
  }
  if (!shared.length) return null;
  const joined = shared.join("/");
  return /^[A-Za-z]:$/.test(joined) ? `${joined}/` : joined;
}

export function botPrompt(
  bot: IrisBot,
  text: string,
  askedBy?: string,
  repos: ReadableRepo[] = [],
  writable = false,
): string {
  const skillsBlock = bot.skills?.length
    ? `${formatSkillsPrompt(bot.skills, explicitLockPath() || process.cwd(), undefined, { matchText: text })}\n\n`
    : "";
  if (askedBy) {
    return `${skillsBlock}Persona (${bot.name}): ${bot.systemPrompt}\n\nAnother Iris bot, ${askedBy}, asks you: ${text}\n\nAnswer that question on its own terms, in a few sentences. Do not greet or sign off.`;
  }
  const reposNote = reposNoteFor(bot, repos, writable);
  const reposBlock = `${reposNote}\n\n`;
  return `${skillsBlock}Persona (${bot.name}): ${bot.systemPrompt}\n\n${reposBlock}[Tip: Remember and reuse exact statistics, numbers, and facts from earlier in this conversation and your saved memory. You can display charts, graphs, and interactive HTML/SVG media inline using <svg>...</svg> or \`\`\`html ... \`\`\` — rendered inside a sandboxed inline preview.]${asksToSave(text) ? `\n\n${FILE_SAVE_PROMPT_NOTE}` : ""}\n\nUser: ${text}`;
}
