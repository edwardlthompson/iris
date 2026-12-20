import { describe, expect, it } from "vitest";
import { keepGoingLabel, keepGoingMessage } from "../www/goal-model.js";

describe("keep-going toggle on the phone (A-028)", () => {
  it("labels the toggle with the state it will change to", () => {
    expect(keepGoingLabel(false)).toBe("Keep going until checks pass: off (turn on)");
    expect(keepGoingLabel(true)).toBe("Keep going until checks pass: on (turn off)");
    expect(keepGoingLabel(undefined)).toBe("Keep going until checks pass: off (turn on)");
  });

  it("sends the new value as a prefs message, and only a boolean", () => {
    expect(keepGoingMessage(false)).toEqual({ type: "prefs", goal: true });
    expect(keepGoingMessage(true)).toEqual({ type: "prefs", goal: false });
    expect(keepGoingMessage("yes")).toEqual({ type: "prefs", goal: true });
  });
});
