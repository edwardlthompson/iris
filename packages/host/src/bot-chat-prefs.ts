/**
 * Bots follow the Chat tab's approval ladder and disabled routing tiers from ui-prefs.json.
 * Per-bot approval / replyTier apply only when Chat has not set those prefs yet.
 */
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseApprovalLevel, type ApprovalLevel } from "./approval-ladder.js";
import { botApproval, botReplyTier, type IrisBot } from "./bots-schedules.js";
import {
  DEFAULT_REPLY_TIER,
  parseDisabledTiers,
  parseTier,
  snapTier,
  type Tier,
} from "./tier-shift.js";
import { namedBotTier } from "./bot-route.js";

export type BotChatPolicy = {
  approval: ApprovalLevel;
  /** Starting reply band after Chat disabled-tier snap. */
  tier: Tier;
  disabledTiers: Tier[];
  /** True when Chat ui-prefs supplied the approval level. */
  fromChatApproval: boolean;
  /** The tier the owner named (the Chat tab's, else the bot's), or null for Auto. Stage 1 cannot raise above it. */
  named: Tier | null;
};

function readUiPrefsSync(): { approval?: string; preset?: string; disabledTiers?: unknown } {
  const file = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "ui-prefs.json");
  if (!existsSync(file)) return {};
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as { approval?: string; preset?: string; disabledTiers?: unknown };
  } catch {
    return {};
  }
}

/**
 * Resolves the approval level and reply band a bot turn should use, matching Chat.
 * Chat `approval` wins when present. Chat `preset` (when it is a tier) sets the floor;
 * otherwise the bot's replyTier is used. Disabled Chat tiers are never chosen.
 */
export function resolveBotChatPolicy(
  bot: Pick<IrisBot, "approval" | "replyTier"> | undefined,
): BotChatPolicy {
  const prefs = readUiPrefsSync();
  const disabledTiers = parseDisabledTiers(prefs.disabledTiers);
  const chatApproval = parseApprovalLevel(prefs.approval);
  const approval = chatApproval ?? botApproval(bot);
  const chatTier = parseTier(prefs.preset);
  const floor = chatTier ?? botReplyTier(bot) ?? DEFAULT_REPLY_TIER;
  const tier = snapTier(floor, disabledTiers);
  return {
    approval,
    tier,
    disabledTiers,
    fromChatApproval: Boolean(chatApproval),
    named: namedBotTier(prefs.preset, bot),
  };
}
