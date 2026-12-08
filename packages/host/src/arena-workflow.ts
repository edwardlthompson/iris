import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { recordHarnessScore } from "./self-bench.js";

export interface WorkflowNode {
  id: string;
  kind: "trigger" | "prompt" | "condition" | "notify";
  label: string;
  config: Record<string, string>;
}

export interface WorkflowGraph {
  id: string;
  name: string;
  nodes: WorkflowNode[];
  edges: Array<{ from: string; to: string }>;
}

function wfPath(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "workflows.json");
}

export function listWorkflows(): WorkflowGraph[] {
  const f = wfPath();
  if (!existsSync(f)) return [];
  try {
    return JSON.parse(readFileSync(f, "utf8")) as WorkflowGraph[];
  } catch {
    return [];
  }
}

export function saveWorkflow(graph: WorkflowGraph): WorkflowGraph[] {
  const list = listWorkflows().filter((g) => g.id !== graph.id);
  list.push(graph);
  writeFileSync(wfPath(), JSON.stringify(list, null, 2), "utf8");
  return list;
}

/** Record an Arena side-by-side vote directly into `self-bench.ts`. */
export function recordArenaVote(opts: {
  winnerModel: string;
  loserModel: string;
  taskType?: string;
}): { ok: boolean; winnerModel: string; loserModel: string } {
  const task = opts.taskType || "arena";
  recordHarnessScore({ model: opts.winnerModel, task, passed: true, durationMs: 1000 });
  recordHarnessScore({ model: opts.loserModel, task, passed: false, durationMs: 1000 });
  return { ok: true, winnerModel: opts.winnerModel, loserModel: opts.loserModel };
}

/** Execute a linear/DAG workflow graph using a provided prompt runner. */
export async function executeWorkflowGraph(
  graph: WorkflowGraph,
  runPrompt: (prompt: string) => Promise<string>,
): Promise<{ steps: Array<{ id: string; output: string }> }> {
  let ctx = "";
  const steps: Array<{ id: string; output: string }> = [];
  for (const node of graph.nodes) {
    if (node.kind === "prompt") {
      ctx = await runPrompt(`${node.config.prompt || node.label}\n\nPrevious context:\n${ctx}`);
      steps.push({ id: node.id, output: ctx });
    } else if (node.kind === "condition") {
      const needle = (node.config.contains || "").toLowerCase();
      const pass = !needle || ctx.toLowerCase().includes(needle);
      steps.push({ id: node.id, output: pass ? "condition:true" : "condition:false" });
      if (!pass) break;
    } else {
      steps.push({ id: node.id, output: `${node.kind}: ${node.label}` });
    }
  }
  return { steps };
}
