import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";
import {
  pruneEvents,
  turnEvent,
  windowTotals as eventTotals,
  type CliTurnEvent,
  type WindowTotals,
} from "./cli-usage-window.js";
import {
  LIMIT_COOLDOWN_MS,
  type CliTurnUsage,
  type LimitKind,
  type TurnLimit,
} from "./cli-usage.js";

export type LegUsage = {
  turns: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  lastAt: number | null;
};

export type LegLimit = { kind: LimitKind; until: number; message: string; at: number };

export type LegRecord = { usage: LegUsage; limit: LegLimit | null };

/** Per command-line leg: what its turns consumed, and whether it is out until a time. */
export type CliUsageState = { legs: Record<string, LegRecord>; events: CliTurnEvent[] };

const UsageSchema = z.object({
  turns: z.number().int().nonnegative(),
  inputTokens: z.number().nonnegative(),
  outputTokens: z.number().nonnegative(),
  totalTokens: z.number().nonnegative(),
  costUsd: z.number().nonnegative(),
  lastAt: z.number().nullable(),
});

const LimitSchema = z.object({
  kind: z.enum(["exhausted", "rate"]),
  until: z.number(),
  message: z.string(),
  at: z.number(),
});

const StateSchema = z.object({
  legs: z.record(z.string(), z.object({ usage: UsageSchema, limit: LimitSchema.nullable() })),
  events: z
    .array(
      z.object({
        at: z.number(),
        leg: z.string(),
        tokens: z.number().nonnegative(),
        costUsd: z.number().nonnegative(),
      }),
    )
    .default([]),
});

const blankUsage = (): LegUsage => ({
  turns: 0,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
  costUsd: 0,
  lastAt: null,
});

export function emptyUsageState(): CliUsageState {
  return { legs: {}, events: [] };
}

function recordOf(state: CliUsageState, leg: string): LegRecord {
  return state.legs[leg] ?? { usage: blankUsage(), limit: null };
}

function put(state: CliUsageState, leg: string, rec: LegRecord): CliUsageState {
  return { ...state, legs: { ...state.legs, [leg]: rec } };
}

/** Adds one turn to a leg's totals. A turn the CLI reported nothing for still counts as a turn. */
export function recordLegTurn(
  state: CliUsageState,
  leg: string,
  usage: CliTurnUsage | null,
  now: number,
): CliUsageState {
  const rec = recordOf(state, leg);
  const input = usage?.inputTokens ?? 0;
  const output = usage?.outputTokens ?? 0;
  const next: LegUsage = {
    turns: rec.usage.turns + 1,
    inputTokens: rec.usage.inputTokens + input,
    outputTokens: rec.usage.outputTokens + output,
    totalTokens: rec.usage.totalTokens + (usage?.totalTokens ?? input + output),
    costUsd: rec.usage.costUsd + (usage?.costUsd ?? 0),
    lastAt: now,
  };
  const withTurn = put(state, leg, { ...rec, usage: next });
  return { ...withTurn, events: pruneEvents([...state.events, turnEvent(leg, usage, now)], now) };
}

export function setLegLimit(
  state: CliUsageState,
  leg: string,
  limit: TurnLimit,
  now: number,
): CliUsageState {
  const rec = recordOf(state, leg);
  const next: LegLimit = {
    kind: limit.kind,
    until: now + LIMIT_COOLDOWN_MS[limit.kind],
    message: limit.message,
    at: now,
  };
  return put(state, leg, { ...rec, limit: next });
}

export function clearLegLimit(state: CliUsageState, leg: string): CliUsageState {
  return put(state, leg, { ...recordOf(state, leg), limit: null });
}

/** The limit in force for a leg, or null once its cooldown has passed. */
export function legLimitUntil(
  state: CliUsageState,
  leg: string,
  now: number,
): { kind: LimitKind; until: number } | null {
  const limit = state.legs[leg]?.limit;
  if (!limit || now >= limit.until) return null;
  return { kind: limit.kind, until: limit.until };
}

function load(file: string): CliUsageState {
  if (!existsSync(file)) return emptyUsageState();
  try {
    const parsed = StateSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.success ? parsed.data : emptyUsageState();
  } catch {
    return emptyUsageState();
  }
}

/** Usage and limits for the command-line legs, kept in one JSON file so they survive a host restart. */
export function createCliUsageStore(
  file: string = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "cli-usage.json"),
  now: () => number = Date.now,
) {
  let state = load(file);
  const save = () => {
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    } catch {
      // Best effort: the totals still count for this run if the disk refuses the write.
    }
  };
  return {
    recordTurn(leg: string, usage: CliTurnUsage | null): void {
      state = recordLegTurn(state, leg, usage, now());
      save();
    },
    limit(leg: string, limit: TurnLimit): void {
      state = setLegLimit(state, leg, limit, now());
      save();
    },
    clearLimit(leg: string): void {
      if (!state.legs[leg]?.limit) return;
      state = clearLegLimit(state, leg);
      save();
    },
    limitedUntil(leg: string): { kind: LimitKind; until: number } | null {
      return legLimitUntil(state, leg, now());
    },
    /** What one leg ran between two times, from the turn log (kept for a week). */
    windowTotals(leg: string, from: number, to: number = now()): WindowTotals {
      return eventTotals(state.events, leg, from, to);
    },
    totals(leg: string): LegUsage | null {
      return state.legs[leg]?.usage ?? null;
    },
  };
}
