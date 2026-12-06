import { describe, expect, it } from "vitest";
import { claudeHasRoom } from "./leg-room.js";

describe("claudeHasRoom", () => {
  it("has room when both windows are above zero", () => {
    expect(claudeHasRoom({ sessionLeft: 50, weekLeft: 20 })).toBe(true);
  });

  it("has no room when either reported window is used up", () => {
    expect(claudeHasRoom({ sessionLeft: 0, weekLeft: 20 })).toBe(false);
    expect(claudeHasRoom({ sessionLeft: 50, weekLeft: 0 })).toBe(false);
  });

  it("treats an unreported window as unknown, not empty", () => {
    expect(claudeHasRoom({ sessionLeft: 50, weekLeft: null })).toBe(true);
    expect(claudeHasRoom({ sessionLeft: null, weekLeft: 20 })).toBe(true);
    expect(claudeHasRoom({ sessionLeft: 0, weekLeft: null })).toBe(false);
  });

  it("has no room with no reading at all", () => {
    expect(claudeHasRoom(null)).toBe(false);
    expect(claudeHasRoom(undefined)).toBe(false);
  });
});
