import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  DEFAULT_NOTIFY_CHANNELS,
  categoryOf,
  readFilter,
  readNotifyChannels,
  serializeFilter,
} from "../www/live-filter.js";
import { shouldAlertTurnEvent } from "../www/briefing-card.js";
import { countUnreadAfter, formatBadgeCount } from "../www/read-state.js";
import { nextActionsBubbleHtml } from "../www/quick-chips.js";
import {
  confirmDangerBtnHtml,
  menuRowHtml,
  segControlHtml,
  sheetHeadHtml,
  switchRowHtml,
} from "../www/ui-primitives.js";
import { createSttStabilizer } from "../www/stt-stabilizer.js";
import { createSegmentAssembler } from "../www/voice-desktop.js";
import { computeMicLevels, micZoneOf } from "../www/mic-meter.js";

describe("UX-01 & UX-02: Live View categories and Notification Channels", () => {
  it("categorizes lifecycle, routing (tag + regex), errors, and proof receipts", () => {
    expect(CATEGORIES.map((c) => c.key)).toEqual([
      "lifecycle",
      "routing",
      "thinking",
      "prompts",
      "actions",
      "changes",
      "errors",
      "receipts",
      "others",
    ]);
    expect(categoryOf({ kind: "start" })).toBe("lifecycle");
    expect(categoryOf({ kind: "end" })).toBe("lifecycle");
    expect(categoryOf({ kind: "note", tag: "stage1", text: "pick" })).toBe("routing");
    expect(categoryOf({ kind: "note", text: "Failover Next: Gemini 4" })).toBe("routing");
    expect(categoryOf({ kind: "error", text: "boom" })).toBe("errors");
    expect(categoryOf({ kind: "result", ok: false })).toBe("errors");
    expect(categoryOf({ kind: "proof_receipt", summary: "ok" })).toBe("receipts");
  });

  it("migrates legacy v1 array filters keeping new v2 categories ON, while respecting v2 opt-outs", () => {
    const migrated = readFilter(JSON.stringify(["thinking", "actions"]));
    expect(migrated).toContain("thinking");
    expect(migrated).toContain("lifecycle");
    expect(migrated).toContain("routing");
    expect(migrated).toContain("errors");
    expect(migrated).toContain("receipts");
    const v2 = readFilter(serializeFilter(["thinking"]));
    expect(v2).toEqual(["thinking"]);
  });

  it("honors OD-6 notification channel defaults", () => {
    const ch = readNotifyChannels(null);
    expect(ch).toEqual(DEFAULT_NOTIFY_CHANNELS);
    expect(shouldAlertTurnEvent("turn_end" as never, { channels: ch })).toBe(false); // event name is turn_complete
    expect(shouldAlertTurnEvent("turn_complete", { channels: ch })).toBe(true);
    expect(shouldAlertTurnEvent("turn_failover", { channels: ch })).toBe(true);
    expect(shouldAlertTurnEvent("turn_start", { channels: ch })).toBe(false);
    expect(shouldAlertTurnEvent("routing_stage1", { channels: ch })).toBe(false);
    expect(shouldAlertTurnEvent("turn_start", { channels: { ...ch, turn_start: true } })).toBe(
      true,
    );
  });
});

describe("UX-04, UX-08, UX-09: Badges, Next-Step Bubble, UI Primitives", () => {
  it("formats badge counts and counts items strictly newer than lastReadAt", () => {
    expect(formatBadgeCount(0)).toBe("");
    expect(formatBadgeCount(7)).toBe("7");
    expect(formatBadgeCount(120)).toBe("99+");
    expect(countUnreadAfter([10, 20, 30, 40], 20)).toBe(2);
  });

  it("omits Next-Step Bubble when empty and renders max 3 chips when populated", () => {
    expect(nextActionsBubbleHtml([])).toBe("");
    const html = nextActionsBubbleHtml([
      { id: "1", label: "Fix CI", prompt: "fix", kind: "primary" },
      { id: "2", label: "Continue (2)", prompt: "cont", kind: "secondary" },
      { id: "3", label: "PR #84", prompt: "pr", kind: "secondary" },
      { id: "4", label: "Ignored", prompt: "x", kind: "secondary" },
    ]);
    expect(html).toContain("Fix CI");
    expect(html).toContain("uxNextChip primary");
    expect(html).not.toContain("Ignored");
  });

  it("renders accessible shared UI primitives", () => {
    expect(sheetHeadHtml({ title: "Settings", back: true })).toContain('aria-label="Back"');
    expect(menuRowHtml({ label: "Theme", value: "Cyberpunk", chevron: true })).toContain(
      "uxMenuChev",
    );
    expect(switchRowHtml({ label: "Alerts", checked: true, dataAttr: 'data-x="1"' })).toContain(
      'role="switch"',
    );
    expect(segControlHtml({ items: [{ id: "a", label: "A" }], active: "a" })).toContain(
      'aria-checked="true"',
    );
    expect(confirmDangerBtnHtml({ label: "Delete", armed: true })).toContain("Tap again to delete");
  });
});

describe("STT-03 & STT-08: LocalAgreement-2 stabilizer and green->yellow->red VU meter", () => {
  it("commits agreed prefix words and keeps unstable tail revisable", () => {
    const s = createSttStabilizer();
    expect(s.push("fix the failing")).toEqual({
      committed: "",
      tail: "fix the failing",
      full: "fix the failing",
    });
    expect(s.push("fix the failing test")).toEqual({
      committed: "fix the failing",
      tail: "test",
      full: "fix the failing test",
    });
    expect(s.finalize("fix the failing tests.")).toEqual({
      committed: "fix the failing tests.",
      tail: "",
      full: "fix the failing tests.",
    });
  });

  it("rolls back committed prefix on earlier word revisions instead of duplicating text", () => {
    const s = createSttStabilizer();
    s.push("Hello Iris please check");
    s.push("Hello Iris please check the");
    // Engine revises word 0 / word 1 -> must NOT append the whole sentence a second time.
    expect(s.push("Hi Iris please check the bug").full).toBe("Hi Iris please check the bug");
    // Repeated identical frames never duplicate.
    expect(s.push("Hi Iris please check the bug").full).toBe("Hi Iris please check the bug");
    expect(s.push("Hi Iris please check the bug").full).toBe("Hi Iris please check the bug");
    // Earlier partial word growth ("Hel" -> "Hello") stays clean.
    const s2 = createSttStabilizer();
    s2.push("Hel");
    s2.push("Hel");
    expect(s2.push("Hello Iris").full).toBe("Hello Iris");
  });

  it("assembles all sherpa-onnx segments across pauses instead of keeping only the last 4 words", () => {
    const asm = createSegmentAssembler();
    expect(
      asm.push({ segment: 0, text: "Hello Iris please check the build plan", is_final: false }),
    ).toBe("Hello Iris please check the build plan");
    expect(
      asm.push({ segment: 0, text: "Hello Iris please check the build plan", is_final: true }),
    ).toBe("Hello Iris please check the build plan");
    // Duplicate is_final for segment 0 must not duplicate.
    expect(
      asm.push({ segment: 0, text: "Hello Iris please check the build plan", is_final: true }),
    ).toBe("Hello Iris please check the build plan");
    expect(asm.push({ segment: 1, text: "", is_final: false })).toBe(
      "Hello Iris please check the build plan",
    );
    expect(asm.push({ segment: 1, text: "Then pause briefly", is_final: true })).toBe(
      "Hello Iris please check the build plan Then pause briefly",
    );
    expect(asm.push({ segment: 2, text: "Only four words left", is_final: false })).toBe(
      "Hello Iris please check the build plan Then pause briefly Only four words left",
    );
    expect(asm.finalize()).toBe(
      "Hello Iris please check the build plan Then pause briefly Only four words left",
    );
  });

  it("detects green/yellow/red zones and sample clipping accurately", () => {
    expect(micZoneOf(0.3)).toBe("green");
    expect(micZoneOf(0.75)).toBe("yellow");
    expect(micZoneOf(0.92)).toBe("red");
    const quiet = computeMicLevels(new Float32Array([0.05, -0.05, 0.02]));
    expect(quiet.clipping).toBe(false);
    const loud = computeMicLevels(new Float32Array([0.99, -0.5, 0.2]));
    expect(loud.clipping).toBe(true);
    expect(loud.peak).toBeCloseTo(0.99, 2);
  });
});
