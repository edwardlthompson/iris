import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { breakdownBy, entryTokens } from "./cost-breakdown.js";
import { queryCostLeaderboard, recordCostEntry, turnCostEntries } from "./cost-ledger.js";

describe("entryTokens", () => {
  it("prefers the turn's total token report, cache included", () => {
    expect(entryTokens({ totalTokens: 1200, inputTokens: 100, outputTokens: 50 })).toBe(1200);
  });

  it("falls back to input plus output when no total was kept", () => {
    expect(entryTokens({ inputTokens: 100, outputTokens: 50 })).toBe(150);
  });

  it("counts nothing for a missing or bad figure", () => {
    expect(entryTokens({})).toBe(0);
    expect(entryTokens({ inputTokens: -5, outputTokens: Number.NaN })).toBe(0);
  });
});

describe("breakdownBy", () => {
  const sample = [
    { model: "Opus", totalTokens: 500, costUsd: 0.25 },
    { model: "Haiku", inputTokens: 100, outputTokens: 20, costUsd: 0.125 },
    { model: "Opus", totalTokens: 700, costUsd: 0.5, turns: 2 },
  ];

  it("totals turns, tokens and cost under each label, biggest token spend first", () => {
    expect(breakdownBy(sample, (e) => e.model)).toEqual([
      { label: "Opus", turns: 3, tokens: 1200, costUsd: 0.75 },
      { label: "Haiku", turns: 1, tokens: 120, costUsd: 0.125 },
    ]);
  });

  it("breaks a tie on tokens by cost, then by name", () => {
    const rows = breakdownBy(
      [
        { model: "b", totalTokens: 10, costUsd: 0.25 },
        { model: "a", totalTokens: 10, costUsd: 0.25 },
        { model: "c", totalTokens: 10, costUsd: 0.5 },
      ],
      (e) => e.model,
    );
    expect(rows.map((r) => r.label)).toEqual(["c", "a", "b"]);
  });
});

describe("the turn's report reaches the ledger with its effort and total", () => {
  it("carries the effort and the total token report onto the chat row", () => {
    const [row] = turnCostEntries({
      ts: 1,
      chatId: "c9",
      model: "Claude Opus 5.5",
      effort: "high",
      inputTokens: 10,
      outputTokens: 5,
      totalTokens: 400,
    });
    expect(row).toMatchObject({ kind: "chat", effort: "high", totalTokens: 400, turns: 1 });
  });
});

describe("the leaderboard totals each turn's token report by model and effort", () => {
  let dir = "";
  beforeAll(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-cost-"));
  });
  afterAll(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("sums the reports, with the model and effort of each turn", () => {
    const file = path.join(dir, "ledger.jsonl");
    const ts = Date.UTC(2026, 11, 13, 12);
    const turns = [
      {
        model: "Claude Opus 5.5",
        effort: "high",
        inputTokens: 100,
        outputTokens: 50,
        totalTokens: 900,
        costUsd: 0.25,
      },
      { model: "Claude Haiku 5.5", effort: "low", inputTokens: 10, outputTokens: 5 },
    ];
    for (const turn of turns) {
      for (const entry of turnCostEntries({ ts, chatId: "c1", ...turn }))
        recordCostEntry(entry, file);
    }
    const report = queryCostLeaderboard(ts + 1000, file);
    const all = report.windows.all;
    expect(all.totals).toMatchObject({ turns: 2, tokens: 915, costUsd: 0.25 });
    expect(all.chats[0]).toMatchObject({ targetId: "c1", tokens: 915 });
    expect(all.byModel).toEqual([
      { label: "Claude Opus 5.5", turns: 1, tokens: 900, costUsd: 0.25 },
      { label: "Claude Haiku 5.5", turns: 1, tokens: 15, costUsd: 0 },
    ]);
    expect(all.byEffort.map((r) => r.label)).toEqual(["high", "low"]);
    expect(report.windows.daily.byModel).toHaveLength(2);
  });
});
