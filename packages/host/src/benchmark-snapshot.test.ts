import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readLadderSnapshot } from "./benchmark-snapshot.js";

/**
 * The apps' Model Ladder used the copy bundled at their build, so it stayed frozen until a rebuild. The host now sends the
 * snapshot it reads for routing over the link the apps already keep, so the ladder follows the hourly refresh.
 */
describe("readLadderSnapshot gives the apps the snapshot the host reads for routing", () => {
  let dir = "";
  let prior: string | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "ladder-snapshot-"));
    prior = process.env.IRIS_LADDER_SNAPSHOT;
  });

  afterEach(() => {
    if (prior === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
    else process.env.IRIS_LADDER_SNAPSHOT = prior;
    rmSync(dir, { recursive: true, force: true });
  });

  it("returns the parsed snapshot with its savedAt and data date", () => {
    const file = join(dir, "ladder-snapshot.json");
    writeFileSync(
      file,
      JSON.stringify({
        version: 3,
        savedAt: 1798164666032,
        dataDate: "2026-12-24",
        byCategory: {},
        charts: {},
        aaCoding: [],
      }),
    );
    process.env.IRIS_LADDER_SNAPSHOT = file;
    expect(readLadderSnapshot()).toMatchObject({ savedAt: 1798164666032, dataDate: "2026-12-24" });
  });

  it("is null when there is no snapshot file", () => {
    process.env.IRIS_LADDER_SNAPSHOT = join(dir, "missing.json");
    expect(readLadderSnapshot()).toBeNull();
  });

  it("is null when the file is not JSON", () => {
    const file = join(dir, "bad.json");
    writeFileSync(file, "{not json");
    process.env.IRIS_LADDER_SNAPSHOT = file;
    expect(readLadderSnapshot()).toBeNull();
  });

  it("is null when the JSON has no category cards, so the apps never receive a file that is not a snapshot", () => {
    const file = join(dir, "other.json");
    writeFileSync(file, JSON.stringify({ hello: "world" }));
    process.env.IRIS_LADDER_SNAPSHOT = file;
    expect(readLadderSnapshot()).toBeNull();
  });
});
