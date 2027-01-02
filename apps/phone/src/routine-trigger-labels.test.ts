import { describe, expect, it } from "vitest";
import { routineLastRunText, routineTriggerText } from "../www/bots-tab-form.js";

describe("routine trigger labels (STR-07)", () => {
  it("names a chained routine's trigger, with the routine it follows", () => {
    expect(routineTriggerText({ trigger: { kind: "chain", routineId: "r42" } })).toBe(
      "🔗 After routine r42 finishes",
    );
  });

  it("names a tracker routine's source and its filter", () => {
    expect(
      routineTriggerText({ trigger: { kind: "tracker", source: "jira", contains: "urgent" } }),
    ).toBe("🎫 Tracker (jira): urgent");
    expect(routineTriggerText({ trigger: { kind: "tracker", source: "linear" } })).toBe(
      "🎫 Tracker (linear)",
    );
  });

  it("says in the run log what started the run, so a chained run is not taken for a schedule", () => {
    const chained = routineLastRunText({
      runs: [{ at: 1_700_000_000_000, trigger: "chain", outcome: "ran", detail: "" }],
    });
    expect(chained).toContain("(chained from another routine)");
    const scheduled = routineLastRunText({
      runs: [{ at: 1_700_000_000_000, trigger: "schedule", outcome: "ran", detail: "" }],
    });
    expect(scheduled).toContain("(on schedule)");
  });

  it("leaves the trigger out of the run log when the trigger is not known", () => {
    const text = routineLastRunText({
      runs: [{ at: 1_700_000_000_000, trigger: "mystery", outcome: "ran", detail: "" }],
    });
    expect(text).not.toMatch(/\(/);
  });
});
