// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { leaderboardSectionHtml } from "../www/costs-sheet.js";

/** The shape the host sends for `cost_leaderboard` (packages/host/src/cost-ledger.ts). */
function hostReport(overrides: Record<string, unknown> = {}) {
  const empty = {
    totals: { costUsd: 0, turns: 0, inputTokens: 0, outputTokens: 0 },
    repos: [],
    chats: [],
    bots: [],
    images: [],
  };
  const all = {
    totals: { costUsd: 1.5, turns: 3, inputTokens: 1200, outputTokens: 300 },
    repos: [
      {
        targetId: "C:/work/app",
        targetLabel: "app",
        costUsd: 1.25,
        turns: 2,
        inputTokens: 1000,
        outputTokens: 200,
        lastTs: 1,
        models: ["Grok 4.7 · medium"],
      },
    ],
    chats: [],
    bots: [
      {
        targetId: "bot-1",
        targetLabel: "Research bot",
        costUsd: 0.25,
        turns: 1,
        inputTokens: 200,
        outputTokens: 100,
        lastTs: 2,
        models: ["venice/hy4"],
      },
    ],
    images: [],
  };
  return {
    generatedAt: 3,
    windows: { daily: empty, weekly: empty, monthly: empty, yearly: empty, all, ...overrides },
    chatUsage: {},
    selfBench: {},
  };
}

describe("Spend & Usage Leaderboard reads the host report", () => {
  it("shows the window totals from the host's totals, including tokens", () => {
    const html = leaderboardSectionHtml(hostReport(), "all", "repos");
    expect(html).toContain("$1.50"); // total cost
    expect(html).toContain("1,500"); // input + output tokens
  });

  it("lists the repo rows with their tokens and cost", () => {
    const html = leaderboardSectionHtml(hostReport(), "all", "repos");
    expect(html).toContain("app");
    expect(html).toContain("1,200"); // 1000 + 200 tokens on the repo row
    expect(html).toContain("$1.25");
  });

  it("lists bot rows when the bots category is chosen", () => {
    const html = leaderboardSectionHtml(hostReport(), "all", "bots");
    expect(html).toContain("Research bot");
    expect(html).toContain("300"); // 200 + 100 tokens
    expect(html).toContain("$0.25");
  });

  it("shows the empty state for a window with no spend, without crashing", () => {
    const html = leaderboardSectionHtml(hostReport(), "daily", "repos");
    expect(html).toContain("No recorded activity for this window.");
  });

  it("offers only the categories the host reports, plus benchmarks", () => {
    const html = leaderboardSectionHtml(hostReport(), "all", "repos");
    expect(html).toContain('data-cat="repos"');
    expect(html).toContain('data-cat="chats"');
    expect(html).toContain('data-cat="bots"');
    expect(html).toContain('data-cat="images"');
    expect(html).toContain('data-cat="bench"');
    expect(html).not.toContain('data-cat="models"');
  });
});
