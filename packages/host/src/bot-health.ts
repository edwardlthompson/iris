export type BotHealthEntry = {
  role?: string | undefined;
  ok?: boolean | undefined;
  costUsd?: number | undefined;
  timing?: { totalMs?: number | undefined } | undefined;
};

export interface BotHealthSummary {
  runs: number;
  successRate: number;
  avgCostUsd: number;
  avgMs: number;
  streak: number;
}

/** Summarize success rate, average cost/latency, and consecutive pass streak for a bot. */
export function summarizeBotHealth(entries: BotHealthEntry[]): BotHealthSummary {
  const botReplies = entries.filter((e) => e.role === "bot" || e.role === "schedule");
  const runs = botReplies.length;
  if (!runs) return { runs: 0, successRate: 1, avgCostUsd: 0, avgMs: 0, streak: 0 };

  let passes = 0;
  let totalCost = 0;
  let totalMs = 0;
  let timed = 0;
  for (const e of botReplies) {
    if (e.ok !== false) passes += 1;
    totalCost += Math.max(0, Number(e.costUsd || 0));
    if (typeof e.timing?.totalMs === "number" && e.timing.totalMs > 0) {
      totalMs += e.timing.totalMs;
      timed += 1;
    }
  }
  let streak = 0;
  for (let i = botReplies.length - 1; i >= 0; i -= 1) {
    if (botReplies[i]?.ok === false) break;
    streak += 1;
  }
  return {
    runs,
    successRate: Number((passes / runs).toFixed(2)),
    avgCostUsd: Number((totalCost / runs).toFixed(4)),
    avgMs: timed ? Math.round(totalMs / timed) : 0,
    streak,
  };
}
