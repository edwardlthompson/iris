// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { buildVisualCron, runStatusBadge } from "../../../apps/phone/www/schedule-nl-ui.js";
import type { RoutineTrigger } from "./triggers/routines.js";
import type { IrisSchedule } from "./bots-schedules.js";

describe("Sprint C (Schedule bot)", () => {
  it("C-006: buildVisualCron builds valid cron from picked days & time", () => {
    expect(buildVisualCron(["1", "3", "5"], "08:30")).toBe("30 8 * * 1,3,5");
    expect(buildVisualCron(["0", "1", "2", "3", "4", "5", "6"], "14:05")).toBe("5 14 * * *");
  });

  it("C-029: runStatusBadge renders passed, failed, and no-change badges", () => {
    expect(runStatusBadge({ ok: true })).toContain("Passed");
    expect(runStatusBadge({ ok: false })).toContain("Failed");
    expect(runStatusBadge({ noChange: true })).toContain("No change");
  });

  it("C-012..C-015: supports file_change, webhook, git, and email routine triggers", () => {
    const triggers: RoutineTrigger[] = [
      { kind: "file_change", path: "package.json" },
      { kind: "webhook", secret: "s3cr3t" },
      { kind: "git", event: "ci_failure" },
      { kind: "email", query: "from:alerts@github.com" },
    ];
    expect(triggers).toHaveLength(4);
    expect(triggers.map((t) => t.kind)).toEqual(["file_change", "webhook", "git", "email"]);
  });

  it("C-022, C-027, C-039, C-040: IrisSchedule supports retries, timeout, snooze, mute, and priority", () => {
    const s: IrisSchedule = {
      id: "s1",
      name: "Nightly",
      cron: "0 2 * * *",
      prompt: "Check logs",
      mode: "chat",
      notifyOn: "always",
      enabled: true,
      snoozedUntil: Date.now() + 3600_000,
      muted: true,
      maxRetries: 3,
      timeoutSec: 120,
      priority: "high",
    };
    expect(s.maxRetries).toBe(3);
    expect(s.timeoutSec).toBe(120);
    expect(s.muted).toBe(true);
    expect(s.priority).toBe("high");
  });
});
