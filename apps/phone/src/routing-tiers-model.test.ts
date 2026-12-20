import { describe, expect, it } from "vitest";
import {
  cleanDisabledTiers,
  tierChecklist,
  tierId,
  toggleTier,
} from "../www/routing-tiers-model.js";

describe("routing tier checklist", () => {
  it("starts with all four tiers on", () => {
    expect(tierChecklist([]).map((t) => t.on)).toEqual([true, true, true, true]);
  });

  it("switches Expensive off and back on", () => {
    const off = toggleTier([], "expensive");
    expect(off).toEqual(["expensive"]);
    expect(tierChecklist(off).find((t) => t.id === "expensive")?.on).toBe(false);
    expect(toggleTier(off, "expensive")).toEqual([]);
  });

  it("will not switch off the last tier that is on", () => {
    const three = ["free", "savings", "balanced"];
    expect(toggleTier(three, "expensive")).toEqual(three);
    const last = tierChecklist(three).find((t) => t.id === "expensive");
    expect(last).toMatchObject({ on: true, last: true });
  });

  it("drops unknown names and an all-off list", () => {
    expect(cleanDisabledTiers(["expensive", "bogus"])).toEqual(["expensive"]);
    expect(cleanDisabledTiers(["free", "savings", "balanced", "expensive"])).toEqual([]);
    expect(cleanDisabledTiers(undefined)).toEqual([]);
  });

  it("maps the pre-collapse names: performance is Balanced, max is Expensive", () => {
    expect(tierId("performance")).toBe("balanced");
    expect(tierId("max")).toBe("expensive");
    expect(tierId("savings")).toBe("savings");
    expect(cleanDisabledTiers(["max", "performance"])).toEqual(["balanced", "expensive"]);
  });
});
