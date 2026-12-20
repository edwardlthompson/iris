import { describe, expect, it } from "vitest";
import { fastModeLabel, fastModeMessage } from "../www/goal-model.js";

describe("fast model toggle on the phone (A-098)", () => {
  it("shows the state and what tapping does", () => {
    expect(fastModeLabel(true)).toBe("Fast model where one exists: on (turn off)");
    expect(fastModeLabel(false)).toBe("Fast model where one exists: off (turn on)");
    expect(fastModeLabel(undefined)).toBe("Fast model where one exists: off (turn on)");
  });

  it("sends the prefs message that flips the state, and treats anything but true as off", () => {
    expect(fastModeMessage(true)).toEqual({ type: "prefs", fast: false });
    expect(fastModeMessage(false)).toEqual({ type: "prefs", fast: true });
    expect(fastModeMessage(undefined)).toEqual({ type: "prefs", fast: true });
  });
});
