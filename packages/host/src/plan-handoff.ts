import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type PlanStatus = "draft" | "approved" | "executing" | "done" | "rejected";

export interface PlanHandoffState {
  chatId: string;
  title: string;
  steps: string[];
  status: PlanStatus;
  plannerLeg?: string | undefined;
  executorLeg?: string | undefined;
  isolatedWorktree?: boolean | undefined;
  createdAt: number;
  updatedAt: number;
}

function plansDir(): string {
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "plans");
  mkdirSync(dir, { recursive: true });
  return dir;
}

function safeId(chatId: string): string {
  return String(chatId || "unified").replace(/[^a-zA-Z0-9._-]/g, "_");
}

function planPath(chatId: string): string {
  return join(plansDir(), `${safeId(chatId)}.json`);
}

/** Save a structured Plan -> Approve -> Execute state record for cross-leg handoff (A-006). */
export function savePlanHandoff(input: {
  chatId: string;
  title: string;
  steps: string[];
  plannerLeg?: string | undefined;
  executorLeg?: string | undefined;
  isolatedWorktree?: boolean | undefined;
}): PlanHandoffState {
  const now = Date.now();
  const state: PlanHandoffState = {
    chatId: input.chatId || "unified",
    title: String(input.title || "Execution Plan").trim(),
    steps: input.steps.map((s) => String(s).trim()).filter(Boolean),
    status: "draft",
    plannerLeg: input.plannerLeg,
    executorLeg: input.executorLeg,
    isolatedWorktree: Boolean(input.isolatedWorktree),
    createdAt: now,
    updatedAt: now,
  };
  writeFileSync(planPath(state.chatId), JSON.stringify(state, null, 2), "utf8");
  return state;
}

export function readPlanHandoff(chatId: string): PlanHandoffState | null {
  const fp = planPath(chatId);
  if (!existsSync(fp)) return null;
  try {
    return JSON.parse(readFileSync(fp, "utf8")) as PlanHandoffState;
  } catch {
    return null;
  }
}

export function transitionPlanHandoff(chatId: string, status: PlanStatus): PlanHandoffState | null {
  const cur = readPlanHandoff(chatId);
  if (!cur) return null;
  const next: PlanHandoffState = { ...cur, status, updatedAt: Date.now() };
  writeFileSync(planPath(chatId), JSON.stringify(next, null, 2), "utf8");
  return next;
}

/** Render an approved plan into a deterministic execution prompt for any target leg. */
export function buildPlanExecutionPrompt(plan: PlanHandoffState): string {
  const numbered = plan.steps.map((s, i) => `${i + 1}. ${s}`).join("\n");
  return [
    `[Approved Execution Plan: ${plan.title}]`,
    plan.isolatedWorktree ? "Execute inside an isolated git worktree." : "",
    "Carry out each approved step in order, run verification tests, and report exact outcomes:",
    numbered,
  ]
    .filter(Boolean)
    .join("\n");
}
