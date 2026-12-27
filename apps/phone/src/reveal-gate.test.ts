import { afterEach, describe, expect, it, vi } from "vitest";
import { createRevealGate, FIRST_CLIP_WAIT_MS } from "../www/reveal-gate.js";

/**
 * The Live view holds its typing while read aloud makes the first clip of a reply, then types as the voice starts. A
 * voice that never starts must not hold the text for good, so the hold ends by itself after FIRST_CLIP_WAIT_MS.
 */

afterEach(() => {
  vi.useRealTimers();
});

describe("createRevealGate", () => {
  it("waits about one and a half seconds for the first clip", () => {
    expect(FIRST_CLIP_WAIT_MS).toBe(1_500);
  });

  it("holds until it is opened, and runs onOpen once when the hold ends", () => {
    const onOpen = vi.fn();
    const gate = createRevealGate({ onOpen, setTimer: () => 1, clearTimer: () => undefined });
    gate.hold();
    expect(gate.held()).toBe(true);
    gate.open();
    expect(gate.held()).toBe(false);
    gate.open();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("opens by itself after the wait, so a voice that never starts cannot stop the text", () => {
    vi.useFakeTimers();
    const onOpen = vi.fn();
    const gate = createRevealGate({ onOpen });
    gate.hold();
    vi.advanceTimersByTime(FIRST_CLIP_WAIT_MS - 1);
    expect(gate.held()).toBe(true);
    expect(onOpen).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(gate.held()).toBe(false);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("does nothing when opened without a hold", () => {
    const onOpen = vi.fn();
    const gate = createRevealGate({ onOpen, setTimer: () => 1, clearTimer: () => undefined });
    gate.open();
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("keeps one timer for a hold that is asked for twice, and holds again for the next reply", () => {
    const timers: Array<() => void> = [];
    const onOpen = vi.fn();
    const gate = createRevealGate({
      onOpen,
      setTimer: (fn: () => void) => (timers.push(fn), timers.length),
      clearTimer: () => undefined,
    });
    gate.hold();
    gate.hold();
    expect(timers).toHaveLength(1);
    gate.open();
    gate.hold();
    expect(gate.held()).toBe(true);
    expect(timers).toHaveLength(2);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
