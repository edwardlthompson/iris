import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveSchedule, type IrisSchedule } from "./bots-schedules.js";
import { missedRunDue } from "./schedule-runner.js";

/** A local date-time in December 2026, the way a schedule's cron reads it. */
const at = (day: number, hour: number, minute = 0, second = 0): number =>
  new Date(2026, 11, day, hour, minute, second).getTime();

function daily(over: Partial<IrisSchedule> = {}): IrisSchedule {
  return {
    id: "s1",
    name: "Morning",
    cron: "0 7 * * *",
    prompt: "Brief me",
    mode: "chat",
    notifyOn: "always",
    enabled: true,
    enabledAt: at(1, 6),
    ...over,
  };
}

describe("missedRunDue", () => {
  it("a daily time missed this morning is due, at that time", () => {
    const due = missedRunDue(daily({ lastRunAt: at(3, 7, 0, 5) }), new Date(at(4, 9)));
    expect(due?.getTime()).toBe(at(4, 7));
  });

  it("is not due once a run has happened since that time", () => {
    expect(missedRunDue(daily({ lastRunAt: at(4, 7, 0, 5) }), new Date(at(4, 9)))).toBeNull();
  });

  it("is due when it has never run and was on before that time", () => {
    expect(missedRunDue(daily(), new Date(at(4, 9)))?.getTime()).toBe(at(4, 7));
  });

  it("is not due for a time before the schedule was switched on", () => {
    expect(missedRunDue(daily({ enabledAt: at(4, 8) }), new Date(at(4, 9)))).toBeNull();
  });

  it("a time more than 12 hours old is not caught up", () => {
    expect(missedRunDue(daily(), new Date(at(4, 20)))).toBeNull();
  });

  it("a time within 12 hours is caught up", () => {
    expect(missedRunDue(daily(), new Date(at(4, 18)))?.getTime()).toBe(at(4, 7));
  });

  it("an hourly schedule catches up its newest missed time only", () => {
    const hourly = daily({ cron: "0 * * * *", enabledAt: at(4, 0), lastRunAt: at(4, 3, 0, 5) });
    expect(missedRunDue(hourly, new Date(at(4, 9, 30)))?.getTime()).toBe(at(4, 9));
  });

  it("leaves the current minute to the schedule tick", () => {
    expect(missedRunDue(daily(), new Date(at(4, 7, 0, 30)))).toBeNull();
  });

  it("a disabled schedule is not caught up", () => {
    expect(missedRunDue(daily({ enabled: false }), new Date(at(4, 9)))).toBeNull();
  });

  it("a schedule saved before catch-up existed is not caught up", () => {
    expect(missedRunDue(daily({ enabledAt: undefined }), new Date(at(4, 9)))).toBeNull();
  });
});

describe("a schedule's on-time", () => {
  let home = "";
  let savedHome: string | undefined;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "iris-schedule-on-"));
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(home, { recursive: true, force: true });
  });

  const input = { name: "Morning", cron: "0 7 * * *", prompt: "Brief me" };

  it("a new schedule is on from the moment it is saved", () => {
    const before = Date.now();
    const saved = saveSchedule(input);
    expect(saved.enabledAt).toBeGreaterThanOrEqual(before);
  });

  it("saving an on schedule again keeps when it was switched on", () => {
    const saved = saveSchedule(input);
    const again = saveSchedule({ ...input, id: saved.id, cron: "0 8 * * *" });
    expect(again.enabledAt).toBe(saved.enabledAt);
  });

  it("switched off it has no on-time, and switched back on it starts again", () => {
    const saved = saveSchedule(input);
    const off = saveSchedule({ ...input, id: saved.id, enabled: false });
    expect(off.enabledAt).toBeUndefined();
    const before = Date.now();
    const on = saveSchedule({ ...input, id: saved.id, enabled: true });
    expect(on.enabledAt).toBeGreaterThanOrEqual(before);
  });
});
