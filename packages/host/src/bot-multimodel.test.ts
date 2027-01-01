import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  botSpendThisMonth,
  filterLocalModels,
  isBotOverCap,
  pickAlternateModel,
  pickCrossFamilyReviewer,
  recordBotSpend,
  runModelBakeoff,
  screenThenWrite,
} from "./bot-multimodel.js";

describe("bot-multimodel (Phase 7.1-7.6)", () => {
  it("filters local models and picks cross-family alternates", () => {
    const avail = [
      "venice/claude-sonnet-4",
      "ollama/qwen3:8b",
      "venice/gpt-4o",
      "lm_studio/llama3",
    ];
    expect(filterLocalModels(avail)).toEqual(["ollama/qwen3:8b", "lm_studio/llama3"]);
    expect(pickAlternateModel("venice/claude-sonnet-4", avail)).toBe("ollama/qwen3:8b");
    expect(
      pickCrossFamilyReviewer("venice/claude-sonnet-4", ["venice/claude-opus-4", "venice/gpt-4o"]),
    ).toBe("venice/gpt-4o");
  });

  it("enforces per-bot monthly spend caps", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-spend-"));
    const prev = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      expect(botSpendThisMonth("b1")).toBe(0);
      recordBotSpend("b1", 1.25);
      expect(isBotOverCap({ id: "b1", monthlyCapUsd: 2 })).toBe(false);
      recordBotSpend("b1", 1.0);
      expect(isBotOverCap({ id: "b1", monthlyCapUsd: 2 })).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs parallel bake-offs and cheap-screen-then-strong-write", async () => {
    const bake = await runModelBakeoff("Hi", ["m1", "m2"], async (m) => ({
      text: `from ${m}`,
      costUsd: 0.01,
    }));
    expect(bake).toHaveLength(2);
    expect(bake[0]?.ok).toBe(true);

    const piped = await screenThenWrite("Explain X", "cheap", "strong", async (m, p) => ({
      text: `${m}:${p.slice(0, 12)}`,
      costUsd: m === "cheap" ? 0.001 : 0.02,
    }));
    expect(piped.totalCostUsd).toBeCloseTo(0.021);
    expect(piped.final.startsWith("strong:")).toBe(true);
  });
});
