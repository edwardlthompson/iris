import { describe, expect, it } from "vitest";
import type { FeedEvent } from "./feed-log.js";
import {
  applyFeedBudget,
  FEED_ACTOR_HOURLY_CAP,
  FEED_NOTIFY_HOURLY_CAP,
  isFeedEventMuted,
  pruneFeedEvents,
} from "./feed-policy.js";

const T0 = Date.UTC(2026, 11, 26, 12, 0, 0);

function ev(n: number, overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    v: 1,
    seq: n,
    ts: T0 + n * 1000,
    kind: "bot.turn_end",
    actor: "scout",
    actorKind: "bot",
    repo: null,
    refs: [],
    interrupt: "badge",
    summary: `Msg ${n}`,
    payload: {},
    hash: `h_${n}`,
    ...overrides,
  };
}

describe("feed-policy noise, mute & retention (S87-15)", () => {
  it("coalesces the 12th event within an hour for the same actor", () => {
    const prior = Array.from({ length: FEED_ACTOR_HOURLY_CAP - 1 }, (_, i) => ev(i + 1));
    const twelfth = applyFeedBudget(ev(12), prior, T0 + 12_000);
    expect(twelfth.coalesced).toBe(true);
    expect(twelfth.event.interrupt).toBe("silent");
    expect(twelfth.event.summary).toContain("coalesced");
  });

  it("demotes the 7th notify within an hour to badge", () => {
    const prior = Array.from({ length: FEED_NOTIFY_HOURLY_CAP }, (_, i) =>
      ev(i + 1, { actor: `bot_${i}`, interrupt: "notify" }),
    );
    const seventh = applyFeedBudget(
      ev(7, { actor: "fresh_bot", interrupt: "notify" }),
      prior,
      T0 + 7_000,
    );
    expect(seventh.demotedNotify).toBe(true);
    expect(seventh.event.interrupt).toBe("badge");
  });

  it("mutes by actor or kind and prunes oldest events past age or item caps", () => {
    expect(
      isFeedEventMuted({ actor: "scout", kind: "bot.turn_end" }, { actors: ["scout"], kinds: [] }),
    ).toBe(true);
    expect(
      isFeedEventMuted(
        { actor: "scout", kind: "media.image_done" },
        { actors: [], kinds: ["media.image_done"] },
      ),
    ).toBe(true);
    expect(
      isFeedEventMuted({ actor: "scout", kind: "bot.turn_end" }, { actors: ["other"], kinds: [] }),
    ).toBe(false);

    const old = ev(1, { ts: T0 - 91 * 86_400_000 });
    const newer = [ev(2, { ts: T0 - 10_000 }), ev(3, { ts: T0 - 5_000 }), ev(4, { ts: T0 })];
    const pruned = pruneFeedEvents([old, ...newer], { now: T0, maxItems: 2 });
    expect(pruned.map((e) => e.seq)).toEqual([3, 4]);
  });
});
