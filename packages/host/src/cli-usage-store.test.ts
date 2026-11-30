import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCliUsageStore, emptyUsageState, recordLegTurn } from "./cli-usage-store.js";

describe("per-leg usage totals", () => {
  it("adds each turn's tokens and cost, and counts turns that reported nothing", () => {
    let state = emptyUsageState();
    state = recordLegTurn(state, "grok", { inputTokens: 100, outputTokens: 20, costUsd: 0.01 }, 1);
    state = recordLegTurn(state, "grok", { inputTokens: 50, outputTokens: 5, totalTokens: 60 }, 2);
    state = recordLegTurn(state, "grok", null, 3);
    expect(state.legs.grok?.usage).toEqual({
      turns: 3,
      inputTokens: 150,
      outputTokens: 25,
      totalTokens: 60 + 120,
      costUsd: 0.01,
      lastAt: 3,
    });
  });

  it("uses input plus output when a CLI reports no total", () => {
    const state = recordLegTurn(
      emptyUsageState(),
      "antigravity",
      { inputTokens: 7, outputTokens: 3 },
      1,
    );
    expect(state.legs.antigravity?.usage.totalTokens).toBe(10);
  });
});

describe("limits", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-usage-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps a spent leg out for an hour, then lets it back in", () => {
    let clock = 1_000;
    const store = createCliUsageStore(join(dir, "usage.json"), () => clock);
    store.limit("cursor", { kind: "exhausted", message: "You hit your weekly limit." });
    expect(store.limitedUntil("cursor")).toEqual({
      kind: "exhausted",
      until: 1_000 + 60 * 60_000,
    });
    clock = 1_000 + 60 * 60_000;
    expect(store.limitedUntil("cursor")).toBeNull();
  });

  it("keeps a rate-limited leg out for two minutes", () => {
    let clock = 0;
    const store = createCliUsageStore(join(dir, "usage.json"), () => clock);
    store.limit("grok", { kind: "rate", message: "rate limit exceeded" });
    clock = 119_000;
    expect(store.limitedUntil("grok")?.kind).toBe("rate");
    clock = 120_000;
    expect(store.limitedUntil("grok")).toBeNull();
  });

  it("clears a limit by hand, and leaves other legs alone", () => {
    const store = createCliUsageStore(join(dir, "usage.json"), () => 0);
    store.limit("cursor", { kind: "exhausted", message: "x" });
    store.limit("grok", { kind: "exhausted", message: "y" });
    store.clearLimit("cursor");
    expect(store.limitedUntil("cursor")).toBeNull();
    expect(store.limitedUntil("grok")).not.toBeNull();
  });
});

describe("turns in a 5-hour and a 7-day window", () => {
  it("reads what each leg ran in a window, and forgets turns older than a week", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-usage-window-"));
    try {
      let clock = 1_000_000_000;
      const store = createCliUsageStore(join(dir, "usage.json"), () => clock);
      store.recordTurn("grok", { inputTokens: 40, outputTokens: 2 });
      clock += 6 * 60 * 60_000;
      store.recordTurn("grok", { inputTokens: 10, outputTokens: 1, costUsd: 0.01 });
      store.recordTurn("cursor", null);
      expect(store.windowTotals("grok", clock - 5 * 60 * 60_000)).toEqual({
        turns: 1,
        tokens: 11,
        costUsd: 0.01,
      });
      expect(store.windowTotals("grok", clock - 7 * 24 * 60 * 60_000)).toMatchObject({
        turns: 2,
        tokens: 53,
      });
      clock += 8 * 24 * 60 * 60_000;
      store.recordTurn("grok", null);
      expect(store.windowTotals("grok", clock - 7 * 24 * 60 * 60_000).turns).toBe(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the usage file", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-usage-file-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps totals and limits across a restart", () => {
    const file = join(dir, "cli-usage.json");
    const first = createCliUsageStore(file, () => 5);
    first.recordTurn("antigravity", { inputTokens: 10, outputTokens: 2 });
    first.limit("grok", { kind: "exhausted", message: "You hit your weekly limit." });

    const second = createCliUsageStore(file, () => 6);
    expect(second.totals("antigravity")?.totalTokens).toBe(12);
    expect(second.limitedUntil("grok")?.kind).toBe("exhausted");
  });

  it("starts empty when the file is damaged", () => {
    const file = join(dir, "cli-usage.json");
    writeFileSync(file, "{not json", "utf8");
    const store = createCliUsageStore(file, () => 0);
    expect(store.totals("cursor")).toBeNull();
    expect(store.limitedUntil("cursor")).toBeNull();
  });
});
