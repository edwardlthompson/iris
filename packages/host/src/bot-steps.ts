import type { LadderModel } from "./model-ladder.js";
import type { Rung } from "./ladder-plan.js";
import type { RoutedRungCandidate } from "./route-prompt.js";
import {
  botLegOfRung,
  CLAUDE_MODEL_ID,
  type BotLeg,
  type ClaudeAlias,
} from "./bot-cli-fallback.js";
import { rungFailoverOrder } from "./ladder-plan.js";

/** One attempt in a bot turn: a pool model, or a command-line leg (Claude, Antigravity, Cursor, Grok). */
export type BotStep =
  { kind: "pool"; cand: string } | { kind: "cli"; leg: BotLeg; model: LadderModel };

/** The Claude alias a ladder rung runs, read from its name. */
export function claudeAliasOf(m: LadderModel): ClaudeAlias {
  const name = `${m.id} ${m.label}`.toLowerCase();
  return name.includes("opus") ? "opus" : name.includes("haiku") ? "haiku" : "sonnet";
}

/** The name a step shows in the feed: the pool model id, or the Claude model id, or the leg. */
export function botStepLabel(st: BotStep): string {
  if (st.kind === "pool") return st.cand.replace(/^pool:/, "");
  return st.leg === "claude" ? CLAUDE_MODEL_ID[claudeAliasOf(st.model)] : `${st.leg}/cli`;
}

/**
 * The order a bot turn tries its attempts in. A route with funded rungs walks them in the coding route's failover order
 * (a CLI rung runs on its own leg); local models come only after every funded rung, and Venice is the last resort.
 * Without rungs (no AA ladder, or a pinned bot) the candidates run in the order given.
 */
export function botSteps(opts: {
  cloudPath?: string | undefined;
  rungs?: Rung<RoutedRungCandidate>[] | undefined;
  rungIndex?: number | undefined;
  localCands: string[];
  otherCands: string[];
  /** The last resort, when its tier is on. Left out otherwise. */
  venice?: string | undefined;
}): BotStep[] {
  const pool = (cand: string): BotStep => ({ kind: "pool", cand });
  if (opts.cloudPath) return [pool(opts.cloudPath)];
  if (opts.rungs?.length) {
    const steps: BotStep[] = [];
    for (const rung of rungFailoverOrder(opts.rungs, opts.rungIndex ?? 0)) {
      const m = rung.model;
      const leg = botLegOfRung(m.leg);
      if (leg) steps.push({ kind: "cli", leg, model: m });
      else if (m.leg === "pool") steps.push(pool(m.id.startsWith("pool:") ? m.id : `pool:${m.id}`));
    }
    for (const c of opts.localCands) steps.push(pool(c));
    if (opts.venice) steps.push(pool(opts.venice));
    return dedupe(steps);
  }
  return dedupe([...opts.otherCands, ...opts.localCands].map(pool));
}

function dedupe(steps: BotStep[]): BotStep[] {
  const seen = new Set<string>();
  return steps.filter((st) => {
    const key = st.kind === "pool" ? `pool:${st.cand}` : `cli:${st.leg}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
