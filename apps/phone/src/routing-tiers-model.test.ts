import { describe, expect, it } from "vitest";
import { cleanDisabledTiers, tierChecklist, toggleTier } from "../www/routing-tiers-model.js";

describe("routing tier checklist", () => {
  it("starts with all four tiers on", () => {
    expect(tierChecklist([]).map((t) => t.on)).toEqual([true, true, true, true]);
  });

  it("switches Max off and back on", () => {
    const off = toggleTier([], "max");
    expect(off).toEqual(["max"]);
    expect(tierChecklist(off).find((t) => t.id === "max")?.on).toBe(false);
    expect(toggleTier(off, "max")).toEqual([]);
  });

  it("will not switch off the last tier that is on", () => {
    const three = ["savings", "balanced", "performance"];
    expect(toggleTier(three, "max")).toEqual(three);
    const last = tierChecklist(three).find((t) => t.id === "max");
    expect(last).toMatchObject({ on: true, last: true });
  });

  it("drops unknown names and an all-off list", () => {
    expect(cleanDisabledTiers(["max", "bogus"])).toEqual(["max"]);
    expect(cleanDisabledTiers(["savings", "balanced", "performance", "max"])).toEqual([]);
    expect(cleanDisabledTiers(undefined)).toEqual([]);
  });
});
