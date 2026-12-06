import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { saveSchedule } from "./bots-schedules.js";
import { createScheduleKeepAwake } from "./keep-awake.js";
import { startScheduleLoop } from "./schedule-runner.js";

/** A helper that stands in for the real one, and records whether it was stopped. */
type FakeHelper = { active: boolean; stopped: boolean; stop(): void };

function fakeHelper(): FakeHelper {
  const helper = {
    active: true,
    stopped: false,
    stop(): void {
      helper.active = false;
      helper.stopped = true;
    },
  };
  return helper;
}

describe("createScheduleKeepAwake", () => {
  it("starts one helper while a schedule is on, and stops it when the last one is off", () => {
    let on = false;
    const helpers: FakeHelper[] = [];
    const awake = createScheduleKeepAwake({
      anyEnabled: () => on,
      start: () => {
        const helper = fakeHelper();
        helpers.push(helper);
        return helper;
      },
    });
    awake.sync();
    expect(helpers).toHaveLength(0);
    expect(awake.active).toBe(false);

    on = true;
    awake.sync();
    awake.sync();
    expect(helpers).toHaveLength(1);
    expect(awake.active).toBe(true);

    on = false;
    awake.sync();
    expect(helpers[0]!.stopped).toBe(true);
    expect(awake.active).toBe(false);
  });

  it("starts a new helper when the one it has stops while a schedule is still on", () => {
    const helpers: FakeHelper[] = [];
    const awake = createScheduleKeepAwake({
      anyEnabled: () => true,
      start: () => {
        const helper = fakeHelper();
        helpers.push(helper);
        return helper;
      },
    });
    awake.sync();
    helpers[0]!.active = false;
    awake.sync();
    expect(helpers).toHaveLength(2);
    expect(awake.active).toBe(true);
  });

  it("stop() ends the helper", () => {
    const helper = fakeHelper();
    const awake = createScheduleKeepAwake({ anyEnabled: () => true, start: () => helper });
    awake.sync();
    awake.stop();
    expect(helper.stopped).toBe(true);
    expect(awake.active).toBe(false);
  });

  it("starts nothing while no schedule is on", () => {
    let starts = 0;
    const awake = createScheduleKeepAwake({
      anyEnabled: () => false,
      start: () => {
        starts += 1;
        return fakeHelper();
      },
    });
    awake.sync();
    awake.sync();
    expect(starts).toBe(0);
  });
});

describe("the schedule loop keeps the PC awake while a schedule is on", () => {
  let home = "";
  let savedHome: string | undefined;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "iris-schedule-awake-"));
    savedHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = home;
  });

  afterEach(() => {
    if (savedHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = savedHome;
    rmSync(home, { recursive: true, force: true });
  });

  // A cron that never matches, so the loop never runs a schedule during these tests.
  const neverDue = { name: "Rare", cron: "59 23 31 2 *", prompt: "Brief me" };

  it("starts a helper when a schedule is on, and stops it when the loop stops", () => {
    saveSchedule(neverDue);
    const helpers: FakeHelper[] = [];
    const stop = startScheduleLoop(undefined, {
      startKeepAwake: () => {
        const helper = fakeHelper();
        helpers.push(helper);
        return helper;
      },
    });
    expect(helpers).toHaveLength(1);
    stop();
    expect(helpers[0]!.stopped).toBe(true);
  });

  it("starts no helper when every schedule is off", () => {
    saveSchedule({ ...neverDue, enabled: false });
    const helpers: FakeHelper[] = [];
    const stop = startScheduleLoop(undefined, {
      startKeepAwake: () => {
        const helper = fakeHelper();
        helpers.push(helper);
        return helper;
      },
    });
    expect(helpers).toHaveLength(0);
    stop();
  });
});
