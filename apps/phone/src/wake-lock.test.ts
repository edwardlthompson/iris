import { describe, expect, it, vi } from "vitest";
import { createKeepAwake } from "../www/wake-lock.js";

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A document stand-in: a visibility state, and listeners that a test can fire by hand. */
function fakeDoc(visibilityState: "visible" | "hidden") {
  const listeners: Array<{ type: string; fn: () => void }> = [];
  return {
    visibilityState,
    addEventListener(type: string, fn: () => void) {
      listeners.push({ type, fn });
    },
    removeEventListener(type: string, fn: () => void) {
      const i = listeners.findIndex((l) => l.type === type && l.fn === fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    fire(type: string) {
      for (const l of [...listeners]) if (l.type === type) l.fn();
    },
  };
}

/** A wake lock sentinel: release() is a spy, and systemReleases() plays the system letting it go. */
function fakeSentinel() {
  const onRelease: Array<() => void> = [];
  return {
    release: vi.fn(async () => undefined),
    addEventListener(type: string, fn: () => void) {
      if (type === "release") onRelease.push(fn);
    },
    systemReleases() {
      for (const fn of onRelease) fn();
    },
  };
}

describe("the screen lock is held while the page is visible and the setting is on", () => {
  it("asks for a screen lock when the page is visible and the setting is on", async () => {
    const sentinel = fakeSentinel();
    const wakeLock = { request: vi.fn(async () => sentinel) };
    const keep = createKeepAwake({ wakeLock, doc: fakeDoc("visible"), enabled: () => true });
    keep.start();
    await flush();
    expect(wakeLock.request).toHaveBeenCalledWith("screen");
    expect(keep.state()).toBe("held");
  });

  it("does nothing while the setting is off", async () => {
    const wakeLock = { request: vi.fn(async () => fakeSentinel()) };
    const keep = createKeepAwake({ wakeLock, doc: fakeDoc("visible"), enabled: () => false });
    keep.start();
    await flush();
    expect(wakeLock.request).not.toHaveBeenCalled();
    expect(keep.state()).toBe("off");
  });

  it("does not ask while the page is hidden, and asks once it shows", async () => {
    const doc = fakeDoc("hidden");
    const wakeLock = { request: vi.fn(async () => fakeSentinel()) };
    const keep = createKeepAwake({ wakeLock, doc, enabled: () => true });
    keep.start();
    await flush();
    expect(wakeLock.request).not.toHaveBeenCalled();
    doc.visibilityState = "visible";
    doc.fire("visibilitychange");
    await flush();
    expect(wakeLock.request).toHaveBeenCalledTimes(1);
  });

  it("asks again when the page shows after the system released the lock", async () => {
    const doc = fakeDoc("visible");
    const first = fakeSentinel();
    const wakeLock = {
      request: vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(fakeSentinel()),
    };
    const keep = createKeepAwake({ wakeLock, doc, enabled: () => true });
    keep.start();
    await flush();
    first.systemReleases();
    expect(keep.state()).toBe("waiting");
    doc.visibilityState = "hidden";
    doc.fire("visibilitychange");
    doc.visibilityState = "visible";
    doc.fire("visibilitychange");
    await flush();
    expect(wakeLock.request).toHaveBeenCalledTimes(2);
    expect(keep.state()).toBe("held");
  });

  it("releases the lock when the setting is turned off", async () => {
    let on = true;
    const sentinel = fakeSentinel();
    const keep = createKeepAwake({
      wakeLock: { request: vi.fn(async () => sentinel) },
      doc: fakeDoc("visible"),
      enabled: () => on,
    });
    keep.start();
    await flush();
    on = false;
    keep.sync();
    expect(sentinel.release).toHaveBeenCalledOnce();
    expect(keep.state()).toBe("off");
  });

  it("stops listening and lets go when it is stopped", async () => {
    const doc = fakeDoc("visible");
    const sentinel = fakeSentinel();
    const wakeLock = { request: vi.fn(async () => sentinel) };
    const keep = createKeepAwake({ wakeLock, doc, enabled: () => true });
    keep.start();
    await flush();
    keep.stop();
    expect(sentinel.release).toHaveBeenCalledOnce();
    doc.fire("visibilitychange");
    await flush();
    expect(wakeLock.request).toHaveBeenCalledTimes(1);
  });
});

describe("the wake lock fails quietly", () => {
  it("reports unsupported, without throwing, where there is no wake lock", () => {
    const keep = createKeepAwake({
      wakeLock: undefined,
      doc: fakeDoc("visible"),
      enabled: () => true,
    });
    expect(() => keep.start()).not.toThrow();
    expect(keep.state()).toBe("unsupported");
  });

  it("carries on when the system refuses the lock", async () => {
    const wakeLock = {
      request: vi.fn(async () => {
        throw new Error("NotAllowedError");
      }),
    };
    const keep = createKeepAwake({ wakeLock, doc: fakeDoc("visible"), enabled: () => true });
    keep.start();
    await flush();
    expect(keep.state()).toBe("waiting");
  });

  it("does not ask twice while a request is still pending", async () => {
    let answer: (value: unknown) => void = () => undefined;
    const wakeLock = { request: vi.fn(() => new Promise((resolve) => (answer = resolve))) };
    const keep = createKeepAwake({ wakeLock, doc: fakeDoc("visible"), enabled: () => true });
    keep.start();
    keep.sync();
    expect(wakeLock.request).toHaveBeenCalledTimes(1);
    answer(fakeSentinel());
    await flush();
    expect(keep.state()).toBe("held");
  });

  it("lets go of a lock that arrives after the page has hidden", async () => {
    const doc = fakeDoc("visible");
    const sentinel = fakeSentinel();
    let answer: (value: unknown) => void = () => undefined;
    const wakeLock = { request: vi.fn(() => new Promise((resolve) => (answer = resolve))) };
    const keep = createKeepAwake({ wakeLock, doc, enabled: () => true });
    keep.start();
    doc.visibilityState = "hidden";
    doc.fire("visibilitychange");
    answer(sentinel);
    await flush();
    expect(sentinel.release).toHaveBeenCalledOnce();
    expect(keep.state()).toBe("waiting");
  });
});
