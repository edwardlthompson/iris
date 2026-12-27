import { afterEach, describe, expect, it } from "vitest";
import {
  clearCreditHolds,
  creditHolds,
  creditHoldNotes,
  holdForCredits,
  holdUntil,
} from "./credit-memory.js";
import { applyUsageHolds, type HoldProduct } from "./quota-holds.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NOW = Date.UTC(2026, 11, 26, 16, 0);
const READ_AT = NOW - MINUTE;
const GEMINI_ROW = "ag:gemini-4-neon";
const USAGE_NOTE = "Antigravity · Gemini is out of quota until Dec 27, 12:18 AM.";

afterEach(() => clearCreditHolds());

/** The Gemini family as the usage reading gives it: both windows with quota left. */
function gemini(over: Partial<HoldProduct> = {}): HoldProduct {
  return {
    id: "agy-gemini",
    name: "Antigravity · Gemini",
    h5Left: 75,
    d7Left: 93,
    reset5h: "4h 26m",
    reset7d: "15h 42m",
    asOf: READ_AT,
    ...over,
  };
}

describe("a usage hold an older empty reading set is lifted once a fresh reading shows quota", () => {
  it("lifts a stale usage hold when the fresh reading shows both windows with quota left", () => {
    // An older reading had the family empty, so a usage hold runs until a reset that has not come yet.
    holdUntil(GEMINI_ROW, NOW + 8 * HOUR, USAGE_NOTE);
    expect(creditHolds(NOW)[GEMINI_ROW]).toBeGreaterThan(0);

    applyUsageHolds([gemini()], NOW);

    expect(creditHolds(NOW)[GEMINI_ROW]).toBeUndefined();
    expect(creditHoldNotes(NOW)[GEMINI_ROW]).toBeUndefined();
  });

  it("keeps the hold while a fresh reading still shows a window empty", () => {
    holdUntil(GEMINI_ROW, NOW + 8 * HOUR, USAGE_NOTE);

    applyUsageHolds([gemini({ h5Left: 0, reset5h: "2h 10m" })], NOW);

    expect(creditHolds(NOW)[GEMINI_ROW]).toBeGreaterThan(0);
  });

  it("keeps the hold when a window is unknown, so an unread window never clears it", () => {
    holdUntil(GEMINI_ROW, NOW + 8 * HOUR, USAGE_NOTE);

    applyUsageHolds([gemini({ d7Left: null })], NOW);

    expect(creditHolds(NOW)[GEMINI_ROW]).toBeGreaterThan(0);
  });

  it("keeps a hold for a family the reading does not include", () => {
    holdUntil(GEMINI_ROW, NOW + 8 * HOUR, USAGE_NOTE);

    applyUsageHolds([], NOW);

    expect(creditHolds(NOW)[GEMINI_ROW]).toBeGreaterThan(0);
  });

  it("does not lift a hold that came from a credit refusal, even when the reading shows quota", () => {
    holdForCredits(GEMINI_ROW, NOW, "Claude Code ran out of credits for this model.");

    applyUsageHolds([gemini()], NOW);

    expect(creditHolds(NOW)[GEMINI_ROW]).toBeGreaterThan(0);
  });
});
