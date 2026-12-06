import { describe, expect, it } from "vitest";
import {
  MAX_RUNS_PER_HOUR,
  MAX_RUNS_PER_ROUTINE_PER_HOUR,
  RunLimiter,
  SCHEDULED_MIN_GAP_MS,
} from "./limits.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe("routine limits", () => {
  it("uses the numbers in the spec: 5 minutes, 200 a routine, 300 in total", () => {
    expect([SCHEDULED_MIN_GAP_MS, MAX_RUNS_PER_ROUTINE_PER_HOUR, MAX_RUNS_PER_HOUR]).toEqual([
      5 * MINUTE,
      200,
      300,
    ]);
  });
});

describe("RunLimiter", () => {
  it("allows a scheduled run only once five minutes have passed since the last one", () => {
    const limiter = new RunLimiter();
    const last = 10 * HOUR;
    expect(
      limiter.check("r1", last + SCHEDULED_MIN_GAP_MS - 1, { scheduled: true, lastRunAt: last }).ok,
    ).toBe(false);
    expect(
      limiter.check("r1", last + SCHEDULED_MIN_GAP_MS, { scheduled: true, lastRunAt: last }).ok,
    ).toBe(true);
  });

  it("does not apply the five-minute gap to watch or GitHub runs", () => {
    const limiter = new RunLimiter();
    expect(limiter.check("r1", 1000, { scheduled: false, lastRunAt: 999 }).ok).toBe(true);
  });

  it("allows the 200th run of one routine in an hour, and refuses the 201st", () => {
    const limiter = new RunLimiter();
    for (let i = 0; i < MAX_RUNS_PER_ROUTINE_PER_HOUR; i += 1) {
      expect(limiter.check("r1", i, { scheduled: false }).ok).toBe(true);
      limiter.record("r1", i);
    }
    expect(limiter.check("r1", MAX_RUNS_PER_ROUTINE_PER_HOUR, { scheduled: false }).ok).toBe(false);
    expect(limiter.check("r2", MAX_RUNS_PER_ROUTINE_PER_HOUR, { scheduled: false }).ok).toBe(true);
  });

  it("allows the 300th run in an hour across all routines, and refuses the 301st", () => {
    const limiter = new RunLimiter();
    for (let i = 0; i < MAX_RUNS_PER_HOUR; i += 1) {
      const id = `r${i % 3}`; // three routines, so none reaches its own limit of 200
      expect(limiter.check(id, i, { scheduled: false }).ok).toBe(true);
      limiter.record(id, i);
    }
    expect(limiter.check("r9", MAX_RUNS_PER_HOUR, { scheduled: false }).ok).toBe(false);
  });

  it("stops counting a run once it is an hour old", () => {
    const limiter = new RunLimiter();
    for (let i = 0; i < MAX_RUNS_PER_ROUTINE_PER_HOUR; i += 1) limiter.record("r1", i);
    expect(limiter.check("r1", HOUR - 1, { scheduled: false }).ok).toBe(false);
    expect(limiter.check("r1", HOUR, { scheduled: false }).ok).toBe(true);
  });
});
