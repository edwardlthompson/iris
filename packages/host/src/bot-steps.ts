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
import { orderSources, type SourceLikeModel } from "./route-source.js";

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

function stepFromModel(m: LadderModel): BotStep | null {
  const leg = botLegOfRung(m.leg);
  if (leg) return { kind: "cli", leg, model: m };
  if (m.leg === "pool")
    return { kind: "pool", cand: m.id.startsWith("pool:") ? m.id : `pool:${m.id}` };
  return null;
}

function stepSourceModel(st: BotStep): SourceLikeModel {
  if (st.kind === "cli") return { id: st.model.id, leg: st.leg, label: st.model.label };
  const raw = st.cand.replace(/^pool:/, "");
  if (raw.startsWith("llamacpp:")) return { id: raw, leg: "llamacpp" };
  if (raw.startsWith("ollama/") || raw.startsWith("ollama:")) return { id: raw, leg: "ollama" };
  return { id: raw, leg: "pool" };
}

/**
 * The order a bot turn tries its attempts in. A route with funded rungs walks them in the coding route's failover order
 * (a CLI rung runs on its own leg); local models come only after every funded rung, and Venice is the last resort.
 * When `sourceOrder` is set (manual leg ordering), steps are grouped by the owner's source order instead, preserving
 * failover priority within each source. Without rungs (no AA ladder, or a pinned bot) the candidates run in the order given.
 */
export function botSteps(opts: {
  cloudPath?: string | undefined;
  rungs?: Rung<RoutedRungCandidate>[] | undefined;
  rungIndex?: number | undefined;
  pick?: LadderModel | undefined;
  localCands: string[];
  otherCands: string[];
  /** Funded CLI models outside the Pareto frontier, included when `sourceOrder` is active. */
  extraCliModels?: LadderModel[] | undefined;
  /** The last resort, when its tier is on. Left out otherwise. */
  venice?: string | undefined;
  /** Owner-configured manual source order (when `legOrderAuto` is false). */
  sourceOrder?: readonly string[] | undefined;
}): BotStep[] {
  const pool = (cand: string): BotStep => ({ kind: "pool", cand });
  if (opts.cloudPath) return [pool(opts.cloudPath)];
  const hasManualOrder = Boolean(opts.sourceOrder?.length);
  if (opts.rungs?.length) {
    const steps: BotStep[] = [];
    if (hasManualOrder && opts.pick) {
      const pickedStep = stepFromModel(opts.pick);
      if (pickedStep) steps.push(pickedStep);
    }
    for (const rung of rungFailoverOrder(opts.rungs, opts.rungIndex ?? 0)) {
      const st = stepFromModel(rung.model);
      if (st) steps.push(st);
    }
    if (hasManualOrder && opts.extraCliModels?.length) {
      for (const m of opts.extraCliModels) {
        const st = stepFromModel(m);
        if (st && st.kind === "cli") steps.push(st);
      }
    }
    for (const c of opts.localCands) steps.push(pool(c));
    if (opts.venice) steps.push(pool(opts.venice));
    const unique = dedupe(steps);
    if (!hasManualOrder) return unique;
    return orderSources(
      opts.sourceOrder,
      unique.map((step) => ({ ...stepSourceModel(step), step })),
    ).map((entry) => entry.step);
  }
  const base: BotStep[] = [];
  if (hasManualOrder && opts.pick) {
    const pickedStep = stepFromModel(opts.pick);
    if (pickedStep) base.push(pickedStep);
  }
  if (hasManualOrder && opts.extraCliModels?.length) {
    for (const m of opts.extraCliModels) {
      const st = stepFromModel(m);
      if (st && st.kind === "cli") base.push(st);
    }
  }
  base.push(...[...opts.otherCands, ...opts.localCands].map(pool));
  const unique = dedupe(base);
  if (!hasManualOrder) return unique;
  return orderSources(
    opts.sourceOrder,
    unique.map((step) => ({ ...stepSourceModel(step), step })),
  ).map((entry) => entry.step);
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
