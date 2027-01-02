import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  OPEN_GATE,
  alertGateAllows,
  readAlertGate,
  setAlertMuted,
  setAlertSnooze,
} from "./alert-gate.js";

describe("alert gate: the schedule snooze and mute hold back phone alerts (GAP-09, PK-1)", () => {
  let dir = "";
  let file = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "alert-gate-"));
    file = join(dir, "alert-gate.json");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("lets alerts through when nothing is set", () => {
    expect(readAlertGate(file)).toEqual(OPEN_GATE);
    expect(alertGateAllows(readAlertGate(file), 1_000)).toBe(true);
  });

  it("holds alerts until the snooze ends, then lets them through again", () => {
    setAlertSnooze(5_000, file);
    const gate = readAlertGate(file);
    expect(alertGateAllows(gate, 4_999)).toBe(false);
    expect(alertGateAllows(gate, 5_000)).toBe(true);
  });

  it("holds every alert while muted, and releases them when unmuted", () => {
    setAlertMuted(true, file);
    expect(alertGateAllows(readAlertGate(file), Date.now())).toBe(false);
    setAlertMuted(false, file);
    expect(alertGateAllows(readAlertGate(file), Date.now())).toBe(true);
  });

  it("keeps the snooze when the mute changes, and the mute when the snooze changes", () => {
    setAlertSnooze(9_000, file);
    setAlertMuted(true, file);
    expect(readAlertGate(file)).toEqual({ snoozedUntil: 9_000, muted: true });
    setAlertSnooze(0, file);
    expect(readAlertGate(file)).toEqual({ snoozedUntil: 0, muted: true });
  });

  it("sets a damaged file aside, reads the gate as open, and keeps the damaged bytes (rule R-02)", () => {
    writeFileSync(file, "{not json");
    expect(readAlertGate(file)).toEqual(OPEN_GATE);
    const aside = readdirSync(dir).filter((f) => f.startsWith("alert-gate.json.unreadable-"));
    expect(aside).toHaveLength(1);
    expect(readFileSync(join(dir, aside[0] as string), "utf8")).toBe("{not json");
  });

  it("ignores a negative snooze time and a mute that is not true", () => {
    writeFileSync(file, JSON.stringify({ snoozedUntil: -5, muted: "yes" }));
    expect(readAlertGate(file)).toEqual(OPEN_GATE);
  });
});
