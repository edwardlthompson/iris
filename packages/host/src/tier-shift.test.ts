import { describe, expect, it } from "vitest";
import { insertAfter, shiftTier } from "./tier-shift.js";

describe("insertAfter (the next attempts after a shift)", () => {
  it("puts the new models right after the model that stopped", () => {
    const order = [{ id: "a" }, { id: "b" }, { id: "c" }];
    insertAfter(order, { id: "a" }, [{ id: "x" }, { id: "y" }]);
    expect(order.map((m) => m.id)).toEqual(["a", "x", "y", "b", "c"]);
  });

  it("skips models the order already lists", () => {
    const order = [{ id: "a" }, { id: "b" }];
    insertAfter(order, { id: "a" }, [{ id: "b" }, { id: "x" }]);
    expect(order.map((m) => m.id)).toEqual(["a", "x", "b"]);
  });

  it("returns the same array it changed", () => {
    const order = [{ id: "a" }];
    expect(insertAfter(order, { id: "a" }, [])).toBe(order);
  });
});

const calm = { diffLines: 10, diffFileCount: 1, files: ["a.ts"] };

describe("shiftTier (mid-run escalation and de-escalation)", () => {
  it("escalates one tier when the model failed on its tier", () => {
    const s = shiftTier({ floor: "savings", current: "savings", failuresOnTier: 1, repo: calm });
    expect(s).toMatchObject({ tier: "balanced", move: "up" });
  });

  it("escalates one tier when the pending change is large", () => {
    const s = shiftTier({
      floor: "savings",
      current: "balanced",
      failuresOnTier: 0,
      repo: { diffLines: 500, diffFileCount: 3 },
    });
    expect(s).toMatchObject({ tier: "expensive", move: "up" });
  });

  it("escalates when the change spans more than eight files", () => {
    const s = shiftTier({
      floor: "savings",
      current: "savings",
      failuresOnTier: 0,
      repo: { diffLines: 20, diffFileCount: 9 },
    });
    expect(s.move).toBe("up");
  });

  it("never goes above Expensive", () => {
    const s = shiftTier({ floor: "savings", current: "expensive", failuresOnTier: 2, repo: calm });
    expect(s).toMatchObject({ tier: "expensive", move: "hold" });
  });

  it("steps down one tier when the change is small and the run is above its floor", () => {
    const s = shiftTier({
      floor: "savings",
      current: "expensive",
      failuresOnTier: 0,
      repo: { diffLines: 12, diffFileCount: 1 },
    });
    expect(s).toMatchObject({ tier: "balanced", move: "down" });
  });

  it("never steps below the route's floor", () => {
    const s = shiftTier({ floor: "balanced", current: "balanced", failuresOnTier: 0, repo: calm });
    expect(s).toMatchObject({ tier: "balanced", move: "hold" });
  });

  it("keeps an Expensive floor (never hardcodes savings)", () => {
    const s = shiftTier({
      floor: "expensive",
      current: "expensive",
      failuresOnTier: 0,
      repo: calm,
    });
    expect(s).toMatchObject({ tier: "expensive", move: "hold" });
  });

  it("holds when the change is mid-sized and nothing failed", () => {
    const s = shiftTier({
      floor: "savings",
      current: "balanced",
      failuresOnTier: 0,
      repo: { diffLines: 120, diffFileCount: 4 },
    });
    expect(s).toMatchObject({ tier: "balanced", move: "hold" });
  });
});
