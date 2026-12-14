/**
 * Token and cost totals for the cost leaderboard, by model and by effort level. Pure logic: it reads ledger entries and
 * returns rows, and never touches the file.
 */

/** One line of a breakdown: the turns, tokens and cost that one model or one effort level used in a window. */
export interface BreakdownRow {
  label: string;
  turns: number;
  tokens: number;
  costUsd: number;
}

export interface SpendEntry {
  costUsd?: number | undefined;
  turns?: number | undefined;
  totalTokens?: number | undefined;
  inputTokens?: number | undefined;
  outputTokens?: number | undefined;
}

/**
 * The tokens an entry spent. Its total token report (cache included, as the message's report shows it) when it has one,
 * otherwise input plus output, so entries written before the total was kept still count.
 */
export function entryTokens(entry: SpendEntry): number {
  const total = Number(entry.totalTokens || 0);
  if (total > 0) return total;
  return Math.max(0, Number(entry.inputTokens || 0)) + Math.max(0, Number(entry.outputTokens || 0));
}

/** Totals the entries under the label each one gets. The biggest token spend comes first. */
export function breakdownBy<T extends SpendEntry>(
  entries: T[],
  labelOf: (entry: T) => string,
): BreakdownRow[] {
  const rows = new Map<string, BreakdownRow>();
  for (const entry of entries) {
    const label = labelOf(entry);
    const row = rows.get(label) ?? { label, turns: 0, tokens: 0, costUsd: 0 };
    row.turns += Math.max(0, Number(entry.turns ?? 1));
    row.tokens += entryTokens(entry);
    row.costUsd += Math.max(0, Number(entry.costUsd || 0));
    rows.set(label, row);
  }
  return [...rows.values()].sort(
    (a, b) => b.tokens - a.tokens || b.costUsd - a.costUsd || a.label.localeCompare(b.label),
  );
}
