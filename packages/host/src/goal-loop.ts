import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonObject, readStateFile } from "./state-file.js";

export interface GoalCriterion {
  id: string;
  label: string;
  passed: boolean;
  evidence?: string | undefined;
}

export interface GoalRunState {
  id: string;
  objective: string;
  budgetUsd: number;
  spentUsd: number;
  maxPasses: number;
  passCount: number;
  criteria: GoalCriterion[];
  status: "active" | "achieved" | "budget_exhausted" | "max_passes";
  updatedAt: number;
}

function goalFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "goal-runs.json");
}

function readAll(): Record<string, GoalRunState> {
  // Rule R-02: writeAll saves this map back, so an unreadable map is kept aside, never read as empty.
  return readStateFile(goalFile(), {} as Record<string, GoalRunState>, (text) =>
    jsonObject<Record<string, GoalRunState>>(text),
  );
}

function writeAll(map: Record<string, GoalRunState>): void {
  writeFileSync(goalFile(), JSON.stringify(map, null, 2), "utf8");
}

/** Create a self-evaluating `/goal` run with explicit rubric criteria and budget cap (A-008). */
export function createGoalRun(input: {
  id?: string | undefined;
  objective: string;
  criteria: string[];
  budgetUsd?: number | undefined;
  maxPasses?: number | undefined;
}): GoalRunState {
  const id = input.id || `goal-${Date.now()}`;
  const state: GoalRunState = {
    id,
    objective: input.objective.trim(),
    budgetUsd: Math.max(0.1, Number(input.budgetUsd ?? 250)),
    spentUsd: 0,
    maxPasses: Math.max(1, Math.floor(Number(input.maxPasses ?? 500))),
    passCount: 0,
    criteria: input.criteria
      .map((label, idx) => ({ id: `c${idx + 1}`, label: label.trim(), passed: false }))
      .filter((c) => c.label),
    status: "active",
    updatedAt: Date.now(),
  };
  const all = readAll();
  all[id] = state;
  writeAll(all);
  return state;
}

export function listGoalRuns(): GoalRunState[] {
  return Object.values(readAll()).sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Record one verification pass against rubric criteria and compute stop/continue status (A-008). */
export function recordGoalPass(
  id: string,
  update: {
    spentDeltaUsd?: number;
    results: Record<string, { passed: boolean; evidence?: string }>;
  },
): GoalRunState | null {
  const all = readAll();
  const cur = all[id];
  if (!cur) return null;
  cur.passCount += 1;
  cur.spentUsd =
    Math.round((cur.spentUsd + Math.max(0, update.spentDeltaUsd ?? 0)) * 10000) / 10000;
  for (const c of cur.criteria) {
    const r = update.results[c.id];
    if (r) {
      c.passed = Boolean(r.passed);
      if (r.evidence !== undefined) c.evidence = r.evidence;
    }
  }
  const allPassed = cur.criteria.length > 0 && cur.criteria.every((c) => c.passed);
  if (allPassed) cur.status = "achieved";
  else if (cur.spentUsd >= cur.budgetUsd) cur.status = "budget_exhausted";
  else if (cur.passCount >= cur.maxPasses) cur.status = "max_passes";
  else cur.status = "active";
  cur.updatedAt = Date.now();
  all[id] = cur;
  writeAll(all);
  return cur;
}

/** Formats a compact file-backed resume anchor for fresh-context loop passes (INSP-04 / INSP-19). */
export function formatGoalResumeAnchor(goal: GoalRunState): string {
  const done = goal.criteria.filter((c) => c.passed).length;
  const lines = [
    `Goal: ${goal.objective} [${goal.status}]`,
    `Progress: ${done}/${goal.criteria.length} criteria · pass ${goal.passCount}/${goal.maxPasses} · $${goal.spentUsd.toFixed(2)}/$${goal.budgetUsd.toFixed(2)}`,
    ...goal.criteria.map((c) => `- [${c.passed ? "x" : " "}] ${c.id}: ${c.label}`),
  ];
  return lines.join("\n");
}
