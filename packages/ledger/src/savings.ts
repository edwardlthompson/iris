/** Pure ladder-vs-Max savings andhistorical transcript cost replay math for @iris/ledger. */

export type TurnTokenSample = {
  inputTokens: number;
  outputTokens: number;
  actualUsd?: number;
  tier?: "savings" | "balanced" | "expensive";
};

export type SavingsEstimate = {
  turns: number;
  maxUsd: number;
  ladderUsd: number;
  savedUsd: number;
  savedPct: number;
};

const MAX_RATE = { inPerM: 5, outPerM: 25 };
const TIER_RATE: Record<
  NonNullable<TurnTokenSample["tier"]>,
  { inPerM: number; outPerM: number }
> = {
  savings: { inPerM: 0.25, outPerM: 1.25 },
  balanced: { inPerM: 1.0, outPerM: 5.0 },
  expensive: MAX_RATE,
};

function round4(n: number): number {
  return Math.round(Math.max(0, n) * 10_000) / 10_000;
}

/** Compare actual/ladder turn costs against running every turn on a Max frontier model. */
export function estimateLadderSavings(samples: readonly TurnTokenSample[]): SavingsEstimate {
  let maxUsd = 0;
  let ladderUsd = 0;
  for (const s of samples) {
    const inp = Math.max(0, Number(s.inputTokens) || 0);
    const out = Math.max(0, Number(s.outputTokens) || 0);
    const mCost = (inp / 1_000_000) * MAX_RATE.inPerM + (out / 1_000_000) * MAX_RATE.outPerM;
    // Rows written before the collapse carry "performance" or "max": they price as Balanced or Expensive.
    const raw = (s.tier ?? "balanced") as string;
    const tier = raw === "performance" ? "balanced" : raw === "max" ? "expensive" : raw;
    const rate = TIER_RATE[tier as NonNullable<TurnTokenSample["tier"]>] ?? TIER_RATE.balanced;
    const lCost =
      typeof s.actualUsd === "number" && s.actualUsd >= 0
        ? s.actualUsd
        : (inp / 1_000_000) * rate.inPerM + (out / 1_000_000) * rate.outPerM;
    maxUsd += Math.max(mCost, lCost);
    ladderUsd += lCost;
  }
  const saved = Math.max(0, maxUsd - ladderUsd);
  const pct = maxUsd > 0 ? Math.min(99, Math.round((saved / maxUsd) * 100)) : 0;
  return {
    turns: samples.length,
    maxUsd: round4(maxUsd),
    ladderUsd: round4(ladderUsd),
    savedUsd: round4(saved),
    savedPct: pct,
  };
}
