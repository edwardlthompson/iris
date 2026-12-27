import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetAaTableCache } from "./aa-table.js";
import { aaPriceOf } from "./aa-tier.js";
import { estimateTurnCostUsd } from "./cost-estimate.js";
import { PROVIDER_PRICES, providerPriceOf, ratesAt } from "./provider-prices.js";

// AA rows from the snapshot of 2026-12-24, kept here so these tests do not move with the daily snapshot.
const AA_ROWS = [
  { name: "Anthropic: Claude Haiku 5.5", cost: 0.5, score: 33.9 },
  { name: "Anthropic: Claude Sonnet 5.5", cost: 10, score: 52.8 },
  { name: "Anthropic: Claude Opus 5.5", cost: 20, score: 53.2 },
  { name: "Anthropic: Claude Fable 5.2", cost: 40, score: 54.2 },
  { name: "OpenAI: GPT-6.2 Astra", cost: 40, score: 54.8 },
  { name: "OpenAI: GPT-6.2 Sol", cost: 10, score: 52.2 },
  { name: "OpenAI: GPT-5.3-Codex", cost: 14, score: 53 },
  { name: "Google: Gemini 4 Neon", cost: 15, score: 54 },
  { name: "Google: Gemini 4 Carbon", cost: 20, score: 52.9 },
  { name: "Google: Gemini 3.8 Flash", cost: 3.75, score: 15.5 },
  { name: "OpenAI: gpt-oss-120b", cost: 0.6, score: 14.4 },
  { name: "SpaceXSI: Grok 4.7", cost: 6, score: 27.3 },
  { name: "Meta: Muse Wonder", cost: 20, score: 39.9 },
  { name: "Meta: Muse Spark 1.3", cost: 4.25, score: 24.4 },
  { name: "Meta: Muse Spark 1.2", cost: 4.25, score: 7.1 },
  { name: "Meta: Muse Spark 1.1", cost: 4.25, score: 6.1 },
  { name: "Meta: Muse Ember", cost: 0.5, score: 31.3 },
];

const fixtureDir = mkdtempSync(path.join(tmpdir(), "iris-provider-prices-"));
const savedSnapshotEnv = process.env.IRIS_LADDER_SNAPSHOT;

beforeAll(() => {
  const file = path.join(fixtureDir, "ladder-snapshot.json");
  writeFileSync(file, JSON.stringify({ savedAt: Date.now(), aaCoding: AA_ROWS }), "utf8");
  process.env.IRIS_LADDER_SNAPSHOT = file;
  resetAaTableCache();
});

afterAll(() => {
  if (savedSnapshotEnv === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
  else process.env.IRIS_LADDER_SNAPSHOT = savedSnapshotEnv;
  resetAaTableCache();
  rmSync(fixtureDir, { recursive: true, force: true });
});

const NOW = new Date("2026-12-25T12:00:00Z");

describe("provider list prices", () => {
  it("reads Claude Opus 5.5 at $4 input, $0.20 cache read and $20 output per million", () => {
    const price = providerPriceOf({ id: "claude:opus-5.5", label: "Claude Opus 5.5" });
    expect(price && ratesAt(price, 0, NOW)).toEqual({ input: 4, cachedInput: 0.2, output: 20 });
  });

  it("charges Claude Haiku 5.5 the long rates only above 100,000 prompt tokens", () => {
    const price = providerPriceOf({ id: "claude:haiku-5.5", label: "Claude Haiku 5.5" });
    expect(price).toBeDefined();
    if (!price) return;
    expect(ratesAt(price, 100_000, NOW)).toEqual({ input: 0.1, cachedInput: 0.01, output: 0.5 });
    expect(ratesAt(price, 100_001, NOW)).toEqual({ input: 0.5, cachedInput: 0.05, output: 2.5 });
  });

  it("charges GPT-6.3 Astra the long rates above 272,000 input tokens", () => {
    const price = providerPriceOf({
      id: "codex:gpt-6.3-astra",
      label: "OpenAI Codex · GPT-6.3 Astra",
      pickerLabel: "GPT-6.3 Astra",
    });
    expect(price).toBeDefined();
    if (!price) return;
    expect(ratesAt(price, 272_000, NOW).output).toBe(40);
    expect(ratesAt(price, 272_001, NOW).output).toBe(60);
  });

  it("charges Grok 4.7 the long rates from 200,000 prompt tokens", () => {
    const price = providerPriceOf({
      id: "grok-4.7:high",
      label: "Grok 4.7 · high",
      pickerLabel: "Grok 4.7",
    });
    expect(price).toBeDefined();
    if (!price) return;
    expect(ratesAt(price, 199_999, NOW).input).toBe(2);
    expect(ratesAt(price, 200_000, NOW).input).toBe(4);
  });

  it("charges Muse Ember 1.0 the long rates above 200,000 tokens", () => {
    const price = providerPriceOf({
      id: "muse:ember-1.0",
      label: "Muse Code · Muse Ember",
      pickerLabel: "Muse Ember 1.0",
    });
    expect(price).toBeDefined();
    if (!price) return;
    expect(ratesAt(price, 200_000, NOW).output).toBe(0.5);
    expect(ratesAt(price, 200_001, NOW).output).toBe(1.5);
  });

  it("moves Gemini 3.8 Flash to its 2027 rates on 1 January 2027", () => {
    const price = providerPriceOf({
      id: "ag:flash",
      label: "Antigravity · Gemini Flash",
      pickerLabel: "Gemini 3.8 Flash",
    });
    expect(price).toBeDefined();
    if (!price) return;
    expect(ratesAt(price, 0, new Date("2026-12-31T23:59:59Z")).output).toBe(3.75);
    expect(ratesAt(price, 0, new Date("2027-01-01T00:00:00Z")).output).toBe(7.5);
  });

  it("has no provider price for a model the providers do not publish", () => {
    expect(providerPriceOf({ id: "muse:wonder-full", label: "Muse Wonder Full" })).toBeUndefined();
    expect(providerPriceOf({ id: "venice/qwen", label: "Qwen 3.8 27B" })).toBeUndefined();
    expect(providerPriceOf({ id: "grok-4.7-fast", label: "Grok 4.7 Fast" })).toBeUndefined();
  });

  it("agrees with the AA output price wherever AA lists the model", () => {
    let checked = 0;
    for (const price of PROVIDER_PRICES) {
      const aa = aaPriceOf({ id: "", label: price.name });
      if (aa === undefined) continue;
      checked += 1;
      expect(ratesAt(price, 0, NOW).output, price.name).toBe(aa);
    }
    expect(checked).toBeGreaterThanOrEqual(10);
  });
});

describe("the cost estimate uses the provider's rates", () => {
  it("prices a million Opus 5.5 input tokens at $4", () => {
    expect(
      estimateTurnCostUsd({ model: "claude-opus-5-5", inputTokens: 1_000_000, outputTokens: 0 }),
    ).toBeCloseTo(4, 6);
  });

  it("prices a 200,000-token Haiku 5.5 prompt at the long rates", () => {
    // 200,000 input tokens at $0.50 and 1,000 output tokens at $2.50, per million.
    const usd = estimateTurnCostUsd({
      model: "claude-haiku-5-5",
      inputTokens: 200_000,
      outputTokens: 1_000,
    });
    expect(usd).toBeCloseTo(0.1 + 0.0025, 6);
  });

  it("prices cache reads at the provider's cached rate", () => {
    const usd = estimateTurnCostUsd({
      model: "claude-opus-5-5",
      inputTokens: 1_000_000,
      outputTokens: 0,
      cacheReadTokens: 1_000_000,
    });
    expect(usd).toBeCloseTo(0.2, 6);
  });
});
