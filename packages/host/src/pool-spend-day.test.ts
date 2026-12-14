import { describe, expect, it } from "vitest";
import {
  addPoolSpend,
  cloudRemainingUsd,
  emptyPoolSpend,
  normalizePoolSpend,
  poolDaySpendUsd,
  poolPathSpend,
} from "./pool-spend-day.js";

// BUILD_PLAN #30. The cloud (pool) spend keeps a day total and a total per model, beside the month total. A new day
// or a new month starts its own totals. Days and months are the host's local calendar, so these dates are built in
// local time and do not depend on the machine's time zone.
const NOON = new Date(2026, 11, 12, 12, 0);
const NEXT_DAY = new Date(2026, 11, 13, 8, 0);
const NEXT_MONTH = new Date(2027, 0, 2, 10, 0);

describe("pool spend by day and by model", () => {
  it("adds each cost to the month, the day and its model", () => {
    let rec = emptyPoolSpend(NOON);
    rec = addPoolSpend(rec, { usd: 0.5, tokens: 1000, model: "pool:venice/alpha" }, NOON);
    rec = addPoolSpend(rec, { usd: 0.25, tokens: 200, model: "pool:venice/alpha" }, NOON);
    rec = addPoolSpend(rec, { usd: 1, tokens: 50, model: "pool:venice/beta" }, NOON);
    expect(rec.spentUsd).toBeCloseTo(1.75);
    expect(poolDaySpendUsd(rec, NOON)).toBeCloseTo(1.75);
    expect(poolPathSpend(rec, NOON)).toEqual([
      { id: "pool:venice/alpha", usd: 0.75, tokens: 1200 },
      { id: "pool:venice/beta", usd: 1, tokens: 50 },
    ]);
  });

  it("counts a cost with no model in the day and month totals only", () => {
    const rec = addPoolSpend(emptyPoolSpend(NOON), { usd: 2 }, NOON);
    expect(poolDaySpendUsd(rec, NOON)).toBe(2);
    expect(poolPathSpend(rec, NOON)).toEqual([]);
  });

  it("starts a new day with no day spend, and keeps the month's total", () => {
    let rec = addPoolSpend(
      emptyPoolSpend(NOON),
      { usd: 2, tokens: 10, model: "pool:venice/alpha" },
      NOON,
    );
    expect(poolDaySpendUsd(rec, NEXT_DAY)).toBe(0);
    expect(poolPathSpend(rec, NEXT_DAY)).toEqual([]);
    rec = addPoolSpend(rec, { usd: 1, tokens: 5, model: "pool:venice/alpha" }, NEXT_DAY);
    expect(poolDaySpendUsd(rec, NEXT_DAY)).toBe(1);
    expect(rec.spentUsd).toBe(3);
  });

  it("starts a new month with no month or day spend", () => {
    const rec = addPoolSpend(emptyPoolSpend(NOON), { usd: 2 }, NOON);
    const next = normalizePoolSpend(rec, NEXT_MONTH);
    expect(next.spentUsd).toBe(0);
    expect(poolDaySpendUsd(rec, NEXT_MONTH)).toBe(0);
  });

  it("ignores a zero, negative or non-finite cost", () => {
    let rec = emptyPoolSpend(NOON);
    rec = addPoolSpend(rec, { usd: 0 }, NOON);
    rec = addPoolSpend(rec, { usd: -4 }, NOON);
    rec = addPoolSpend(rec, { usd: Number.NaN }, NOON);
    expect(rec.spentUsd).toBe(0);
  });

  it("reads a stored record that has no day fields as a fresh day", () => {
    const old = { month: "2026-12", spentUsd: 7 };
    expect(normalizePoolSpend(old, NOON)).toEqual({
      month: "2026-12",
      spentUsd: 7,
      day: "2026-12-12",
      dayUsd: 0,
      paths: {},
    });
    expect(normalizePoolSpend("not a record", NOON).spentUsd).toBe(0);
  });
});

describe("cloudRemainingUsd", () => {
  it("is null with no cap, and what is left of the cap otherwise", () => {
    expect(cloudRemainingUsd(null, 3)).toBeNull();
    expect(cloudRemainingUsd(10, 3.5)).toBe(6.5);
    expect(cloudRemainingUsd(10, 12)).toBe(0);
  });

  it("treats a cap of zero as no cap, so it never blocks", () => {
    expect(cloudRemainingUsd(0, 3)).toBeNull();
    expect(cloudRemainingUsd(0, 0)).toBeNull();
  });
});

describe("the day and the month follow the host's local calendar, not UTC", () => {
  it("ends a day at local midnight, even when that is already the next day in UTC", () => {
    const lateEvening = new Date(2026, 11, 12, 22, 30);
    const rec = addPoolSpend(
      emptyPoolSpend(lateEvening),
      { usd: 1, model: "pool:venice/alpha" },
      lateEvening,
    );
    expect(rec.day).toBe("2026-12-12");
    const justAfterMidnight = new Date(2026, 11, 13, 0, 30);
    expect(poolDaySpendUsd(rec, justAfterMidnight)).toBe(0);
    expect(poolPathSpend(rec, justAfterMidnight)).toEqual([]);
  });

  it("starts a month at local midnight on the first", () => {
    const lastEvening = new Date(2026, 11, 31, 22, 30);
    const rec = addPoolSpend(emptyPoolSpend(lastEvening), { usd: 2 }, lastEvening);
    expect(rec.month).toBe("2026-12");
    const newYear = new Date(2027, 0, 1, 0, 30);
    expect(normalizePoolSpend(rec, newYear)).toMatchObject({ month: "2027-01", spentUsd: 0 });
  });
});
