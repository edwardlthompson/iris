import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deliverLiveLadderSnapshot,
  requestLiveLadderSnapshot,
  setLadderSnapshotRequester,
  needsHostSnapshot,
} from "../www/ladder-live.js";

afterEach(() => {
  setLadderSnapshotRequester(null);
  vi.useRealTimers();
});

describe("the live ladder snapshot comes from the host over the link the apps already keep", () => {
  it("answers null at once when the link is not open, so the Model Ladder never waits for it", async () => {
    setLadderSnapshotRequester(() => false);
    await expect(requestLiveLadderSnapshot(2000)).resolves.toBeNull();
  });

  it("resolves with the snapshot the host sends back", async () => {
    const snap = { savedAt: 2, byCategory: {} };
    setLadderSnapshotRequester(() => {
      queueMicrotask(() => deliverLiveLadderSnapshot(snap));
      return true;
    });
    await expect(requestLiveLadderSnapshot(2000)).resolves.toBe(snap);
  });

  it("resolves null when the host does not answer in time", async () => {
    vi.useFakeTimers();
    setLadderSnapshotRequester(() => true);
    const pending = requestLiveLadderSnapshot(2000);
    vi.advanceTimersByTime(2000);
    await expect(pending).resolves.toBeNull();
  });

  it("ignores a reply that nothing asked for", () => {
    expect(() => deliverLiveLadderSnapshot({ savedAt: 1, byCategory: {} })).not.toThrow();
  });
});

describe("only the desktop app asks the host, since its bundled copy is the one copy that never refreshes", () => {
  it("asks from the desktop app", () => {
    expect(needsHostSnapshot({ desktop: true, capacitor: false })).toBe(true);
  });

  it("does not ask from Android, which takes each new copy with the host UI sync on connect", () => {
    expect(needsHostSnapshot({ desktop: false, capacitor: true })).toBe(false);
  });

  it("does not ask from a browser, which loads the copy from the host on each visit", () => {
    expect(needsHostSnapshot({ desktop: false, capacitor: false })).toBe(false);
  });
});
