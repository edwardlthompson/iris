import { describe, expect, it } from "vitest";
import { detectTailscaleMesh, sendWakeOnLan } from "./mesh-wol.js";
import { hapticKindFor } from "../../../apps/phone/www/haptics.js";
import { nextExitArm } from "../../../apps/phone/www/back-nav.js";

describe("Sprint D (Platform)", () => {
  it("D-005 & D-006: mesh-wol exports detectTailscaleMesh and sendWakeOnLan", async () => {
    expect(typeof detectTailscaleMesh).toBe("function");
    expect(typeof sendWakeOnLan).toBe("function");
    const bad = await sendWakeOnLan("invalid-mac");
    expect(bad.ok).toBe(false);
  });

  it("D-038: haptics maps send, turn_complete, error, and schedule_alert", () => {
    expect(hapticKindFor("send")).toBe("send");
    expect(hapticKindFor("turn_complete")).toBe("done");
    expect(hapticKindFor("error")).toBe("error");
    expect(hapticKindFor("schedule_alert")).toBe("attention");
  });

  it("D-044: back-nav double-tap exit arming works cleanly", () => {
    const first = nextExitArm(null, 1000);
    expect(first.leave).toBe(false);
    const second = nextExitArm(first.armedAt, 1500);
    expect(second.leave).toBe(true);
  });
});
