import { describe, expect, it } from "vitest";
import {
  GUARDIAN_RULES,
  atOrRicherThan,
  codingFloorApplies,
  dropLocalForFloor,
  isEditRun,
  notCheaperThan,
  strictEditRungsOn,
} from "./pool-guard-intent.js";

const long = "x ".repeat(700);

describe("isEditRun", () => {
  it("is true for a brief that asks for changes", () => {
    expect(isEditRun("Fix the crash in DesktopApp.kt and run the tests.")).toBe(true);
  });

  it("is false for a question about the code", () => {
    expect(isEditRun("What does DesktopApp.kt do with the vault?")).toBe(false);
  });
});

describe("codingFloorApplies (keeps the local rung off long edit runs)", () => {
  it("applies to a long multi-step edit brief", () => {
    expect(
      codingFloorApplies(`INCREMENT A: add the test.\nINCREMENT B: fix the code.\n${long}`),
    ).toBe(true);
  });

  it("applies to any long edit brief", () => {
    expect(codingFloorApplies(`Edit DesktopApp.kt to fix the crash. ${long}`)).toBe(true);
  });

  it("does not apply to a short single edit", () => {
    expect(codingFloorApplies("Fix the typo in README.md.")).toBe(false);
  });

  it("does not apply to a long read-only brief", () => {
    expect(codingFloorApplies(`Explain how the vault works. ${long}`)).toBe(false);
  });
});

describe("notCheaperThan (fallbacks never move down to a cheaper rung)", () => {
  it("keeps the picked rung and the ones above it, and drops the cheaper ones", () => {
    expect(notCheaperThan(["r0", "r1", "r2", "r3"], 2)).toEqual(["r2", "r3"]);
  });

  it("keeps everything when the pick is the cheapest rung", () => {
    expect(notCheaperThan(["r0", "r1"], 0)).toEqual(["r0", "r1"]);
  });
});

describe("dropLocalForFloor (the local rung stays off long edit briefs when the floor is on)", () => {
  const models = [
    { id: "qwen", leg: "ollama" },
    { id: "pool-model", leg: "pool" },
  ];

  it("drops the local leg for a long edit brief when the floor is on", () => {
    expect(dropLocalForFloor(models, `Fix the parser. ${long}`, true).map((m) => m.id)).toEqual([
      "pool-model",
    ]);
  });

  it("keeps every model when the floor is off, even for a long edit brief", () => {
    expect(dropLocalForFloor(models, `Fix the parser. ${long}`, false)).toHaveLength(2);
  });

  it("keeps every model for a short edit or a long read-only brief", () => {
    expect(dropLocalForFloor(models, "Fix the typo.", true)).toHaveLength(2);
    expect(dropLocalForFloor(models, `Explain the vault. ${long}`, true)).toHaveLength(2);
  });
});

describe("atOrRicherThan (an edit run never falls back to a cheaper level)", () => {
  const rank = (level: string): number =>
    ({ expensive: 0, balanced: 1, savings: 2, free: 3 })[level] ?? 9;

  it("keeps the start level and the richer ones, and drops the cheaper ones", () => {
    const levels = [
      { level: "savings" },
      { level: "expensive" },
      { level: "balanced" },
      { level: "free" },
    ];
    expect(atOrRicherThan(levels, "balanced", rank).map((m) => m.level)).toEqual([
      "expensive",
      "balanced",
    ]);
  });
});

describe("strictEditRungsOn (the no-cheaper-fallback rule is opt-in)", () => {
  it("is off when the variable is unset, so a failed higher rung can fall back to the free local model", () => {
    expect(strictEditRungsOn({})).toBe(false);
  });

  it("is off for any value other than 1", () => {
    expect(strictEditRungsOn({ IRIS_EDIT_NO_CHEAPER_FALLBACK: "0" })).toBe(false);
    expect(strictEditRungsOn({ IRIS_EDIT_NO_CHEAPER_FALLBACK: "true" })).toBe(false);
  });

  it("is on only when the variable is 1", () => {
    expect(strictEditRungsOn({ IRIS_EDIT_NO_CHEAPER_FALLBACK: "1" })).toBe(true);
  });
});

describe("GUARDIAN_RULES (the worker's operating contract)", () => {
  it("states the rules the guardian enforces", () => {
    expect(GUARDIAN_RULES).toMatch(/edit_file/);
    expect(GUARDIAN_RULES).toMatch(/BUILD_PLAN/);
    expect(GUARDIAN_RULES).toMatch(/exact/i);
    expect(GUARDIAN_RULES).toMatch(/delete/i);
    expect(GUARDIAN_RULES).toMatch(/never claim/i);
  });
});
