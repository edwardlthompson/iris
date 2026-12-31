import { describe, expect, it } from "vitest";
import { deviceLabelFromAgent, formatCountdown, timeAgo } from "../www/devices-model.js";

describe("device labels", () => {
  it("names an Android phone by its Android version and model", () => {
    const ua =
      "Mozilla/5.0 (Linux; Android 17; CPH2655 Build/BP2A.250605.031.A3; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36";
    expect(deviceLabelFromAgent(ua)).toBe("Android 17 · CPH2655");
  });

  it("names a Samsung tablet by its model, without the build", () => {
    expect(
      deviceLabelFromAgent(
        "Mozilla/5.0 (Linux; Android 16; SM-T875 Build/UP1A) AppleWebKit/537.36",
      ),
    ).toBe("Android 16 · SM-T875");
  });

  it("falls back to Browser for any other agent", () => {
    expect(deviceLabelFromAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Browser");
    expect(deviceLabelFromAgent("")).toBe("Browser");
  });
});

describe("countdown and age", () => {
  it("counts a code down in minutes and seconds, never below zero", () => {
    expect(formatCountdown(590_000)).toBe("9:50");
    expect(formatCountdown(5_000)).toBe("0:05");
    expect(formatCountdown(-1)).toBe("0:00");
  });

  it("says how long ago a device was last seen", () => {
    const now = Date.parse("2026-12-30T12:00:00Z");
    expect(timeAgo(now - 20_000, now)).toBe("just now");
    expect(timeAgo(now - 5 * 60_000, now)).toBe("5 min ago");
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe("3 h ago");
    expect(timeAgo(now - 2 * 86_400_000, now)).toBe("2 d ago");
    expect(timeAgo(Number.NaN, now)).toBe("unknown");
  });

  it("reads the ISO times the host keeps for each device, as well as epoch milliseconds", () => {
    const now = Date.parse("2026-12-30T12:00:00Z");
    expect(timeAgo("2026-12-30T11:55:00.000Z", now)).toBe("5 min ago");
    expect(timeAgo("2026-12-30T11:00:00.000Z", now)).toBe("1 h ago");
    expect(timeAgo("not a time", now)).toBe("unknown");
    expect(timeAgo(undefined, now)).toBe("unknown");
  });
});
