import fs from "node:fs";
import path from "node:path";
import { irisHome } from "./iris-home.js";
import { jsonObject, readStateFile } from "./state-file.js";

export interface ModelHarnessStat {
  runs: number;
  passes: number;
  passRate: number;
  avgSteps: number;
  avgCostUsd: number;
  lastAt: number;
}

const defaultPath = (): string => path.join(irisHome(), "harness-bench.json");

export function readHarnessScores(filePath = defaultPath()): Record<string, ModelHarnessStat> {
  // Rule R-02: recordHarnessScore writes these counts back with one more run, so an unreadable file is kept aside.
  return readStateFile(filePath, {} as Record<string, ModelHarnessStat>, (text) =>
    jsonObject<Record<string, ModelHarnessStat>>(text),
  );
}

/** Record empirical pass/steps/cost for a model inside Iris's own harness. */
export function recordHarnessScore(
  modelId: string,
  passed: boolean,
  steps: number,
  costUsd: number,
  filePath = defaultPath(),
): ModelHarnessStat {
  const cleanId = String(modelId || "unknown").replace(/^pool:/, "");
  const all = filePath === defaultPath() && process.env.VITEST ? {} : readHarnessScores(filePath);
  const prev = all[cleanId] || {
    runs: 0,
    passes: 0,
    passRate: 0,
    avgSteps: 0,
    avgCostUsd: 0,
    lastAt: 0,
  };
  const runs = prev.runs + 1;
  const passes = prev.passes + (passed ? 1 : 0);
  const next: ModelHarnessStat = {
    runs,
    passes,
    passRate: Number((passes / runs).toFixed(3)),
    avgSteps: Number(((prev.avgSteps * prev.runs + steps) / runs).toFixed(2)),
    avgCostUsd: Number(((prev.avgCostUsd * prev.runs + costUsd) / runs).toFixed(4)),
    lastAt: Date.now(),
  };
  if (filePath !== defaultPath() || !process.env.VITEST) {
    all[cleanId] = next;
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(all, null, 2), "utf8");
  }
  return next;
}

/**
 * Adjust live benchmark category ladders using empirical Iris harness pass rates once a model
 * has >= 3 recorded runs, promoting reliable models and demoting models that loop/fail.
 */
export function applySelfBenchToLadders<
  T extends Record<string, Record<string, number> | undefined>,
>(ladders: T | undefined, filePath = defaultPath()): T | undefined {
  if (!ladders) return ladders;
  const scores = readHarnessScores(filePath);
  const entries = Object.entries(scores).filter(([, s]) => s.runs >= 3);
  if (!entries.length) return ladders;

  const out: Record<string, Record<string, number> | undefined> = { ...ladders };
  for (const cat of ["aa_coding_agent", "aa_frontiercode", "aa_agentic", "aa_terminal_bench"]) {
    const board = out[cat];
    if (!board) continue;
    const nextBoard = { ...board };
    for (const [modelId, stat] of entries) {
      const key = modelId.replace(/^(?:venice|pool)\//, "").toLowerCase();
      for (const k of Object.keys(nextBoard)) {
        if (k.toLowerCase().includes(key) || key.includes(k.toLowerCase())) {
          const delta = stat.passRate >= 0.8 ? 6 : stat.passRate < 0.5 ? -12 : 0;
          nextBoard[k] = Math.max(0, (nextBoard[k] ?? 0) + delta);
        }
      }
    }
    out[cat] = nextBoard;
  }
  return out as T;
}

/** Complexity adjustment (-5..+10) from Iris's own pass/fail history for a model. */
export function complexityBiasForModel(modelId: string, filePath = defaultPath()): number {
  const cleanId = String(modelId || "").replace(/^pool:/, "");
  const all = filePath === defaultPath() && process.env.VITEST ? {} : readHarnessScores(filePath);
  const stat = all[cleanId];
  if (!stat || stat.runs < 3) return 0;
  if (stat.passRate < 0.5) return 10;
  if (stat.runs >= 5 && stat.passRate >= 0.9) return -5;
  return 0;
}
