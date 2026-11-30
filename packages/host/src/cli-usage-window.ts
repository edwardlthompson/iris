import type { CliTurnUsage } from "./cli-usage.js";

/** One finished command-line turn: when it ended, which leg ran it, and what it used. */
export type CliTurnEvent = { at: number; leg: string; tokens: number; costUsd: number };

export type WindowTotals = { turns: number; tokens: number; costUsd: number };

/** Turns are kept for a week, the longest window the phone shows. */
export const EVENT_KEEP_MS = 7 * 24 * 60 * 60_000;

const MAX_EVENTS = 2_000;

/** A turn's event. Tokens are the CLI's total, or input plus output when it gave no total. */
export function turnEvent(leg: string, usage: CliTurnUsage | null, at: number): CliTurnEvent {
  const input = usage?.inputTokens ?? 0;
  const output = usage?.outputTokens ?? 0;
  return {
    at,
    leg,
    tokens: usage?.totalTokens ?? input + output,
    costUsd: usage?.costUsd ?? 0,
  };
}

/** The turns of the last week, oldest first, and at most MAX_EVENTS of them. */
export function pruneEvents(events: CliTurnEvent[], now: number): CliTurnEvent[] {
  const fresh = events.filter((e) => e.at >= now - EVENT_KEEP_MS && e.at <= now + 60_000);
  return fresh.length > MAX_EVENTS ? fresh.slice(-MAX_EVENTS) : fresh;
}

/** What one leg ran between two times, both included. */
export function windowTotals(
  events: CliTurnEvent[],
  leg: string,
  from: number,
  to: number,
): WindowTotals {
  let turns = 0;
  let tokens = 0;
  let costUsd = 0;
  for (const e of events) {
    if (e.leg !== leg || e.at < from || e.at > to) continue;
    turns += 1;
    tokens += e.tokens;
    costUsd += e.costUsd;
  }
  return { turns, tokens, costUsd };
}
