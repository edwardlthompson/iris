import { describe, expect, it } from "vitest";
import { claudeUsageRow } from "./claude-usage-row.js";

const NOW = Date.parse("2026-12-01T12:00:00.000Z");
const live = {
  sessionLeft: 96,
  weekLeft: 40,
  reset5h: "2026-12-01T15:30:00.000Z",
  reset7d: "2026-12-03T09:00:00.000Z",
  fetchedAt: NOW,
  stale: false,
};

describe("claudeUsageRow", () => {
  it("builds the live row, with the five-hour reset counted from now", () => {
    expect(
      claudeUsageRow({ reading: live, claudeAuthed: true, holds: [], now: NOW }),
    ).toMatchObject({
      id: "claude",
      h5Left: 96,
      d7Left: 40,
      reset5h: "3h 30m",
      h5Disabled: false,
      stale: false,
      asOf: NOW,
    });
  });

  it("counts the reset down each time the row is built", () => {
    const later = claudeUsageRow({
      reading: live,
      claudeAuthed: true,
      holds: [],
      now: NOW + 3_600_000,
    });
    expect(later?.reset5h).toBe("2h 30m");
  });

  it("marks a kept reading stale, keeps its age, and says it is the last reading", () => {
    const row = claudeUsageRow({
      reading: { ...live, fetchedAt: NOW - 7_200_000, stale: true },
      claudeAuthed: true,
      holds: [],
      now: NOW,
    });
    expect(row).toMatchObject({ stale: true, asOf: NOW - 7_200_000, h5Left: 96 });
    expect(row?.models).toContain("last reading");
  });

  it("says how to sign in when there is no reading", () => {
    expect(
      claudeUsageRow({ reading: null, claudeAuthed: true, holds: [], now: NOW }),
    ).toMatchObject({
      h5Disabled: true,
      h5Left: null,
      d7Left: null,
      asOf: null,
    });
  });

  it("is absent when Claude Code is not set up and nothing is kept", () => {
    expect(claudeUsageRow({ reading: null, claudeAuthed: false, holds: [], now: NOW })).toBeNull();
  });

  it("adds the out-of-credits lines to the row's text", () => {
    const row = claudeUsageRow({
      reading: live,
      claudeAuthed: true,
      holds: ["Opus out of credits, retry in 5 min"],
      now: NOW,
    });
    expect(row?.models).toBe(
      "Session 96% left · week 40% left · Opus out of credits, retry in 5 min",
    );
  });
});
