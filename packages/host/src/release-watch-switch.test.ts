import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createReleaseWatchSwitch, readReleaseWatchChoice } from "./release-watch-switch.js";

let dir = "";
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "iris-release-watch-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function fakeWatch() {
  const stop = vi.fn();
  const start = vi.fn(() => stop);
  return { start, stop };
}

describe("release watch switch", () => {
  it("is off with nothing saved, so a fresh host does not ask GitHub", () => {
    const { start } = fakeWatch();
    const sw = createReleaseWatchSwitch({ stateFile: join(dir, "release-watch.json"), start });
    sw.resume();
    expect(start).not.toHaveBeenCalled();
    expect(sw.status()).toEqual({ on: false });
  });

  it("starts the watch when the owner switches it on, and stops it when switched off", () => {
    const { start, stop } = fakeWatch();
    const sw = createReleaseWatchSwitch({ stateFile: join(dir, "release-watch.json"), start });
    expect(sw.set(true)).toEqual({ on: true });
    expect(start).toHaveBeenCalledTimes(1);
    expect(sw.set(false)).toEqual({ on: false });
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("does not start a second watch when switched on twice", () => {
    const { start } = fakeWatch();
    const sw = createReleaseWatchSwitch({ stateFile: join(dir, "release-watch.json"), start });
    sw.set(true);
    sw.set(true);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it("keeps the choice across a restart, and resumes it on the next start", () => {
    const file = join(dir, "release-watch.json");
    const first = fakeWatch();
    createReleaseWatchSwitch({ stateFile: file, start: first.start }).set(true);
    expect(readReleaseWatchChoice(file)).toBe(true);

    const second = fakeWatch();
    createReleaseWatchSwitch({ stateFile: file, start: second.start }).resume();
    expect(second.start).toHaveBeenCalledTimes(1);
  });

  it("reads a file that is not valid as off", () => {
    const file = join(dir, "release-watch.json");
    writeFileSync(file, "not json");
    expect(readReleaseWatchChoice(file)).toBe(false);
  });

  it("is no longer switched by the IRIS_RELEASE_WATCH variable", () => {
    const { start } = fakeWatch();
    const prior = process.env.IRIS_RELEASE_WATCH;
    process.env.IRIS_RELEASE_WATCH = "1";
    try {
      const sw = createReleaseWatchSwitch({ stateFile: join(dir, "release-watch.json"), start });
      sw.resume();
      expect(start).not.toHaveBeenCalled();
    } finally {
      if (prior === undefined) delete process.env.IRIS_RELEASE_WATCH;
      else process.env.IRIS_RELEASE_WATCH = prior;
    }
  });
});
