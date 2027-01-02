/**
 * The eval gate (STR-13). It compares each model's pass rate now with a saved baseline and names every model whose rate
 * dropped by more than the tolerance. A model with no baseline is reported as new, never as a regression. The gate reads
 * summaries only; it does not run evals. Pass rates are percentages from 0 to 100, as summarizeEvalRegressions returns them.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import type { EvalModelSummary } from "./eval-regression.js";

/** A drop of more than this many percentage points fails the gate. */
export const EVAL_GATE_TOLERANCE = 2;

export type EvalGateResult = {
  ok: boolean;
  checked: number;
  regressions: Array<{ model: string; baseline: number; current: number; drop: number }>;
  newModels: string[];
};

export function evalPassRateGate(
  current: readonly EvalModelSummary[],
  baseline: readonly EvalModelSummary[],
  tolerance: number = EVAL_GATE_TOLERANCE,
): EvalGateResult {
  const base = new Map(baseline.map((b) => [b.model, b.passRate] as const));
  const regressions: EvalGateResult["regressions"] = [];
  const newModels: string[] = [];
  for (const c of current) {
    const was = base.get(c.model);
    if (was === undefined) {
      newModels.push(c.model);
      continue;
    }
    const drop = was - c.passRate;
    if (drop > tolerance) {
      regressions.push({
        model: c.model,
        baseline: was,
        current: c.passRate,
        drop: Math.round(drop * 10) / 10,
      });
    }
  }
  return { ok: regressions.length === 0, checked: current.length, regressions, newModels };
}

/** The saved baseline: IRIS_HOME/eval-baseline.json, or ~/.iris/eval-baseline.json when IRIS_HOME is unset. */
export function evalBaselineFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  return join(dir, "eval-baseline.json");
}

function isSummary(x: unknown): x is EvalModelSummary {
  if (!x || typeof x !== "object") return false;
  const o = x as Record<string, unknown>;
  return (
    typeof o.model === "string" && typeof o.passRate === "number" && Number.isFinite(o.passRate)
  );
}

/** The saved baseline, or null when none is saved. A file that is not a list of model summaries throws. */
export function loadEvalBaseline(file = evalBaselineFile()): EvalModelSummary[] | null {
  if (!existsSync(file)) return null;
  const parsed: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(parsed) || !parsed.every(isSummary)) {
    throw new Error("eval-baseline.json is not a list of model summaries");
  }
  return parsed as EvalModelSummary[];
}

/** Writes the baseline through a temporary file, so a failed write never leaves half a file. */
export function saveEvalBaseline(
  summaries: readonly EvalModelSummary[],
  file = evalBaselineFile(),
): void {
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(summaries, null, 2)}\n`, "utf8");
  renameSync(tmp, file);
}
