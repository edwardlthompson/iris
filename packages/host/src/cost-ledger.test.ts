import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { queryCostLeaderboard, recordCostEntry } from "./cost-ledger.js";

describe("cost-ledger", () => {
  it("persists and aggregates repos, chats, bots, and images across time windows", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-ledger-"));
    const file = path.join(tmpDir, "cost-ledger.jsonl");
    const now = Date.UTC(2026, 11, 8, 12, 0, 0);
    const day = 86_400_000;

    recordCostEntry(
      {
        ts: now - 3_600_000,
        kind: "repo",
        targetId: "C:/repo/iris",
        targetLabel: "Iris",
        model: "qwen3-5",
        inputTokens: 1000,
        outputTokens: 500,
        costUsd: 0.42,
        turns: 2,
      },
      file,
    );
    recordCostEntry(
      {
        ts: now - 10 * day,
        kind: "repo",
        targetId: "C:/repo/trendalgo",
        targetLabel: "trendalgo-bot",
        model: "deepseek",
        inputTokens: 2000,
        outputTokens: 1000,
        costUsd: 1.25,
        turns: 4,
      },
      file,
    );
    recordCostEntry(
      {
        ts: now - 2 * 3_600_000,
        kind: "chat",
        targetId: "chat-1",
        targetLabel: "Main Chat",
        inputTokens: 400,
        outputTokens: 200,
        costUsd: 0.15,
        turns: 3,
      },
      file,
    );
    recordCostEntry(
      {
        ts: now - 40 * day,
        kind: "bot",
        targetId: "bot-4x4",
        targetLabel: "4x4 High Passenger",
        costUsd: 0.35,
        turns: 6,
      },
      file,
    );
    recordCostEntry(
      {
        ts: now - 400 * day,
        kind: "image",
        targetId: "venice:flux",
        targetLabel: "Venice · Flux",
        costUsd: 0.08,
        turns: 1,
      },
      file,
    );

    const report = queryCostLeaderboard(now, file);
    expect(report.windows.daily.repos).toHaveLength(1);
    expect(report.windows.daily.repos[0]?.targetLabel).toBe("Iris");
    expect(report.windows.monthly.repos[0]?.targetLabel).toBe("trendalgo-bot");
    expect(report.windows.yearly.bots[0]?.targetLabel).toBe("4x4 High Passenger");
    expect(report.windows.all.images[0]?.costUsd).toBeCloseTo(0.08);
    expect(report.chatUsage["chat-1"]?.turns).toBe(3);
    expect(report.chatUsage["chat-1"]?.tokens).toBe(600);
  });
});
