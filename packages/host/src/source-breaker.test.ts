import { describe, expect, it } from "vitest";
import { BREAKER_COOLDOWN_MS, checkSourceBudget, createSourceBreaker } from "./source-breaker.js";

describe("per-source circuit breaker and budget (S93-09 / model-router Apache-2.0)", () => {
  it("opens after three failures in an hour and closes after the cooldown hour", () => {
    let clock = 1_000_000;
    const breaker = createSourceBreaker({ now: () => clock });

    expect(breaker.recordFailure("vendor:google").open).toBe(false);
    clock += 60_000;
    expect(breaker.recordFailure("vendor:google").open).toBe(false);
    clock += 60_000;
    const opened = breaker.recordFailure("vendor:google");
    expect(opened.open).toBe(true);
    expect(breaker.canCall("vendor:google")).toBe(false);
    expect(breaker.canCall("leg:claude")).toBe(true);

    clock += BREAKER_COOLDOWN_MS - 1;
    expect(breaker.canCall("vendor:google")).toBe(false);

    clock += 1;
    expect(breaker.canCall("vendor:google")).toBe(true);
    expect(breaker.status("vendor:google").open).toBe(false);
  });

  it("refuses at the monthly source cap and passes when under or null", () => {
    expect(checkSourceBudget({ source: "pool", spentUsd: 100, monthlyCapUsd: null })).toEqual({
      ok: true,
      remainingUsd: null,
    });
    expect(checkSourceBudget({ source: "pool", spentUsd: 9.99, monthlyCapUsd: 10 })).toEqual({
      ok: true,
      remainingUsd: 0.01,
    });
    const hit = checkSourceBudget({ source: "pool", spentUsd: 10, monthlyCapUsd: 10 });
    expect(hit.ok).toBe(false);
    if (!hit.ok) expect(hit.reason).toContain("pool");
  });
});
