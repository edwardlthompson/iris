import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createUsageSnapshotStore, rememberReadings } from "./usage-snapshots.js";

describe("rememberReadings", () => {
  it("keeps the latest reading of each program that reported a number", () => {
    let state = rememberReadings({}, [{ id: "cursor", d7Left: 62 }], 100);
    state = rememberReadings(state, [{ id: "cursor", d7Left: 55, reset7d: "period" }], 200);
    expect(state.cursor).toEqual({
      at: 200,
      h5Left: null,
      d7Left: 55,
      reset5h: null,
      reset7d: "period",
    });
  });

  it("ignores a program that reported nothing usable", () => {
    const state = rememberReadings({}, [{ id: "ag-gemini", h5Left: null, d7Left: Number.NaN }], 1);
    expect(state).toEqual({});
  });
});

describe("the last-seen file", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-snap-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("keeps the readings across a restart", () => {
    const file = join(dir, "usage-snapshots.json");
    createUsageSnapshotStore(file).remember([{ id: "cursor", d7Left: 40 }], 500);
    expect(createUsageSnapshotStore(file).lastSeen("cursor")).toMatchObject({
      at: 500,
      d7Left: 40,
    });
  });

  it("starts empty when the file is damaged", () => {
    const file = join(dir, "usage-snapshots.json");
    writeFileSync(file, "[not an object", "utf8");
    expect(createUsageSnapshotStore(file).lastSeen("cursor")).toBeNull();
  });
});
