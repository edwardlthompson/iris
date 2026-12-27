import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOURCE_ORDER,
  KNOWN_SOURCE_IDS,
  manualSourceOrderFrom,
  orderSources,
  parseSourceOrder,
  sourceOf,
} from "./route-source.js";

describe("route-source (S90-01)", () => {
  it("resolves pool models by vendor, CLI legs by leg, and unknown vendors to pool", () => {
    expect(
      sourceOf({ id: "pool:venice/gemini-3-flash", leg: "pool", label: "Gemini 3 Flash" }),
    ).toBe("vendor:google");
    expect(sourceOf({ id: "pool:openrouter/google/gemini-2.5-pro", leg: "pool" })).toBe(
      "vendor:google",
    );
    expect(sourceOf({ id: "claude:sonnet-5.5", leg: "claude", label: "Claude Sonnet 5.5" })).toBe(
      "leg:claude",
    );
    expect(sourceOf({ id: "pool:venice/qwen-3-6-plus", leg: "pool" })).toBe("vendor:alibaba");
    expect(sourceOf({ id: "pool:venice/mystery-99", leg: "pool", label: "Mystery 99" })).toBe(
      "pool",
    );
    expect(sourceOf({ id: "ollama:qwen3.6:27b", leg: "ollama" })).toBe("leg:ollama");
    expect(sourceOf({ id: "pool:custom/foo", leg: "pool", vendor: "deepseek" })).toBe(
      "vendor:deepseek",
    );
  });

  it("keeps DEFAULT_SOURCE_ORDER frozen and matching today's leg order", () => {
    expect(Object.isFrozen(DEFAULT_SOURCE_ORDER)).toBe(true);
    expect(DEFAULT_SOURCE_ORDER).toEqual([
      "leg:claude",
      "leg:cursor",
      "leg:antigravity",
      "leg:grok",
      "leg:codex",
      "pool",
      "leg:ollama",
    ]);
    expect(KNOWN_SOURCE_IDS).toContain("vendor:google");
    expect(KNOWN_SOURCE_IDS).toContain("pool");
  });

  it("groups candidates by requested source order, preserves within-group order, and appends omitted sources", () => {
    const candidates = [
      { id: "claude:haiku", leg: "claude", label: "Haiku" },
      { id: "pool:venice/gemini-a", leg: "pool", label: "Gemini A" },
      { id: "pool:venice/mystery", leg: "pool", label: "Mystery" },
      { id: "ollama:local", leg: "ollama", label: "Local" },
      { id: "pool:venice/gemini-b", leg: "pool", label: "Gemini B" },
      { id: "grok-4.7:low", leg: "cursor", label: "Cursor Grok" },
    ];
    const ordered = orderSources(["vendor:google", "leg:claude", "pool", "leg:ollama"], candidates);
    expect(ordered.map((m) => m.id)).toEqual([
      "pool:venice/gemini-a",
      "pool:venice/gemini-b",
      "claude:haiku",
      "pool:venice/mystery",
      "ollama:local",
      "grok-4.7:low",
    ]);
  });

  it("drops unknown source ids and falls back to DEFAULT_SOURCE_ORDER when empty", () => {
    expect(parseSourceOrder(["vendor:google", "bogus:x", "vendor:google"])).toEqual([
      "vendor:google",
    ]);
    expect(parseSourceOrder([])).toEqual([...DEFAULT_SOURCE_ORDER]);
    expect(parseSourceOrder(["bogus:only"])).toEqual([...DEFAULT_SOURCE_ORDER]);
    expect(parseSourceOrder(undefined)).toEqual([...DEFAULT_SOURCE_ORDER]);
  });

  it("manualSourceOrderFrom respects legOrderAuto true/false/undefined", () => {
    expect(
      manualSourceOrderFrom({
        legOrderAuto: false,
        legOrder: ["leg:antigravity", "leg:claude", "pool"],
      }),
    ).toEqual(["leg:antigravity", "leg:claude", "pool"]);
    expect(manualSourceOrderFrom({ legOrderAuto: false })).toEqual([...DEFAULT_SOURCE_ORDER]);
    expect(
      manualSourceOrderFrom({
        legOrderAuto: true,
        legOrder: ["leg:antigravity", "pool"],
      }),
    ).toBeUndefined();
    expect(
      manualSourceOrderFrom({
        legOrder: ["leg:antigravity", "pool"],
      }),
    ).toEqual(["leg:antigravity", "pool"]);
    expect(
      manualSourceOrderFrom({
        legOrder: [...DEFAULT_SOURCE_ORDER],
      }),
    ).toBeUndefined();
  });
});
