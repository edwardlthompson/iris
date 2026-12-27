/**
 * Router evaluation harness computing a cost-quality curve over thresholds (S93-07 / brief S92-07).
 * Pattern adapted from lm-sys/RouteLLM (Apache-2.0, commit 0b64fdafe049e596a3f5657c219329f24af24198; see NOTICE).
 */

export type RouterEvalFixture = {
  id: string;
  /** Estimated difficulty score in [0, 1]; prompts >= threshold route to the strong model. */
  difficultyScore: number;
  weakPass: boolean;
  weakCostUsd: number;
  strongPass: boolean;
  strongCostUsd: number;
};

export type ThresholdEvalResult = {
  threshold: number;
  total: number;
  weakCount: number;
  strongCount: number;
  strongRate: number;
  passRate: number;
  totalCostUsd: number;
  avgCostUsd: number;
};

export const DEFAULT_ROUTER_EVAL_FIXTURES: readonly RouterEvalFixture[] = Object.freeze([
  {
    id: "typo-readme",
    difficultyScore: 0.1,
    weakPass: true,
    weakCostUsd: 0.002,
    strongPass: true,
    strongCostUsd: 0.04,
  },
  {
    id: "rename-helper",
    difficultyScore: 0.2,
    weakPass: true,
    weakCostUsd: 0.003,
    strongPass: true,
    strongCostUsd: 0.045,
  },
  {
    id: "unit-test-add",
    difficultyScore: 0.35,
    weakPass: true,
    weakCostUsd: 0.004,
    strongPass: true,
    strongCostUsd: 0.055,
  },
  {
    id: "css-flex-fix",
    difficultyScore: 0.42,
    weakPass: true,
    weakCostUsd: 0.004,
    strongPass: true,
    strongCostUsd: 0.06,
  },
  {
    id: "sql-query-tune",
    difficultyScore: 0.55,
    weakPass: false,
    weakCostUsd: 0.006,
    strongPass: true,
    strongCostUsd: 0.08,
  },
  {
    id: "race-condition",
    difficultyScore: 0.68,
    weakPass: false,
    weakCostUsd: 0.007,
    strongPass: true,
    strongCostUsd: 0.11,
  },
  {
    id: "multi-file-refactor",
    difficultyScore: 0.74,
    weakPass: false,
    weakCostUsd: 0.008,
    strongPass: true,
    strongCostUsd: 0.14,
  },
  {
    id: "auth-audit",
    difficultyScore: 0.85,
    weakPass: false,
    weakCostUsd: 0.009,
    strongPass: true,
    strongCostUsd: 0.18,
  },
  {
    id: "scheduler-deadlock",
    difficultyScore: 0.91,
    weakPass: false,
    weakCostUsd: 0.01,
    strongPass: true,
    strongCostUsd: 0.22,
  },
  {
    id: "crypto-migration",
    difficultyScore: 0.96,
    weakPass: false,
    weakCostUsd: 0.012,
    strongPass: true,
    strongCostUsd: 0.26,
  },
]);

function round4(n: number): number {
  return Math.round(n * 10_000) / 10_000;
}

/** Evaluates pass rate and cost for a single routing threshold. */
export function evaluateRouterThreshold(
  fixtures: readonly RouterEvalFixture[],
  threshold: number,
): ThresholdEvalResult {
  const total = fixtures.length;
  if (total === 0) {
    return {
      threshold,
      total: 0,
      weakCount: 0,
      strongCount: 0,
      strongRate: 0,
      passRate: 0,
      totalCostUsd: 0,
      avgCostUsd: 0,
    };
  }
  let weakCount = 0;
  let strongCount = 0;
  let passed = 0;
  let totalCostUsd = 0;
  for (const fx of fixtures) {
    const useStrong = fx.difficultyScore >= threshold;
    if (useStrong) {
      strongCount += 1;
      if (fx.strongPass) passed += 1;
      totalCostUsd += fx.strongCostUsd;
    } else {
      weakCount += 1;
      if (fx.weakPass) passed += 1;
      totalCostUsd += fx.weakCostUsd;
    }
  }
  return {
    threshold,
    total,
    weakCount,
    strongCount,
    strongRate: round4(strongCount / total),
    passRate: round4(passed / total),
    totalCostUsd: round4(totalCostUsd),
    avgCostUsd: round4(totalCostUsd / total),
  };
}

/** Evaluates a cost-quality curve across multiple thresholds, ordered low-to-high. */
export function evaluateCostQualityCurve(
  fixtures: readonly RouterEvalFixture[],
  thresholds: readonly number[],
): ThresholdEvalResult[] {
  return [...thresholds]
    .sort((a, b) => a - b)
    .map((threshold) => evaluateRouterThreshold(fixtures, threshold));
}
