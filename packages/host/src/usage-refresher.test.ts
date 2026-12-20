import { afterEach, describe, expect, it, vi } from "vitest";
import { CLAUDE_USAGE_EVERY_MS, createUsageRefresher } from "./usage-refresher.js";

describe("the Claude usage cadence", () => {
  it("is taken every two minutes at most: not every minute, since each live reading starts the Claude CLI", () => {
    expect(CLAUDE_USAGE_EVERY_MS).toBeGreaterThanOrEqual(2 * 60_000);
  });

  it("stays inside the five-minute stale mark, so the dial never shows a stale reading", () => {
    expect(CLAUDE_USAGE_EVERY_MS).toBeLessThanOrEqual(3 * 60_000);
  });
});

describe("createUsageRefresher", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("has no reading until the first probe lands, then keeps its value", async () => {
    const refresher = createUsageRefresher({ everyMs: 1000, probe: async () => 42 });
    expect(refresher.last()).toBeNull();
    await refresher.refresh();
    expect(refresher.last()?.value).toBe(42);
  });

  it("runs one probe at a time: a refresh asked during a probe shares it", async () => {
    let calls = 0;
    let release: (() => void) | undefined;
    const refresher = createUsageRefresher({
      everyMs: 1000,
      probe: () => {
        calls += 1;
        return new Promise<number>((resolve) => {
          release = () => resolve(calls);
        });
      },
    });
    const first = refresher.refresh();
    const second = refresher.refresh();
    expect(second).toBe(first);
    await new Promise((done) => setTimeout(done, 0));
    expect(calls).toBe(1);
    release?.();
    await first;
    expect(refresher.last()?.value).toBe(1);
  });

  it("keeps the last reading when a probe fails, and does not reject", async () => {
    let fail = false;
    const refresher = createUsageRefresher({
      everyMs: 1000,
      probe: async () => {
        if (fail) throw new Error("usage endpoint down");
        return "ok";
      },
    });
    await refresher.refresh();
    fail = true;
    await expect(refresher.refresh()).resolves.toBeUndefined();
    expect(refresher.last()?.value).toBe("ok");
  });

  it("starts with a probe, probes again on every beat, and stops when told", async () => {
    vi.useFakeTimers();
    let calls = 0;
    const refresher = createUsageRefresher({
      everyMs: 60_000,
      probe: async () => {
        calls += 1;
        return calls;
      },
    });
    refresher.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls).toBe(2);
    refresher.stop();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toBe(2);
  });
});
