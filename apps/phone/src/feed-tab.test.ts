import { describe, expect, it } from "vitest";
import { renderFeedRowHtml } from "../www/feed-row.js";
import { feedTabHtml, isRowMuted, loadFeedMute, saveFeedMute } from "../www/feed-tab.js";

function memStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
  };
}

describe("feed-tab & feed-row (S87-16)", () => {
  it("renders a row with trust mark, content-visibility auto, and 360px-safe wrapping", () => {
    const html = renderFeedRowHtml({
      hash: "h1",
      seq: 1,
      ts: 1_700_000_000_000,
      actor: "scout",
      actorKind: "bot",
      kind: "bot.turn_end",
      summary: "Daily check green",
    });
    expect(html).toContain("scout");
    expect(html).toContain("[bot]");
    expect(html).toContain("content-visibility:auto");
    expect(html).toContain("overflow-wrap:anywhere");
    expect(html).toContain('data-feed-act="mute-actor"');
  });

  it("persists mute state and hides muted actors unless showMuted is enabled", () => {
    const store = memStorage();
    saveFeedMute({ actors: ["noisy"], kinds: [] }, store);
    const mute = loadFeedMute(store);
    const ev = {
      hash: "h2",
      seq: 2,
      ts: 2,
      actor: "noisy",
      actorKind: "bot",
      kind: "bot.turn_end",
      summary: "spam",
    };
    expect(isRowMuted(ev, mute)).toBe(true);
    expect(feedTabHtml({ items: [ev], mute, showMuted: false })).toContain("No activity yet");
    expect(feedTabHtml({ items: [ev], mute, showMuted: true })).toContain("spam");
  });

  it("renders newest first and exposes the cursor paging button", () => {
    const html = feedTabHtml({
      items: [
        {
          hash: "h1",
          seq: 1,
          ts: 1000,
          actor: "a",
          actorKind: "system",
          kind: "routine.ran",
          summary: "older",
        },
        {
          hash: "h2",
          seq: 2,
          ts: 2000,
          actor: "b",
          actorKind: "bot",
          kind: "bot.turn_end",
          summary: "newer",
        },
      ],
      nextCursor: "1000:1",
    });
    expect(html.indexOf("newer")).toBeLessThan(html.indexOf("older"));
    expect(html).toContain('data-feed-more="1000:1"');
  });
});
