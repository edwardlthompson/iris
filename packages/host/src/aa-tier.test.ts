import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAaTableCache } from "./aa-table.js";
import { aaPriceOf, bandForOutputPrice, tierForModel } from "./aa-tier.js";

// The AA prices these tests rely on come from a fixture, so they do not move when the daily snapshot does.
const fixtureDir = mkdtempSync(path.join(tmpdir(), "iris-aa-tier-"));
const savedSnapshotEnv = process.env.IRIS_LADDER_SNAPSHOT;

beforeAll(() => {
  const file = path.join(fixtureDir, "ladder-snapshot.json");
  writeFileSync(
    file,
    JSON.stringify({
      savedAt: Date.now(),
      aaCoding: [
        { name: "Anthropic: Claude Sonnet 5.5", cost: 10, score: 61 },
        { name: "Claude Opus 5.5", cost: 20, score: 63 },
        { name: "Grok 4.7", cost: 6, score: 55 },
        { name: "DeepSeek V4 Pro", cost: 3.96, score: 50 },
      ],
    }),
    "utf8",
  );
  process.env.IRIS_LADDER_SNAPSHOT = file;
  resetAaTableCache();
});

afterAll(() => {
  if (savedSnapshotEnv === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = savedSnapshotEnv;
  resetAaTableCache();
  rmSync(fixtureDir, { recursive: true, force: true });
});

describe("bandForOutputPrice", () => {
  it("bands by AA output price: Expensive from $5, Balanced from $1.50, Savings below", () => {
    expect(bandForOutputPrice(5)).toBe("expensive");
    expect(bandForOutputPrice(4.99)).toBe("balanced");
    expect(bandForOutputPrice(3.5)).toBe("balanced");
    expect(bandForOutputPrice(3.49)).toBe("balanced");
    expect(bandForOutputPrice(1.5)).toBe("balanced");
    expect(bandForOutputPrice(1.49)).toBe("savings");
    expect(bandForOutputPrice(0)).toBe("savings");
  });
});

describe("AA price table", () => {
  it("finds each AA name under its own key, so an AA name finds its own price", () => {
    for (const name of ["Anthropic: Claude Sonnet 5.5", "Grok 4.7", "DeepSeek V4 Pro"]) {
      expect(aaPriceOf({ id: "x", label: name })).toBeDefined();
    }
  });

  it("holds the price the snapshot gives for Claude Sonnet 5.5", () => {
    expect(aaPriceOf({ id: "claude:sonnet-5.5", label: "Claude Sonnet 5.5" })).toBe(10);
  });
});

describe("tierForModel", () => {
  it("tiers a priced model by its AA price, not by CursorBench", () => {
    // Sonnet 5.5 is priced $10/M on AA, so it sits in the top band; the old CursorBench level said balanced.
    expect(tierForModel({ id: "claude:sonnet-5.5", label: "Claude Sonnet 5.5" })).toBe("expensive");
  });

  it("drops an effort suffix before it looks up the price", () => {
    expect(
      tierForModel({ id: "ag:opus-5.5-high", label: "Antigravity · Claude Opus 5.5 High" }),
    ).toBe("expensive");
  });

  it("does not read the effort word for an unpriced model: the name decides", () => {
    const mystery = (effort: string) => ({
      id: `pool:venice/mystery:${effort}`,
      label: `Venice · Mystery · ${effort}`,
    });
    for (const effort of ["low", "medium", "high", "xhigh", "max"]) {
      expect(tierForModel(mystery(effort))).toBe("balanced");
    }
  });

  it("prices Grok 4.7 by its AA price, which is the same for every effort", () => {
    // AA lists Grok 4.7 at $6/M, so each effort row is in the top band; the effort picks among them (model-ladder).
    expect(tierForModel({ id: "grok-4.7:low", label: "Grok 4.7 · low" })).toBe("expensive");
    expect(tierForModel({ id: "grok-4.7:xhigh", label: "Grok 4.7 · xhigh" })).toBe("expensive");
  });

  it("tiers an unpriced model by its name, so Haiku max stays Savings", () => {
    expect(tierForModel({ id: "pool:venice/mystery-flash", label: "Venice · Mystery Flash" })).toBe(
      "savings",
    );
    expect(tierForModel({ id: "pool:venice/haiku-5-5", label: "Venice · Haiku 5.5 · max" })).toBe(
      "savings",
    );
    expect(tierForModel({ id: "pool:venice/mystery-opus", label: "Venice · Mystery Opus" })).toBe(
      "balanced",
    );
    // "Pro" in a name is not Expensive: DeepSeek V4 Pro is $3.96 on AA, so it sits in Balanced.
    expect(
      tierForModel({ id: "pool:venice/deepseek-v4-pro", label: "Venice · DeepSeek V4 Pro" }),
    ).toBe("balanced");
    expect(tierForModel({ id: "pool:venice/mystery", label: "Venice · Mystery" })).toBe("balanced");
  });

  it("never reads a CursorBench value: an unpriced model has no price", () => {
    expect(aaPriceOf({ id: "pool:venice/mystery", label: "Venice · Mystery" })).toBeUndefined();
  });
});
