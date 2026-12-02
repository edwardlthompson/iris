import { describe, expect, it } from "vitest";
import { nextPreset, planEscalation, type LastRun } from "./escalate.js";

const run = (over: Partial<LastRun> = {}): LastRun => ({
  text: "Fix the failing test",
  preset: "balanced",
  escalated: false,
  ...over,
});

describe("nextPreset", () => {
  it("steps up one preset at a time", () => {
    expect(nextPreset("savings")).toBe("balanced");
    expect(nextPreset("balanced")).toBe("performance");
    expect(nextPreset("performance")).toBe("max");
  });
  it("has nothing above Max, and nothing for a manual pick or an unknown preset", () => {
    expect(nextPreset("max")).toBeNull();
    expect(nextPreset("manual")).toBeNull();
    expect(nextPreset(null)).toBeNull();
    expect(nextPreset("bogus")).toBeNull();
  });
});

describe("planEscalation", () => {
  it("re-runs the same words on the next preset and says so once", () => {
    const plan = planEscalation(run(), false);
    expect(plan).toEqual({
      kind: "run",
      text: "Fix the failing test",
      preset: "performance",
      note: "Running again on a stronger model: Performance preset, after Balanced.",
    });
  });
  it("refuses while a run is still going", () => {
    expect(planEscalation(run(), true)).toMatchObject({ kind: "none", reason: "running" });
  });
  it("refuses when there is no earlier prompt", () => {
    expect(planEscalation(null, false)).toMatchObject({ kind: "none", reason: "no_prompt" });
  });
  it("refuses a second escalation of the same prompt: once only", () => {
    expect(planEscalation(run({ escalated: true }), false)).toMatchObject({
      kind: "none",
      reason: "already_escalated",
    });
  });
  it("refuses at Max and for a manual pick", () => {
    expect(planEscalation(run({ preset: "max" }), false)).toMatchObject({
      kind: "none",
      reason: "top",
    });
    expect(planEscalation(run({ preset: "manual" }), false)).toMatchObject({
      kind: "none",
      reason: "top",
    });
  });
});
