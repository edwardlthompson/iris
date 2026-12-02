import { describe, expect, it } from "vitest";
import { claudeHasRoom } from "./leg-room.js";

describe("Claude quota room", () => {
  it("has room while both the 5-hour and the weekly windows have some left", () => {
    expect(claudeHasRoom({ sessionLeft: 85, weekLeft: 69 })).toBe(true);
  });

  it("has no room when either window is used up", () => {
    expect(claudeHasRoom({ sessionLeft: 0, weekLeft: 69 })).toBe(false);
    expect(claudeHasRoom({ sessionLeft: 85, weekLeft: 0 })).toBe(false);
  });

  it("has no room when there is no reading", () => {
    expect(claudeHasRoom(null)).toBe(false);
    expect(claudeHasRoom(undefined)).toBe(false);
  });
});
