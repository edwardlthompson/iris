import { describe, expect, it } from "vitest";
import { pickLadderSnapshot } from "../www/ladder-snapshot-pick.js";

const bundled = { savedAt: 100, dataDate: "2026-12-12", byCategory: { coding: [] } };
const live = { savedAt: 200, dataDate: "2026-12-24", byCategory: { coding: [] } };

describe("pickLadderSnapshot keeps the newer of the bundled copy and the host's copy", () => {
  it("takes the host's copy when it is newer", () => {
    expect(pickLadderSnapshot(bundled, live)).toBe(live);
  });

  it("keeps the bundled copy when the host's copy is older", () => {
    expect(pickLadderSnapshot(bundled, { ...live, savedAt: 50 })).toBe(bundled);
  });

  it("keeps the bundled copy when both are the same age", () => {
    expect(pickLadderSnapshot(bundled, { ...live, savedAt: 100 })).toBe(bundled);
  });

  it("uses the host's copy when the bundled copy is missing", () => {
    expect(pickLadderSnapshot(null, live)).toBe(live);
  });

  it("uses the bundled copy when the host sends nothing", () => {
    expect(pickLadderSnapshot(bundled, null)).toBe(bundled);
  });

  it("ignores a host reply that is not a snapshot", () => {
    expect(pickLadderSnapshot(bundled, { savedAt: 999 })).toBe(bundled);
  });

  it("is null when neither copy exists", () => {
    expect(pickLadderSnapshot(null, null)).toBeNull();
  });
});
