import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHAT_VIEW_TTL_MS, cachedChatView, invalidateChatView } from "./chat-view-cache.js";

describe("chat view cache", () => {
  beforeEach(() => {
    invalidateChatView();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(0);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  /** A view whose build takes `ms` of (fake) time, and counts how many times it was built. */
  function buildTaking(ms: number) {
    const counter = { builds: 0 };
    const build = () => {
      counter.builds += 1;
      vi.setSystemTime(Date.now() + ms);
      return `view ${counter.builds}`;
    };
    return { build, counter };
  }

  it("keeps a quick view for the four-second floor", () => {
    const { build, counter } = buildTaking(0);
    cachedChatView("unified", build, 0);
    cachedChatView("unified", build, CHAT_VIEW_TTL_MS - 1);
    expect(counter.builds).toBe(1);
    cachedChatView("unified", build, CHAT_VIEW_TTL_MS + 1);
    expect(counter.builds).toBe(2);
  });

  it("keeps a slow view for several times as long as it took to build", () => {
    // A cold unified view took 3.4 s on this PC. Rebuilding it every 4 s kept the host's main thread busy.
    const { build, counter } = buildTaking(3400);
    cachedChatView("unified", build, 0);
    cachedChatView("unified", build, 5_000);
    expect(counter.builds).toBe(1);
    cachedChatView("unified", build, 14_000);
    expect(counter.builds).toBe(2);
  });

  it("rebuilds a slow view at most once in a minute while clients poll every two seconds", () => {
    const { build, counter } = buildTaking(3400);
    for (let t = 0; t < 60_000; t += 2_000) {
      cachedChatView("unified", build, t);
    }
    // Before the fix this rebuilt every four seconds: 15 builds in a minute.
    expect(counter.builds).toBeLessThanOrEqual(5);
  });

  it("an Iris turn clears a slow view at once", () => {
    const { build, counter } = buildTaking(3400);
    cachedChatView("unified", build, 0);
    invalidateChatView();
    cachedChatView("unified", build, 1_000);
    expect(counter.builds).toBe(2);
  });
});
