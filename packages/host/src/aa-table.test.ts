import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalModelKey } from "./benchmark-ladder.js";
import {
  aaTableFromSnapshot,
  aaTableState,
  resetAaTableCache,
  snapshotIsStale,
} from "./aa-table.js";
import { tierForModel } from "./aa-tier.js";

const SONNET = "Anthropic: Claude Sonnet 5.5";
const MYSTERY = { id: "pool:venice/mystery-model", label: "Venice · Mystery Model" };
const COMMITTED_SNAPSHOT = fileURLToPath(
  new URL("../../../apps/phone/www/ladder-snapshot.json", import.meta.url),
);

describe("aaTableFromSnapshot", () => {
  it("keys each AA row by canonicalModelKey, with its cost as the price and its score as the score", () => {
    const table = aaTableFromSnapshot({ aaCoding: [{ name: SONNET, cost: 10, score: 61.5 }] });
    expect(table.get(canonicalModelKey(SONNET))).toEqual({ price: 10, score: 61.5 });
  });

  it("falls back to the coding category when a snapshot has no aaCoding list", () => {
    const table = aaTableFromSnapshot({
      byCategory: { aa_coding_agent: [{ name: "Gemma 4 31B", cost: 0.34, score: 33.3 }] },
    });
    expect(table.get(canonicalModelKey("Gemma 4 31B"))).toEqual({ price: 0.34, score: 33.3 });
  });

  it("skips a row with no usable cost, and keeps the first row for a repeated name", () => {
    const table = aaTableFromSnapshot({
      aaCoding: [
        { name: "Mystery A", cost: null, score: 10 },
        { name: "Mystery B", cost: -1, score: 10 },
        { name: "Mystery C", cost: "n/a", score: 10 },
        { name: "Mystery D", cost: 2, score: 20 },
        { name: "Mystery D", cost: 9, score: 90 },
      ],
    });
    expect(table.has(canonicalModelKey("Mystery A"))).toBe(false);
    expect(table.has(canonicalModelKey("Mystery B"))).toBe(false);
    expect(table.has(canonicalModelKey("Mystery C"))).toBe(false);
    expect(table.get(canonicalModelKey("Mystery D"))).toEqual({ price: 2, score: 20 });
  });

  it("keeps the price when the score is missing, with a null score", () => {
    const table = aaTableFromSnapshot({ aaCoding: [{ name: "Mystery E", cost: 3 }] });
    expect(table.get(canonicalModelKey("Mystery E"))).toEqual({ price: 3, score: null });
  });

  it("prices more than 50 AA coding models in the committed snapshot, so the router has real data", () => {
    const table = aaTableFromSnapshot(JSON.parse(readFileSync(COMMITTED_SNAPSHOT, "utf8")));
    expect(table.size).toBeGreaterThan(50);
  });
});

describe("aaTableState", () => {
  const savedEnv = process.env.IRIS_LADDER_SNAPSHOT;
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "iris-aa-table-"));
    resetAaTableCache();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-24T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
    resetAaTableCache();
    if (savedEnv === undefined) delete process.env.IRIS_LADDER_SNAPSHOT;
    else process.env.IRIS_LADDER_SNAPSHOT = savedEnv;
    rmSync(dir, { recursive: true, force: true });
  });

  /** Writes the snapshot the host reads, and gives it an explicit mtime so a rewrite is seen as a change. */
  function writeSnapshot(body: unknown, mtime: Date): void {
    const file = path.join(dir, "ladder-snapshot.json");
    writeFileSync(file, typeof body === "string" ? body : JSON.stringify(body), "utf8");
    utimesSync(file, mtime, mtime);
    process.env.IRIS_LADDER_SNAPSHOT = file;
  }

  it("reads the snapshot that IRIS_LADDER_SNAPSHOT names, and reports its savedAt", () => {
    const savedAt = Date.parse("2026-12-24T02:00:00Z");
    writeSnapshot(
      { savedAt, aaCoding: [{ name: SONNET, cost: 10, score: 61 }] },
      new Date(savedAt),
    );
    const state = aaTableState();
    expect(state.table.get(canonicalModelKey(SONNET))?.price).toBe(10);
    expect(state.savedAt).toBe(savedAt);
  });

  it("is empty with no savedAt when there is no snapshot at all", () => {
    process.env.IRIS_LADDER_SNAPSHOT = path.join(dir, "missing.json");
    const state = aaTableState();
    expect(state.table.size).toBe(0);
    expect(state.savedAt).toBeNull();
  });

  it("picks up a rewritten snapshot after the recheck interval, so no restart is needed", () => {
    writeSnapshot(
      { savedAt: Date.now(), aaCoding: [{ name: "Mystery Model", cost: 2, score: 40 }] },
      new Date("2026-12-24T11:00:00Z"),
    );
    expect(tierForModel(MYSTERY)).toBe("balanced");
    // The daily job rewrites the same file with a new price, and its mtime moves.
    writeSnapshot(
      { savedAt: Date.now(), aaCoding: [{ name: "Mystery Model", cost: 6, score: 40 }] },
      new Date("2026-12-24T12:00:05Z"),
    );
    vi.advanceTimersByTime(11_000);
    expect(tierForModel(MYSTERY)).toBe("expensive");
  });

  it("keeps the last good table when a refresh leaves a half-written file", () => {
    writeSnapshot(
      { savedAt: Date.now(), aaCoding: [{ name: SONNET, cost: 10, score: 61 }] },
      new Date("2026-12-24T11:00:00Z"),
    );
    expect(aaTableState().table.get(canonicalModelKey(SONNET))?.price).toBe(10);
    writeSnapshot('{"savedAt": 12', new Date("2026-12-24T12:00:05Z"));
    vi.advanceTimersByTime(11_000);
    expect(aaTableState().table.get(canonicalModelKey(SONNET))?.price).toBe(10);
  });

  it("keeps the last good table when a new snapshot has no coding rows at all", () => {
    writeSnapshot(
      { savedAt: Date.now(), aaCoding: [{ name: SONNET, cost: 10, score: 61 }] },
      new Date("2026-12-24T11:00:00Z"),
    );
    expect(aaTableState().table.get(canonicalModelKey(SONNET))?.price).toBe(10);
    writeSnapshot({ savedAt: Date.now(), aaCoding: [] }, new Date("2026-12-24T12:00:05Z"));
    vi.advanceTimersByTime(11_000);
    expect(aaTableState().table.get(canonicalModelKey(SONNET))?.price).toBe(10);
  });

  it("keeps the last good table when the file disappears, so the ladder never empties", () => {
    writeSnapshot(
      { savedAt: Date.now(), aaCoding: [{ name: SONNET, cost: 10, score: 61 }] },
      new Date("2026-12-24T11:00:00Z"),
    );
    expect(aaTableState().table.get(canonicalModelKey(SONNET))?.price).toBe(10);
    rmSync(path.join(dir, "ladder-snapshot.json"));
    vi.advanceTimersByTime(11_000);
    expect(aaTableState().table.get(canonicalModelKey(SONNET))?.price).toBe(10);
  });
});

describe("snapshotIsStale", () => {
  const NOW = Date.parse("2026-12-24T12:00:00Z");

  it("is fresh while the snapshot is under 36 hours old", () => {
    expect(snapshotIsStale(NOW - 35 * 3_600_000, NOW)).toBe(false);
  });

  it("is stale once the snapshot is over 36 hours old, which means a daily run was missed", () => {
    expect(snapshotIsStale(NOW - 37 * 3_600_000, NOW)).toBe(true);
  });

  it("is stale when there is no savedAt at all", () => {
    expect(snapshotIsStale(null, NOW)).toBe(true);
  });
});
