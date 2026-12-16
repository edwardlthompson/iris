import { applySelfConfigureTool } from "./bot-self-permit.js";
import { applyUserProfileUpdate } from "./user-profile.js";
import { saveBot, type IrisBot } from "./bots-schedules.js";
import { botPeers, lookupPeer, type BotCallBudget } from "./bot-peers.js";
import type { BotAttachment } from "./bot-threads.js";
import { runCreateDocument } from "./documents/create-tool.js";
import { runGenerateImageTool } from "./documents/generate-image-tool.js";
import { CONNECTOR_TOOL_NAMES, runConnectorTool } from "./connectors/tools.js";

/** One bot's answer to another bot's question, with the documents it made. */
export type PeerAnswer = { text: string; ok: boolean; attachments: BotAttachment[] };

/** What a bot turn needs to use its bot tools. bot-run.ts builds one for each turn. */
export type BotToolContext = {
  /** The bot whose turn this is. Documents it makes are filed under its id. */
  ownerId: string;
  listBots: () => IrisBot[];
  /** Bot ids waiting on this answer, the bot running the turn included. */
  chain: string[];
  budget: BotCallBudget;
  /** Asks another bot and records its answer for the user to read. */
  ask: (target: IrisBot, message: string, chain: string[]) => Promise<PeerAnswer>;
  /** Documents made in this turn, attached to its reply. */
  documents: BotAttachment[];
};

export const BOT_TOOL_NAMES = new Set([
  "list_bots",
  "ask_bot",
  "create_document",
  "generate_image",
  "bot_configure_self",
  "update_user_profile",
  ...CONNECTOR_TOOL_NAMES,
]);

const MAX_QUESTION_CHARS = 2000;
const MAX_ANSWER_CHARS = 4000;

/** Runs one bot tool call and returns the text the model reads back. */
export async function runBotToolCall(
  name: string,
  args: Record<string, unknown>,
  ctx: BotToolContext,
): Promise<string> {
  if (CONNECTOR_TOOL_NAMES.has(name)) return runConnectorTool(name, args);
  if (name === "create_document") {
    return runCreateDocument(args, { ownerId: ctx.ownerId, documents: ctx.documents });
  }
  if (name === "generate_image") {
    return runGenerateImageTool(args, { ownerId: ctx.ownerId, documents: ctx.documents });
  }
  if (name === "bot_configure_self") {
    const cur = ctx.listBots().find((b) => b.id === ctx.ownerId);
    if (!cur) return "Bot record not found.";
    return applySelfConfigureTool(cur, args, (updated) => saveBot(updated)).summary;
  }
  if (name === "update_user_profile") {
    return applyUserProfileUpdate(args).summary;
  }
  if (name === "list_bots") {
    const roster = botPeers(ctx.listBots(), ctx.chain);
    if (roster.length === 0) return "No other bots are available to ask right now.";
    return roster
      .map((b) => `${b.name} (${b.mode === "repo" ? "repo bot" : "chat bot"})`)
      .join("\n");
  }
  if (name !== "ask_bot") return "Unknown bot tool.";
  const lookup = lookupPeer({
    bots: ctx.listBots(),
    ref: String(args.bot ?? ""),
    chain: ctx.chain,
    budget: ctx.budget,
  });
  if (!lookup.ok) return lookup.reason;
  const message = String(args.message ?? "")
    .trim()
    .slice(0, MAX_QUESTION_CHARS);
  if (!message) return "Write the question for the bot in message.";
  ctx.budget.left -= 1;
  const answer = await ctx.ask(lookup.bot, message, [...ctx.chain, lookup.bot.id]);
  const made = answer.attachments.length
    ? `\nIt made: ${answer.attachments.map((a) => a.filename).join(", ")}`
    : "";
  const verb = answer.ok ? "answered" : "could not answer";
  return `${lookup.bot.name} ${verb}:\n${answer.text.slice(0, MAX_ANSWER_CHARS)}${made}`;
}
