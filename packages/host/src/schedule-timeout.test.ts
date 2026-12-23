import { describe, expect, it } from "vitest";
import {
  DEFAULT_SCHEDULE_TIMEOUT_SEC,
  SWEEP_SCHEDULE_TIMEOUT_SEC,
  scheduleTimeoutSec,
} from "./schedule-timeout.js";

const everyRepoBot = { mode: "repo", repoScope: "all" } as const;
const chatBot = { mode: "chat" } as const;

describe("scheduleTimeoutSec", () => {
  it("keeps the owner's timeoutSec when one is set", () => {
    expect(scheduleTimeoutSec({ timeoutSec: 120 }, everyRepoBot)).toBe(120);
  });

  it("gives a bot that reads every repo one hour when no timeout is set", () => {
    expect(SWEEP_SCHEDULE_TIMEOUT_SEC).toBe(3600);
    expect(scheduleTimeoutSec({}, everyRepoBot)).toBe(3600);
  });

  it("keeps 240 seconds for other bots and for a schedule with no bot", () => {
    expect(DEFAULT_SCHEDULE_TIMEOUT_SEC).toBe(240);
    expect(scheduleTimeoutSec({}, chatBot)).toBe(240);
    expect(scheduleTimeoutSec({}, undefined)).toBe(240);
  });

  it("treats a repo bot locked to one repo as an ordinary bot", () => {
    expect(scheduleTimeoutSec({}, { mode: "repo", repoScope: "locked" })).toBe(240);
  });

  it("ignores a zero or non-finite timeout", () => {
    expect(scheduleTimeoutSec({ timeoutSec: 0 }, chatBot)).toBe(240);
    expect(scheduleTimeoutSec({ timeoutSec: Number.NaN }, everyRepoBot)).toBe(3600);
  });
});
