import { describe, expect, it } from "vitest";
import {
  EVENT_KEEP_MS,
  pruneEvents,
  turnEvent,
  windowTotals,
  type CliTurnEvent,
} from "./cli-usage-window.js";

const HOUR = 60 * 60_000;

describe("turnEvent", () => {
  it("takes the total the CLI reported, or input plus output when it gave none", () => {
    expect(turnEvent("grok", { inputTokens: 100, outputTokens: 5, totalTokens: 60 }, 1)).toEqual({
      at: 1,
      leg: "grok",
      tokens: 60,
      costUsd: 0,
    });
    expect(turnEvent("grok", { inputTokens: 100, outputTokens: 5, costUsd: 0.02 }, 2)).toEqual({
      at: 2,
      leg: "grok",
      tokens: 105,
      costUsd: 0.02,
    });
  });

  it("counts a turn that reported nothing as a turn with no tokens", () => {
    expect(turnEvent("cursor", null, 3)).toEqual({ at: 3, leg: "cursor", tokens: 0, costUsd: 0 });
  });
});

describe("pruneEvents", () => {
  it("keeps the last week of turns and drops older ones", () => {
    const now = 10 * EVENT_KEEP_MS;
    const events: CliTurnEvent[] = [
      { at: now - EVENT_KEEP_MS - 1, leg: "grok", tokens: 1, costUsd: 0 },
      { at: now - HOUR, leg: "grok", tokens: 2, costUsd: 0 },
    ];
    expect(pruneEvents(events, now)).toEqual([events[1]]);
  });
});

describe("windowTotals", () => {
  const now = 100 * HOUR;
  const events: CliTurnEvent[] = [
    { at: now - 1 * HOUR, leg: "grok", tokens: 10, costUsd: 0.01 },
    { at: now - 4 * HOUR, leg: "grok", tokens: 20, costUsd: 0.02 },
    { at: now - 6 * HOUR, leg: "grok", tokens: 40, costUsd: 0.04 },
    { at: now - 1 * HOUR, leg: "cursor", tokens: 99, costUsd: 0 },
  ];

  it("sums one leg's turns inside a window", () => {
    expect(windowTotals(events, "grok", now - 5 * HOUR, now)).toEqual({
      turns: 2,
      tokens: 30,
      costUsd: 0.03,
    });
  });

  it("counts the longer window too, and never another leg", () => {
    expect(windowTotals(events, "grok", now - 7 * 24 * HOUR, now)).toEqual({
      turns: 3,
      tokens: 70,
      costUsd: expect.closeTo(0.07, 10),
    });
  });

  it("is empty for a leg with no turns in the window", () => {
    expect(windowTotals(events, "antigravity", now - 5 * HOUR, now)).toEqual({
      turns: 0,
      tokens: 0,
      costUsd: 0,
    });
  });
});
