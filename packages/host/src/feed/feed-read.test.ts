import { describe, expect, it, vi } from "vitest";
import type { FeedEvent } from "./feed-log.js";
import { deterministicActorDigest, digestFeedOverflow } from "./feed-digest.js";
import {
  FEED_READ_MAX_CHARS,
  FEED_READ_MAX_LINES,
  feedPage,
  feedRead,
} from "./feed-read.js";

function ev(n: number, actor = `bot_${n % 3}`, summary = `Event ${n}`): FeedEvent {
  return {
    v: 1,
    seq: n,
    ts: 1_700_000_000_000 + n * 1000,
    kind: "bot.turn_end",
    actor,
    actorKind: "bot",
    repo: null,
    refs: [],
    interrupt: "badge",
    summary,
    payload: {},
    hash: `h_${n}`,
  };
}

describe("feed-read & feed-digest (S87-12)", () => {
  it("pages newest-first with a stable cursor", () => {
    const events = [ev(1), ev(2), ev(3), ev(4), ev(5)];
    const p1 = feedPage({ events, limit: 2 });
    expect(p1.items.map((e) => e.seq)).toEqual([5, 4]);
    expect(p1.nextCursor).not.toBeNull();
    const p2 = feedPage({ events, limit: 2, cursor: p1.nextCursor });
    expect(p2.items.map((e) => e.seq)).toEqual([3, 2]);
    const p3 = feedPage({ events, limit: 2, cursor: p2.nextCursor });
    expect(p3.items.map((e) => e.seq)).toEqual([1]);
    expect(p3.nextCursor).toBeNull();
  });

  it("enforces both the 40-line cap and the 2,500-char cap", async () => {
    const many = Array.from({ length: 60 }, (_, i) => ev(i + 1));
    const lineCapped = await feedRead({ events: many });
    expect(lineCapped.digested).toBe(true);
    expect(lineCapped.text.length).toBeLessThanOrEqual(FEED_READ_MAX_CHARS);
    expect(lineCapped.linesShown).toBeGreaterThanOrEqual(FEED_READ_MAX_LINES);

    const verbose = Array.from({ length: 30 }, (_, i) => ev(i + 1, "scout", "z".repeat(160)));
    const charCapped = await feedRead({ events: verbose });
    expect(charCapped.text.length).toBeLessThanOrEqual(FEED_READ_MAX_CHARS);
  });

  it("produces one line per actor in digest and falls back cleanly on judge failure", async () => {
    const overflow = [ev(1, "alpha"), ev(2, "alpha"), ev(3, "beta")];
    const det = deterministicActorDigest(overflow);
    expect(det.split("\n")).toHaveLength(2);
    expect(det).toContain("alpha");
    expect(det).toContain("beta");

    const badJudge = vi.fn(async () => {
      throw new Error("judge down");
    });
    const out = await digestFeedOverflow(overflow, badJudge);
    expect(badJudge).toHaveBeenCalledTimes(1);
    expect(out).toBe(det);
  });
});
