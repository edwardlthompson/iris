import { afterEach, describe, expect, it } from "vitest";
import { clearCreditHolds, creditHolds } from "./credit-memory.js";
import { applyUsageHolds, holdsFromUsage, type HoldProduct } from "./quota-holds.js";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 10, 29, 3, 30);
const READ_AT = NOW - MINUTE;

afterEach(() => clearCreditHolds());

function product(over: Partial<HoldProduct> & { id: string }): HoldProduct {
  return {
    name: "Antigravity · Claude/GPT",
    h5Left: 40,
    d7Left: 0,
    reset5h: null,
    reset7d: "5d 7h",
    asOf: READ_AT,
    ...over,
  };
}

describe("holdsFromUsage", () => {
  it("holds the Antigravity Claude family until its weekly reset, counted from the reading", () => {
    const [hold] = holdsFromUsage([product({ id: "agy-claude" })], NOW);
    expect(hold).toMatchObject({ quota: "ag-claudegpt", until: READ_AT + 5 * DAY + 7 * HOUR });
    expect(hold?.note).toContain("out of quota until");
  });

  it("holds until the later reset when both windows are empty", () => {
    const [hold] = holdsFromUsage(
      [product({ id: "agy-claude", h5Left: 0, reset5h: "2h 30m" })],
      NOW,
    );
    expect(hold?.until).toBe(READ_AT + 5 * DAY + 7 * HOUR);
  });

  it("holds on the 5-hour reset alone when only the 5-hour window is empty", () => {
    const [hold] = holdsFromUsage(
      [product({ id: "agy-claude", h5Left: 0, reset5h: "2h 30m", d7Left: 50 })],
      NOW,
    );
    expect(hold?.until).toBe(READ_AT + 2 * HOUR + 30 * MINUTE);
  });

  it("holds nothing while the family has quota in both windows", () => {
    expect(holdsFromUsage([product({ id: "agy-gemini", d7Left: 66, h5Left: 100 })], NOW)).toEqual(
      [],
    );
  });

  it("holds nothing when an empty window has no known reset time", () => {
    expect(holdsFromUsage([product({ id: "agy-claude", reset7d: "period" })], NOW)).toEqual([]);
  });

  it("counts from now when the reading carries no time", () => {
    const [hold] = holdsFromUsage(
      [
        product({
          id: "claude",
          name: "Claude Code",
          h5Left: 0,
          d7Left: 94,
          reset5h: "2h 32m",
          asOf: null,
        }),
      ],
      NOW,
    );
    expect(hold).toMatchObject({ quota: "claude", until: NOW + 2 * HOUR + 32 * MINUTE });
  });

  it("maps Cursor to its own model family and ignores products it does not route", () => {
    const [cursor] = holdsFromUsage(
      [product({ id: "cursor", name: "Cursor", h5Left: null, d7Left: 0, reset7d: "2d 10h" })],
      NOW,
    );
    expect(cursor?.quota).toBe("cursor");
    expect(
      holdsFromUsage(
        [
          product({
            id: "grok-cli",
            name: "Grok Build",
            h5Left: null,
            d7Left: null,
            reset7d: null,
          }),
        ],
        NOW,
      ),
    ).toEqual([]);
  });
});

describe("applyUsageHolds", () => {
  it("holds every model in the family in the ladder until the reset", () => {
    applyUsageHolds([product({ id: "agy-claude" })], NOW);
    const held = creditHolds(NOW);
    expect(Object.keys(held)).toEqual(
      expect.arrayContaining(["ag:claude", "ag:claude-opus-5.5:high", "ag:gpt-oss-120b"]),
    );
    expect(held["ag:claude"]).toBe(Math.ceil((READ_AT + 5 * DAY + 7 * HOUR - NOW) / MINUTE));
  });

  it("leaves the other families alone", () => {
    applyUsageHolds([product({ id: "agy-claude" })], NOW);
    expect(Object.keys(creditHolds(NOW))).not.toContain("ag:flash");
  });
});
