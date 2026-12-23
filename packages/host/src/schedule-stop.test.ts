import { describe, expect, it } from "vitest";
import { scheduledStopMessage } from "./schedule-stop.js";

// A bot turn can come back with text and still have stopped before the work was done. The scheduler must record that
// as a failure, not as a success, so the schedule's failure count and the owner's view tell the truth.
describe("scheduledStopMessage", () => {
  it("reports a guard stop even though it came back with text", () => {
    const text = "Stopped: local context compaction failed to shrink the prompt twice in a row.";
    expect(scheduledStopMessage({ stopReason: "guardian_stop", text })).toBe(text);
  });

  it("reports a run that hit the step limit, and keeps the summary the model wrote", () => {
    const msg = scheduledStopMessage({
      stopReason: "max_steps",
      text: "## Summary of Changes\nHalfway through the sweep.",
    });
    expect(msg).toContain("max_steps");
    expect(msg).toContain("Summary of Changes");
  });

  it("reports a timeout with no reply text", () => {
    expect(scheduledStopMessage({ stopReason: "timeout", text: "" })).toContain("timeout");
  });

  it("does not report a finished reply as a stop", () => {
    expect(scheduledStopMessage({ stopReason: "end_turn", text: "Done." })).toBeUndefined();
  });

  it("does not treat a finished reply that starts with Stopped: as a failure", () => {
    // Only the structured stop reason decides, as it does for the climb to the next model (see pool-climb-handoff.ts).
    expect(
      scheduledStopMessage({
        stopReason: "end_turn",
        text: "Stopped: nothing new since yesterday.",
      }),
    ).toBeUndefined();
  });

  it("does not report a cancel by the owner as a failure", () => {
    expect(scheduledStopMessage({ stopReason: "cancelled", text: "" })).toBeUndefined();
  });
});
