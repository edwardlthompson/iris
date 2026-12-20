import { describe, expect, it } from "vitest";
import { monthKey } from "./bot-multimodel.js";

describe("monthKey", () => {
  it("names the local month, so a monthly cap resets on the first of the user's month", () => {
    // Built from local parts, so the expectation holds in every time zone.
    expect(monthKey(new Date(2026, 11, 31, 23, 30))).toBe("2026-12");
    expect(monthKey(new Date(2027, 0, 1, 0, 30))).toBe("2027-01");
    expect(monthKey(new Date(2026, 8, 15))).toBe("2026-09");
  });
});
