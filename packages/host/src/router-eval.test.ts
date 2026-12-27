import { describe, expect, it } from "vitest";
import {
  DEFAULT_ROUTER_EVAL_FIXTURES,
  evaluateCostQualityCurve,
  evaluateRouterThreshold,
} from "./router-eval.js";

describe("router eval harness (S93-07 / RouteLLM Apache-2.0)", () => {
  it("reports cost and pass rate across three thresholds", () => {
    const curve = evaluateCostQualityCurve(DEFAULT_ROUTER_EVAL_FIXTURES, [0.9, 0.5, 0.2]);
    expect(curve).toHaveLength(3);
    expect(curve.map((p) => p.threshold)).toEqual([0.2, 0.5, 0.9]);

    const [aggressiveStrong, balanced, aggressiveWeak] = curve;
    expect(aggressiveStrong!.strongCount).toBe(9);
    expect(aggressiveStrong!.passRate).toBe(1);
    expect(balanced!.passRate).toBe(1);
    expect(balanced!.totalCostUsd).toBeLessThan(aggressiveStrong!.totalCostUsd);
    expect(aggressiveWeak!.passRate).toBe(0.6);
    expect(aggressiveWeak!.totalCostUsd).toBeLessThan(balanced!.totalCostUsd);
  });

  it("handles an empty fixture list safely", () => {
    expect(evaluateRouterThreshold([], 0.5)).toEqual({
      threshold: 0.5,
      total: 0,
      weakCount: 0,
      strongCount: 0,
      strongRate: 0,
      passRate: 0,
      totalCostUsd: 0,
      avgCostUsd: 0,
    });
  });
});
