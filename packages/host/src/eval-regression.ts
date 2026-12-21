import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface EvalRegressionRecord {
  ts: number;
  suite: string;
  taskId: string;
  model: string;
  passed: boolean;
  tokens: number;
  latencyMs: number;
  costUsd: number;
}

export interface EvalModelSummary {
  model: string;
  runs: number;
  passRate: number;
  avgTokens: number;
  avgLatencyMs: number;
  avgCostUsd: number;
}

function evalFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "eval-history.jsonl");
}

/** Append an A/B prompt/model regression eval result to JSONL history (A-080). */
export function recordEvalRegression(rec: EvalRegressionRecord, filePath = evalFile()): void {
  appendFileSync(filePath, `${JSON.stringify(rec)}\n`, "utf8");
}

/** Aggregate pass@1, avg tokens, latency, and cost per model (A-080). */
export function summarizeEvalRegressions(filePath = evalFile()): EvalModelSummary[] {
  if (!existsSync(filePath)) return [];
  const buckets = new Map<
    string,
    { runs: number; passes: number; tokens: number; latency: number; cost: number }
  >();
  for (const line of readFileSync(filePath, "utf8").split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const r = JSON.parse(line) as EvalRegressionRecord;
      const cur = buckets.get(r.model) ?? { runs: 0, passes: 0, tokens: 0, latency: 0, cost: 0 };
      cur.runs += 1;
      if (r.passed) cur.passes += 1;
      cur.tokens += Number(r.tokens || 0);
      cur.latency += Number(r.latencyMs || 0);
      cur.cost += Number(r.costUsd || 0);
      buckets.set(r.model, cur);
    } catch {
      /* skip malformed line */
    }
  }
  return [...buckets.entries()]
    .map(([model, b]) => ({
      model,
      runs: b.runs,
      passRate: Math.round((b.passes / b.runs) * 1000) / 10,
      avgTokens: Math.round(b.tokens / b.runs),
      avgLatencyMs: Math.round(b.latency / b.runs),
      avgCostUsd: Math.round((b.cost / b.runs) * 10000) / 10000,
    }))
    .sort((a, b) => b.passRate - a.passRate || a.avgCostUsd - b.avgCostUsd);
}
