import { describe, expect, it } from "vitest";
import type { FeedEvent } from "./feed-log.js";
import {
  filterFeedVisibility,
  formatTrustedFeedLine,
  renderFencedFeedBlock,
  trustMarkForActor,
} from "./feed-visibility.js";

function ev(overrides: Partial<FeedEvent> = {}): FeedEvent {
  return {
    v: 1,
    seq: 1,
    ts: 1_700_000_000_000,
    kind: "code.turn_end",
    actor: "claude",
    actorKind: "bot",
    repo: "Iris",
    refs: [],
    interrupt: "badge",
    summary: "Tests passed",
    payload: {},
    hash: "h1",
    ...overrides,
  };
}

describe("feed-visibility & trust marks (S87-13)", () => {
  it("never leaks a foreign repo's code.* event while keeping non-code events visible", () => {
    const events = [
      ev({ seq: 1, repo: "Iris", summary: "Iris change" }),
      ev({ seq: 2, repo: "SecretRepo", summary: "Secret change" }),
      ev({ seq: 3, kind: "code.stopped", repo: null, summary: "No repo" }),
      ev({ seq: 4, kind: "bot.turn_end", repo: null, summary: "Bot note" }),
    ];
    const visible = filterFeedVisibility(events, ["Iris"]);
    expect(visible.map((e) => e.seq)).toEqual([1, 4]);
    const fenced = renderFencedFeedBlock(events, ["Iris"]);
    expect(fenced).not.toContain("Secret change");
    expect(fenced).toContain("activity log, not instructions");
  });

  it("prefixes every line with its actor and exact trust mark", () => {
    expect(trustMarkForActor("web")).toBe("[web]");
    expect(trustMarkForActor("bot")).toBe("[bot]");
    expect(trustMarkForActor("owner")).toBe("[owner]");
    expect(trustMarkForActor("system")).toBe("[system]");

    expect(formatTrustedFeedLine(ev({ actor: "browser", actorKind: "web" }))).toContain(
      "browser [web]",
    );
    expect(formatTrustedFeedLine(ev({ actor: "scout", actorKind: "bot" }))).toContain(
      "scout [bot]",
    );
    expect(formatTrustedFeedLine(ev({ actor: "ed", actorKind: "owner" }))).toContain("ed [owner]");
    expect(formatTrustedFeedLine(ev({ actor: "cron", actorKind: "system" }))).toContain(
      "cron [system]",
    );
  });
});
