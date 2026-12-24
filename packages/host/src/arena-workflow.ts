import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { recordHarnessScore } from "./self-bench.js";
import { jsonArray, readStateFile } from "./state-file.js";

export interface WorkflowNode {
  id: string;
  kind: "trigger" | "prompt" | "condition" | "notify" | "forEach" | "switch" | "merge";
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
  // Rule R-02: saveWorkflow writes this list back, so an unreadable list is kept aside, never read as empty.
  return readStateFile(wfPath(), [] as WorkflowGraph[], (text) => jsonArray<WorkflowGraph>(text));
}

export function saveWorkflow(graph: WorkflowGraph): WorkflowGraph[] {
  if (!graph || typeof graph.id !== "string" || !graph.id.trim() || !Array.isArray(graph.nodes)) {
    throw new Error("Invalid workflow graph: id and nodes array are required.");
  }
  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const cleanEdges = Array.isArray(graph.edges)
    ? graph.edges.filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to))
    : [];
  const clean: WorkflowGraph = {
    id: graph.id.trim(),
    name: String(graph.name || graph.id).slice(0, 120),
    nodes: graph.nodes,
    edges: cleanEdges,
  };
  const list = listWorkflows().filter((g) => g.id !== clean.id);
  list.push(clean);
  writeFileSync(wfPath(), JSON.stringify(list, null, 2), "utf8");
  return list;
}

/** Record an Arena side-by-side vote directly into `self-bench.ts`. */
export function recordArenaVote(opts: {
  winnerModel: string;
  loserModel: string;
  taskType?: string;
}): { ok: boolean; winnerModel: string; loserModel: string } {
  recordHarnessScore(opts.winnerModel, true, 1, 0);
  recordHarnessScore(opts.loserModel, false, 1, 0);
  return { ok: true, winnerModel: opts.winnerModel, loserModel: opts.loserModel };
}

/** Interpolate `{{prev}}` and `{{prev.json.a.b}}` expressions between workflow nodes (C-013). */
export function interpolateWorkflowTemplate(template: string, inputCtx: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(inputCtx);
  } catch {
    parsed = undefined;
  }
  return template.replace(/\{\{prev(?:\.json\.([a-zA-Z0-9_.-]+))?\}\}/g, (_, path?: string) => {
    if (!path) return inputCtx;
    const val = path
      .split(".")
      .reduce<unknown>(
        (acc, k) =>
          acc && typeof acc === "object" ? (acc as Record<string, unknown>)[k] : undefined,
        parsed,
      );
    return val === undefined ? "" : typeof val === "string" ? val : JSON.stringify(val);
  });
}

/** Execute a linear/DAG workflow graph respecting edges, condition branching, forEach, switch, merge & templates (C-012..C-014). */
export async function executeWorkflowGraph(
  graph: WorkflowGraph,
  runPrompt: (prompt: string) => Promise<string>,
  onNotify?: (label: string, context: string) => void | Promise<void>,
): Promise<{ steps: Array<{ id: string; output: string }> }> {
  const nodeById = new Map(graph.nodes.map((n) => [n.id, n]));
  const hasEdges = Array.isArray(graph.edges) && graph.edges.length > 0;
  const outEdges = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const n of graph.nodes) {
    outEdges.set(n.id, []);
    inDegree.set(n.id, 0);
  }
  if (hasEdges) {
    for (const e of graph.edges) {
      if (!nodeById.has(e.from) || !nodeById.has(e.to)) continue;
      outEdges.get(e.from)!.push(e.to);
      inDegree.set(e.to, (inDegree.get(e.to) ?? 0) + 1);
    }
  }
  const orderedIds: string[] = [];
  if (hasEdges) {
    const queue = graph.nodes.filter((n) => (inDegree.get(n.id) ?? 0) === 0).map((n) => n.id);
    while (queue.length) {
      const id = queue.shift()!;
      orderedIds.push(id);
      for (const next of outEdges.get(id) ?? []) {
        const deg = (inDegree.get(next) ?? 0) - 1;
        inDegree.set(next, deg);
        if (deg === 0) queue.push(next);
      }
    }
    for (const n of graph.nodes) {
      if (!orderedIds.includes(n.id)) orderedIds.push(n.id);
    }
  } else {
    for (const n of graph.nodes) orderedIds.push(n.id);
  }
  const outputs = new Map<string, string>();
  const skipped = new Set<string>();
  const skipDownstream = (rootId: string) => {
    const stack = [...(outEdges.get(rootId) ?? [])];
    while (stack.length) {
      const cur = stack.pop()!;
      if (skipped.has(cur)) continue;
      skipped.add(cur);
      stack.push(...(outEdges.get(cur) ?? []));
    }
  };
  let lastCtx = "";
  const steps: Array<{ id: string; output: string }> = [];
  for (const id of orderedIds) {
    const node = nodeById.get(id);
    if (!node || skipped.has(id)) continue;
    const parents = hasEdges
      ? graph.edges
          .filter((e) => e.to === id && outputs.has(e.from))
          .map((e) => outputs.get(e.from)!)
      : [];
    const inputCtx = parents.length ? parents.join("\n\n") : lastCtx;
    if (node.kind === "prompt") {
      const tpl = node.config.prompt || node.label;
      const interpolated = interpolateWorkflowTemplate(tpl, inputCtx);
      const timeoutMs = Math.max(1_000, Number(node.config.timeoutMs || 120_000));
      const out = await Promise.race([
        runPrompt(
          tpl.includes("{{prev")
            ? interpolated
            : `${interpolated}\n\nPrevious context:\n${inputCtx}`,
        ),
        new Promise<never>((_, rej) =>
          setTimeout(
            () => rej(new Error(`Node ${node.id} timed out after ${timeoutMs}ms`)),
            timeoutMs,
          ),
        ),
      ]);
      lastCtx = out;
      outputs.set(id, out);
      steps.push({ id: node.id, output: out });
    } else if (node.kind === "forEach") {
      let items: string[] = [];
      try {
        const parsed = JSON.parse(inputCtx) as unknown;
        items = Array.isArray(parsed)
          ? parsed.map((x) => (typeof x === "string" ? x : JSON.stringify(x)))
          : [];
      } catch {
        items = inputCtx
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
      }
      const results: string[] = [];
      for (const item of items.slice(0, 20)) {
        results.push(
          await runPrompt(interpolateWorkflowTemplate(node.config.prompt || "{{prev}}", item)),
        );
      }
      const joined = JSON.stringify(results);
      lastCtx = joined;
      outputs.set(id, joined);
      steps.push({ id: node.id, output: joined });
    } else if (node.kind === "switch") {
      const val = interpolateWorkflowTemplate(node.config.expr || "{{prev}}", inputCtx)
        .trim()
        .toLowerCase();
      outputs.set(id, inputCtx);
      steps.push({ id: node.id, output: `switch:${val}` });
    } else if (node.kind === "merge") {
      const merged = parents.join("\n---\n") || inputCtx;
      lastCtx = merged;
      outputs.set(id, merged);
      steps.push({ id: node.id, output: merged });
    } else if (node.kind === "condition") {
      const needle = (node.config.contains || "").toLowerCase();
      const pass = !needle || inputCtx.toLowerCase().includes(needle);
      steps.push({ id: node.id, output: pass ? "condition:true" : "condition:false" });
      outputs.set(id, inputCtx);
      if (!pass) {
        if (hasEdges) skipDownstream(id);
        else break;
      }
    } else if (node.kind === "notify") {
      if (onNotify) await onNotify(node.label, inputCtx);
      outputs.set(id, inputCtx);
      steps.push({ id: node.id, output: `notify: ${node.label} (${inputCtx.slice(0, 120)})` });
    } else {
      outputs.set(id, inputCtx || node.label);
      steps.push({ id: node.id, output: `trigger: ${node.label}` });
    }
  }
  return { steps };
}
