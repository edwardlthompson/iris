/** Freehand design helpers: thin-harness frontier route preset & per-turn cost/time metrics per leg. */

export interface LegTurnMetric {
  leg: string;
  model: string;
  elapsedMs: number;
  costUsd?: number;
  totalTokens?: number;
}

export const THIN_HARNESS_FRONTIER_PRESET = {
  id: "thin-frontier",
  label: "Thin-Harness Frontier",
  model: "venice/claude-opus-5-5",
  maxSteps: 12,
  description: "Minimal-prompt thin harness delegating directly to a frontier model.",
} as const;

export function formatLegTurnMetric(m: LegTurnMetric): string {
  const sec = `${(Math.max(0, m.elapsedMs) / 1000).toFixed(1)}s`;
  const tok = m.totalTokens ? ` · ${m.totalTokens.toLocaleString()} tok` : "";
  const cost = m.costUsd ? ` · $${m.costUsd.toFixed(3)}` : "";
  return `${m.model} · ${m.leg} · ${sec}${tok}${cost}`;
}
