import { describe, expect, it } from "vitest";
import { hasActiveCliRun, stopCliRuns, trackCliRun } from "./cli-active-run.js";

describe("running command-line turns", () => {
  it("cancels every running turn when Stop is pressed", () => {
    expect(hasActiveCliRun()).toBe(false);
    let a = 0;
    let b = 0;
    const endA = trackCliRun(() => {
      a += 1;
    });
    const endB = trackCliRun(() => {
      b += 1;
    });
    expect(hasActiveCliRun()).toBe(true);
    expect(stopCliRuns()).toBe(2);
    expect([a, b]).toEqual([1, 1]);
    endA();
    endB();
    expect(hasActiveCliRun()).toBe(false);
  });

  it("forgets a turn once it has ended, so Stop no longer reaches it", () => {
    const endA = trackCliRun(() => undefined);
    const endB = trackCliRun(() => undefined);
    endA();
    expect(stopCliRuns()).toBe(1);
    endB();
  });
});
