import { describe, expect, it } from "vitest";
import { parseResetText } from "./reset-time.js";

const HOUR = 3_600_000;
const MINUTE = 60_000;

describe("parseResetText", () => {
  it("reads days and hours, the way Antigravity's usage command prints them", () => {
    expect(parseResetText("5d 7h")).toBe(5 * 24 * HOUR + 7 * HOUR);
  });

  it("reads hours, minutes and seconds, the way the quota notice prints them", () => {
    expect(parseResetText("Resets in 129h49m5s.")).toBe(129 * HOUR + 49 * MINUTE + 5_000);
  });

  it("reads hours and minutes", () => {
    expect(parseResetText("2h 32m")).toBe(2 * HOUR + 32 * MINUTE);
  });

  it("returns null when the text holds no duration", () => {
    expect(parseResetText("period")).toBeNull();
    expect(parseResetText("included")).toBeNull();
    expect(parseResetText("")).toBeNull();
  });
});
