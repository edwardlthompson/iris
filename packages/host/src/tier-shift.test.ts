import { describe, expect, it } from "vitest";
import { insertAfter, shiftTier, snapTier } from "./tier-shift.js";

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

import { shiftRung } from "./tier-shift.js";

describe("shiftRung (mid-run move one rung, not one band)", () => {
  const rungCount = 6;
  it("escalates one rung when the model failed on its rung", () => {
    const s = shiftRung({
      floor: 1,
      current: 1,
      top: rungCount - 1,
      failuresOnTier: 1,
      repo: calm,
    });
    expect(s).toMatchObject({ index: 2, move: "up" });
  });

  it("escalates one rung when the pending change is large", () => {
    const s = shiftRung({
      floor: 0,
      current: 3,
      top: rungCount - 1,
      failuresOnTier: 0,
      repo: { diffLines: 500, diffFileCount: 3 },
    });
    expect(s).toMatchObject({ index: 4, move: "up" });
  });

  it("holds at the top rung", () => {
    const s = shiftRung({ floor: 0, current: 5, top: 5, failuresOnTier: 2, repo: calm });
    expect(s).toMatchObject({ index: 5, move: "hold" });
  });

  it("steps down one rung when the change is small and the run is above its floor", () => {
    const s = shiftRung({
      floor: 0,
      current: 4,
      top: 5,
      failuresOnTier: 0,
      repo: { diffLines: 12, diffFileCount: 1 },
    });
    expect(s).toMatchObject({ index: 3, move: "down" });
  });

  it("never steps below the route's floor rung", () => {
    const s = shiftRung({ floor: 2, current: 2, top: 5, failuresOnTier: 0, repo: calm });
    expect(s).toMatchObject({ index: 2, move: "hold" });
  });

  it("holds on an empty ladder", () => {
    const s = shiftRung({ floor: 0, current: 0, top: -1, failuresOnTier: 1, repo: calm });
    expect(s).toMatchObject({ index: 0, move: "hold" });
  });
});

describe("source-order preservation in snapTier and insertAfter (S90-05)", () => {
  it("never lands snapTier on a disabled tier", () => {
    expect(snapTier("balanced", ["balanced", "savings"])).toBe("free");
    expect(snapTier("free", ["free", "savings"])).toBe("balanced");
    expect(snapTier("expensive", ["expensive"])).toBe("balanced");
  });

  it("escalates within source 2 before moving to source 3 when preserveSource is set", () => {
    const order = [
      { id: "pool:venice/gemini-lite", leg: "pool", label: "Gemini Lite" },
      { id: "claude:haiku-5.5", leg: "claude", label: "Haiku" },
      { id: "ollama:qwen", leg: "ollama", label: "Qwen Local" },
    ];
    insertAfter(
      order,
      order[1]!,
      [
        { id: "claude:sonnet-5.5", leg: "claude", label: "Sonnet" },
        { id: "pool:venice/gemini-pro", leg: "pool", label: "Gemini Pro" },
        { id: "ollama:qwen-big", leg: "ollama", label: "Qwen Big" },
      ],
      { preserveSource: true },
    );
    expect(order.map((m) => m.id)).toEqual([
      "pool:venice/gemini-lite",
      "pool:venice/gemini-pro",
      "claude:haiku-5.5",
      "claude:sonnet-5.5",
      "ollama:qwen",
      "ollama:qwen-big",
    ]);
  });
});
