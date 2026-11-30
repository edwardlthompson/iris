import { describe, expect, it } from "vitest";
import { legFilter, pinnedLeg } from "./leg-scope.js";

describe("pinnedLeg", () => {
  it("pins a Manual model pick to the leg of that model", () => {
    expect(pinnedLeg("manual", "antigravity")).toBe("antigravity");
  });

  it("never pins Auto or a preset, whatever leg the phone sent", () => {
    expect(pinnedLeg("auto", "cursor")).toBeUndefined();
    expect(pinnedLeg("savings", "cursor")).toBeUndefined();
    expect(pinnedLeg("max", "antigravity")).toBeUndefined();
  });
});

describe("legFilter", () => {
  it("keeps every model when no leg is pinned", () => {
    const keep = legFilter(undefined);
    expect(keep({ leg: "cursor" })).toBe(true);
    expect(keep({ leg: "antigravity" })).toBe(true);
  });

  it("keeps only the pinned leg's models", () => {
    const keep = legFilter("cursor");
    expect(keep({ leg: "cursor" })).toBe(true);
    expect(keep({ leg: "claude" })).toBe(false);
  });
});
