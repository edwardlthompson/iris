import { describe, expect, it } from "vitest";
import { staleAge, staleLabel, staleTooltip } from "../www/usage-stale.js";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");

describe("usage chip for a kept reading", () => {
  it("shows the age in minutes, then hours, then days", () => {
    expect(staleAge(NOW - 45 * 60_000, NOW)).toBe("45 min");
    expect(staleAge(NOW - 2 * 3_600_000, NOW)).toBe("2 h");
    expect(staleAge(NOW - 3 * 86_400_000, NOW)).toBe("3 d");
  });

  it("never reads less than a minute, and never shows a negative age", () => {
    expect(staleAge(NOW - 5_000, NOW)).toBe("1 min");
    expect(staleAge(NOW + 60_000, NOW)).toBe("1 min");
  });

  it("gives no age without a time", () => {
    expect(staleAge(null, NOW)).toBeNull();
    expect(staleLabel(null, NOW)).toBe("stale");
  });

  it("reads 'stale · 2 h' on the chip for a reading two hours old", () => {
    expect(staleLabel(NOW - 2 * 3_600_000, NOW)).toBe("stale · 2 h");
  });

  it("tells the person how to refresh Claude Code's login", () => {
    expect(staleTooltip({ id: "claude", name: "Claude Code" })).toBe(
      "Run claude once to refresh the login.",
    );
  });

  it("says that another kept meter has not been refreshed", () => {
    expect(staleTooltip({ id: "cursor-cli", label: "Cursor" })).toBe(
      "Cursor: last reading, not refreshed.",
    );
  });
});
