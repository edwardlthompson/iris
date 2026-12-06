import { describe, expect, it } from "vitest";
import {
  VENICE_RECHARGE_AT_USD,
  VENICE_RING_FULL_USD,
  veniceMeterFromBalance,
} from "./venice-featured.js";

describe("veniceMeterFromBalance", () => {
  it("shows remaining dollars instead of clamping at $10 = 100%", () => {
    const twenty = veniceMeterFromBalance(20);
    expect(twenty.remainingUsd).toBe(20);
    expect(twenty.models).toContain("$20.00");
    expect(twenty.d7Left).toBe(Math.round((20 / VENICE_RING_FULL_USD) * 100));
    expect(twenty.low).toBe(false);

    const twentyFive = veniceMeterFromBalance(25);
    expect(twentyFive.d7Left).toBe(100);
    expect(twentyFive.models).toContain("$25.00");
  });

  it(`flags a balance under the $${VENICE_RECHARGE_AT_USD} recharge floor`, () => {
    const low = veniceMeterFromBalance(8);
    expect(low.low).toBe(true);
    expect(low.models).toContain("recharge");
    expect(low.d7Left).toBe(Math.round((8 / VENICE_RING_FULL_USD) * 100));
  });

  it("does not invent a full meter when the balance is unknown", () => {
    expect(veniceMeterFromBalance(null)).toMatchObject({
      remainingUsd: null,
      d7Left: null,
      models: "Connected",
      low: false,
    });
  });
});
