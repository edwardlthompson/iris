import { describe, expect, it } from "vitest";
import { CURSOR_QUOTA_TTL_MS, parsePeriodUsage, resetCursorQuotaCache } from "./cursor.js";
import { leftFromUsedPct } from "./types.js";

describe("the Grok Build (Cursor) reading", () => {
  it("is kept no longer than a minute, so the dial never reads more than a minute old", () => {
    expect(CURSOR_QUOTA_TTL_MS).toBeLessThanOrEqual(60_000);
  });
});

describe("leftFromUsedPct", () => {
  it("maps used percent to remaining", () => {
    expect(leftFromUsedPct(46.4)).toBe(54);
    expect(leftFromUsedPct(0)).toBe(100);
    expect(leftFromUsedPct(100)).toBe(0);
  });
});

describe("parsePeriodUsage", () => {
  const now = Date.UTC(2026, 10, 29, 16, 0);

  it("reads totalPercentUsed and billing cycle end", () => {
    const r = parsePeriodUsage(
      {
        billingCycleEnd: String(now + 2 * 24 * 60 * 60_000),
        planUsage: { totalPercentUsed: 30 },
        displayMessage: "You've used 30%",
      },
      now,
      "state.vscdb",
      "a@b.co",
    );
    expect(r).toMatchObject({
      ok: true,
      method: "state.vscdb",
      email: "a@b.co",
      d7Left: 70,
      reset7d: "2d 0h",
      detail: "You've used 30%",
    });
  });

  it("fails clearly when the body is wrong", () => {
    const r = parsePeriodUsage({ planUsage: {} }, now, "env", null);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/totalPercentUsed/);
  });
});

describe("resetCursorQuotaCache", () => {
  it("is callable", () => {
    resetCursorQuotaCache();
  });
});
