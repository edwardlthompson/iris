import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { LIVE_RUN_WINDOW_MS, liveStreamRuns } from "./live-runs.js";

// Rule R-01 (docs/IRIS_RULES.md): liveness comes from the run streams. A run with no `end` event that was written
// recently is live; a finished run, or one that went quiet long ago, is not.

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length)
    rmSync(dirs.pop()!, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

function streamDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "iris-live-runs-"));
  dirs.push(dir);
  return dir;
}

const line = (kind: string) => JSON.stringify({ kind, seq: 1 });

describe("liveStreamRuns", () => {
  it("lists a run that is still writing, with its last event kind", () => {
    const dir = streamDir();
    writeFileSync(join(dir, "live-run.jsonl"), [line("start"), line("tool")].join("\n") + "\n");
    const runs = liveStreamRuns(Date.now(), dir);
    expect(runs.map((r) => [r.id, r.lastKind])).toEqual([["live-run", "tool"]]);
  });

  it("does not list a run whose last event is end", () => {
    const dir = streamDir();
    writeFileSync(join(dir, "finished.jsonl"), [line("start"), line("end")].join("\n") + "\n");
    expect(liveStreamRuns(Date.now(), dir)).toEqual([]);
  });

  it("does not list a run that went quiet longer ago than the window", () => {
    const dir = streamDir();
    const file = join(dir, "stale.jsonl");
    writeFileSync(file, line("thought") + "\n");
    const old = new Date(Date.now() - LIVE_RUN_WINDOW_MS - 60_000);
    utimesSync(file, old, old);
    expect(liveStreamRuns(Date.now(), dir)).toEqual([]);
  });

  it("uses the last complete line when a write is still in progress", () => {
    const dir = streamDir();
    writeFileSync(
      join(dir, "partial.jsonl"),
      [line("start"), line("thought"), '{"kind":"to'].join("\n"),
    );
    const runs = liveStreamRuns(Date.now(), dir);
    expect(runs.map((r) => [r.id, r.lastKind])).toEqual([["partial", "thought"]]);
  });

  it("returns nothing when the stream folder does not exist", () => {
    expect(liveStreamRuns(Date.now(), join(tmpdir(), "iris-no-such-stream-folder"))).toEqual([]);
  });
});
