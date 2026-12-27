import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  appendFeedEvent,
  emitFeedEvent,
  FEED_DEDUP_WINDOW_MS,
  readFeedEvents,
  resetFeedMemoryState,
} from "./feed-log.js";

describe("feed-log append-only store & producer adapter (S87-10)", () => {
  let dir = "";

  beforeEach(() => {
    resetFeedMemoryState();
    dir = mkdtempSync(join(tmpdir(), "iris-feed-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("appends events and reads them back from yyyy-mm.jsonl", () => {
    const ts = Date.UTC(2026, 11, 26, 12, 0, 0);
    const saved = appendFeedEvent(
      {
        ts,
        kind: "code.turn_end",
        actor: "claude",
        actorKind: "bot",
        repo: "Iris",
        refs: ["run_1"],
        interrupt: "badge",
        summary: "Finished unit test fix.",
        payload: { ok: true },
      },
      { dir },
    );
    expect(saved?.v).toBe(1);
    const back = readFeedEvents(dir);
    expect(back).toEqual([saved]);
  });

  it("refuses a 181-char summary and allows a 180-char summary", () => {
    const base = {
      ts: Date.UTC(2026, 11, 26, 12, 0, 0),
      kind: "bot.turn_end",
      actor: "scout",
      actorKind: "bot" as const,
      repo: null,
    };
    expect(appendFeedEvent({ ...base, summary: "a".repeat(180) }, { dir })).not.toBeNull();
    expect(() => appendFeedEvent({ ...base, summary: "b".repeat(181) }, { dir })).toThrow();
  });

  it("drops identical hash within 10 minutes and accepts it afterwards", () => {
    const t0 = Date.UTC(2026, 11, 26, 12, 0, 0);
    const ev = {
      kind: "routine.ran",
      actor: "rt_1",
      actorKind: "system" as const,
      summary: "CI green",
    };
    expect(appendFeedEvent({ ...ev, ts: t0 }, { dir })).not.toBeNull();
    expect(appendFeedEvent({ ...ev, ts: t0 + 60_000 }, { dir })).toBeNull();
    expect(appendFeedEvent({ ...ev, ts: t0 + FEED_DEDUP_WINDOW_MS + 1 }, { dir })).not.toBeNull();
    expect(readFeedEvents(dir)).toHaveLength(2);
  });

  it("never throws from emitFeedEvent when the underlying write throws", () => {
    const onError = vi.fn();
    const res = emitFeedEvent(
      {
        kind: "approval.requested",
        actor: "system",
        actorKind: "system",
        summary: "Approve shell command",
      },
      {
        dir,
        onError,
        writeLine: () => {
          throw new Error("disk full");
        },
      },
    );
    expect(res).toBeNull();
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
