import { describe, expect, it } from "vitest";
import { describeCliMeter, fmtTokens } from "./usage-products.js";

const now = Date.UTC(2026, 10, 29, 16, 0);
const none = { turns: 0, tokens: 0, costUsd: 0 };

describe("describeCliMeter", () => {
  it("says the remaining figure is not reported when no reading is kept", () => {
    const meter = describeCliMeter({
      now,
      iris5h: none,
      iris7d: none,
      sinceLastSeen: null,
      parked: null,
      lastSeen: null,
    });
    expect(meter).toMatchObject({ h5Left: null, d7Left: null, stale: false, asOf: null });
    expect(meter.models).toMatch(/Remaining not reported by the CLI\./);
    expect(meter.models).toMatch(
      /Iris ran no turns in the last 5 h and no turns in the last 7 d\./,
    );
  });

  it("shows a kept reading as old, with its time and the turns Iris ran since", () => {
    const seenAt = now - 3 * 60 * 60_000;
    const meter = describeCliMeter({
      now,
      iris5h: { turns: 1, tokens: 2_000, costUsd: 0 },
      iris7d: { turns: 4, tokens: 41_200, costUsd: 0 },
      sinceLastSeen: { turns: 1, tokens: 2_000, costUsd: 0 },
      parked: null,
      lastSeen: { at: seenAt, h5Left: null, d7Left: 55, reset5h: null, reset7d: "period" },
    });
    expect(meter).toMatchObject({ d7Left: 55, stale: true, asOf: seenAt });
    expect(meter.models).toMatch(/Last seen 7 d 55% left, at \d{1,2}:\d{2}( [AP]M)?\./);
    expect(meter.models).toMatch(/Since then Iris ran 1 turn, 2\.0k tokens\./);
    expect(meter.models).toMatch(/4 turns, 41\.2k tokens in the last 7 d\./);
  });

  it("keeps a reading a few minutes old unmarked, and marks it stale once it is five minutes old", () => {
    const base = { now, iris5h: none, iris7d: none, sinceLastSeen: null, parked: null };
    const seenMinutesAgo = (minutes: number) => ({
      at: now - minutes * 60_000,
      h5Left: null,
      d7Left: 55,
      reset5h: null,
      reset7d: "period",
    });
    expect(describeCliMeter({ ...base, lastSeen: seenMinutesAgo(2) })).toMatchObject({
      d7Left: 55,
      stale: false,
    });
    expect(describeCliMeter({ ...base, lastSeen: seenMinutesAgo(6) })).toMatchObject({
      d7Left: 55,
      stale: true,
    });
  });

  it("names a parked leg and when it tries again", () => {
    const meter = describeCliMeter({
      now,
      iris5h: none,
      iris7d: none,
      sinceLastSeen: null,
      parked: { kind: "exhausted", until: now + 60 * 60_000 },
      lastSeen: null,
    });
    expect(meter.models).toMatch(
      /Parked after a plan limit; tries again at \d{1,2}:\d{2}( [AP]M)?\./,
    );
  });

  it("treats a reading taken from the open app right now as live, not old", () => {
    const meter = describeCliMeter({
      now,
      iris5h: none,
      iris7d: none,
      sinceLastSeen: null,
      parked: null,
      lastSeen: { at: now, h5Left: 80, d7Left: 62, reset5h: "2h", reset7d: "period" },
      live: true,
      liveFrom: "chip",
    });
    expect(meter).toMatchObject({ h5Left: 80, d7Left: 62, stale: false });
    expect(meter.models).toMatch(/^Live from the open app: 5 h 80%, 7 d 62% left\./);
  });

  it("names a headless Cursor account reading as live from the account", () => {
    const meter = describeCliMeter({
      now,
      iris5h: none,
      iris7d: none,
      sinceLastSeen: null,
      parked: null,
      lastSeen: { at: now, h5Left: null, d7Left: 70, reset5h: null, reset7d: "period" },
      live: true,
      liveFrom: "account",
    });
    expect(meter).toMatchObject({ d7Left: 70, stale: false });
    expect(meter.models).toMatch(/^Live from Cursor account: 7 d 70% left\./);
  });

  it("calls a rate-limit pause a rate limit, not a plan limit", () => {
    const meter = describeCliMeter({
      now,
      iris5h: none,
      iris7d: none,
      sinceLastSeen: null,
      parked: { kind: "rate", until: now + 60_000 },
      lastSeen: null,
    });
    expect(meter.models).toMatch(/Parked after a rate limit/);
  });
});

describe("fmtTokens", () => {
  it("abbreviates thousands and millions", () => {
    expect(fmtTokens(950)).toBe("950");
    expect(fmtTokens(41_200)).toBe("41.2k");
    expect(fmtTokens(2_500_000)).toBe("2.5M");
  });
});
