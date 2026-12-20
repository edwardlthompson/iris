import { describe, expect, it } from "vitest";
import { autoCommitLabel, autoCommitMessage } from "../www/goal-model.js";

describe("auto-commit toggle on the phone (A-055)", () => {
  it("shows the state and what tapping it does", () => {
    expect(autoCommitLabel(true)).toBe("Commit verified edits: on (turn off)");
    expect(autoCommitLabel(false)).toBe("Commit verified edits: off (turn on)");
    expect(autoCommitLabel(undefined)).toBe("Commit verified edits: off (turn on)");
  });

  it("sends the prefs message that flips the state, and treats anything but true as off", () => {
    expect(autoCommitMessage(true)).toEqual({ type: "prefs", autoCommit: false });
    expect(autoCommitMessage(false)).toEqual({ type: "prefs", autoCommit: true });
    expect(autoCommitMessage(undefined)).toEqual({ type: "prefs", autoCommit: true });
  });
});
