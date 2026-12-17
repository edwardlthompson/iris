import type { Stage1Result } from "@iris/router";
import { parseTier, snapTier, type Tier } from "./tier-shift.js";

/** Cheapest first, so two tiers compare by level. */
const LEVEL: Record<Tier, number> = { free: 0, savings: 1, balanced: 2, expensive: 3 };

/**
 * The tier the owner named for a bot, or null for Auto. The chat's own named tier comes first, as it does for chat
 * routing, then the bot's own reply tier. Auto is null when neither is set.
 */
export function namedBotTier(
  chatPreset: unknown,
  bot: { replyTier?: unknown } | undefined,
): Tier | null {
  return parseTier(chatPreset) ?? parseTier(bot?.replyTier) ?? null;
}

export type BotRoute = {
  /** The tier the bot turn runs at. */
  tier: Tier;
  /** The rule that decided it, in one line, for the host log. */
  reason: string;
};

/**
 * Where a bot turn starts. This is the chat route's rule (route-prompt.ts): Stage 1 reads the prompt and sets the start,
 * the LLM triage can refine it, and a named tier is the ceiling, so it can lower the start but never raise it. A named
 * Expensive stays Expensive. Auto has no ceiling below Expensive, and starts on Savings when Stage 1 is unsure.
 */
export function botRouteTier(opts: {
  named: Tier | null;
  triageTier?: Tier | undefined;
  stage1: Stage1Result;
  disabled: readonly Tier[];
}): BotRoute {
  const stage1Tier: Tier | null =
    opts.stage1.kind === "preset" && opts.stage1.preset in LEVEL
      ? (opts.stage1.preset as Tier)
      : null;
  const start: Tier = stage1Tier ?? opts.named ?? "savings";
  const suggested: Tier = opts.triageTier ?? start;
  const ceiling: Tier = opts.named ?? "expensive";
  const wanted: Tier =
    opts.named === "expensive"
      ? "expensive"
      : LEVEL[suggested] <= LEVEL[ceiling]
        ? suggested
        : ceiling;
  const tier = snapTier(wanted, opts.disabled);
  const parts = [stage1Tier ? `Stage 1 ${stage1Tier}` : "Stage 1 unsure"];
  if (opts.triageTier) parts.push(`triage ${opts.triageTier}`);
  parts.push(opts.named ? `named ${opts.named}` : "Auto");
  const moved = tier === wanted ? "" : " (next enabled tier)";
  return { tier, reason: `${parts.join(" · ")} → ${tier}${moved}` };
}
