/**
 * Local & Small-Model Execution Profile (#106).
 * Provides:
 *  1. Distinct-model micro-step planner (`canonicalModelKey(planner) !== canonicalModelKey(worker)`)
 *  2. Hard per-turn read-before-edit enforcement
 *  3. Strict JSON-schema tool parameter constraints for Ollama / local servers
 *  4. Temperature cap (`<= 0.2`) to prevent hallucinated search/replace blocks
 */

import { canonicalModelKey } from "../benchmark-ladder.js";
import { extractRequirementsChecklist } from "./requirements.js";

export const LOCAL_MAX_TEMPERATURE = 0.2;
export const DEFAULT_LOCAL_TEMPERATURE = 0.15;

const SMALL_PARAM_RE = /(?:^|[-_/:])(?:[1-9]|1[0-9]|2[0-9]|3[0-2])b\b/i;

export function isSmallOrLocalModel(modelId: string): boolean {
  const lower = String(modelId || "")
    .trim()
    .toLowerCase();
  if (!lower) return false;
  if (lower.startsWith("ollama/") || lower.startsWith("lmstudio/") || lower.startsWith("local/")) {
    return true;
  }
  if (SMALL_PARAM_RE.test(lower)) return true;
  return /\b(?:nano|micro|flash-lite|haiku-3|qwen2\.5-coder-7b)\b/i.test(lower);
}

/** Clamp sampling temperature for local/small coding turns to `<= 0.2`. */
export function clampLocalTemperature(requested?: number): number {
  const base =
    typeof requested === "number" && Number.isFinite(requested)
      ? requested
      : DEFAULT_LOCAL_TEMPERATURE;
  return Math.max(0, Math.min(LOCAL_MAX_TEMPERATURE, base));
}

function normRelPath(p: string): string {
  return String(p || "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\.\//, "")
    .toLowerCase();
}

/** Hard per-turn read-before-edit gate for local/small models. */
export function enforceReadBeforeEdit(
  targetRelPath: string,
  readPathsThisTurn: ReadonlySet<string>,
): string | null {
  const norm = normRelPath(targetRelPath);
  if (!norm) return null;
  if (readPathsThisTurn.has(norm)) return null;
  const base = norm.split("/").pop() ?? norm;
  for (const r of readPathsThisTurn) {
    if (r === norm || r.endsWith(`/${norm}`) || (base.length >= 5 && r.endsWith(`/${base}`))) {
      return null;
    }
  }
  return `Rejected (read-before-edit): Call read_file on "${targetRelPath}" in this turn before calling edit_file so your target snippet matches the exact lines on disk.`;
}

/** Attach strict JSON-schema constraints (`strict: true`, `additionalProperties: false`) for Ollama tool calls. */
export function buildOllamaStrictTools(tools: readonly unknown[]): unknown[] {
  return tools.map((raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const t = raw as { type?: string; function?: Record<string, unknown> };
    if (!t.function || typeof t.function !== "object") return raw;
    const params =
      t.function.parameters && typeof t.function.parameters === "object"
        ? { ...(t.function.parameters as Record<string, unknown>), additionalProperties: false }
        : { type: "object", properties: {}, additionalProperties: false };
    return {
      ...t,
      function: {
        ...t.function,
        strict: true,
        parameters: params,
      },
    };
  });
}

/** Pick a distinct planner model (`canonicalModelKey !== worker`) for micro-step decomposition. */
export function pickDistinctPlannerModel(
  workerModel: string,
  availableModels: readonly string[],
): string | null {
  const workerKey = canonicalModelKey(workerModel);
  const candidates = availableModels.filter((m) => {
    const k = canonicalModelKey(m);
    return Boolean(k) && k !== workerKey;
  });
  if (candidates.length === 0) return null;
  // Prefer cloud/mid-tier model first when available, otherwise a distinct local Ollama model.
  const nonLocal = candidates.find((m) => !m.toLowerCase().startsWith("ollama/"));
  return nonLocal ?? candidates[0] ?? null;
}

/** Build a compact 3–6 micro-step execution plan for a local/small worker model. */
export async function buildDistinctMicroStepPlan(opts: {
  prompt: string;
  workerModel: string;
  availableModels: readonly string[];
  callPlanner?: (plannerModel: string, planPrompt: string) => Promise<string>;
}): Promise<{ plannerModel: string; planBlock: string }> {
  const planner = pickDistinctPlannerModel(opts.workerModel, opts.availableModels);
  if (planner && opts.callPlanner) {
    try {
      const planPrompt = [
        "Produce a concise numbered 3-to-5 micro-step coding plan (max 140 words) for a smaller local executor.",
        "Each step must name one concrete tool (`read_file`, `edit_file`, `write_file`, or `propose_command`).",
        `Task: ${opts.prompt.slice(0, 1200)}`,
      ].join("\n");
      const raw = (await opts.callPlanner(planner, planPrompt)).trim();
      if (raw.length >= 20) {
        return {
          plannerModel: planner,
          planBlock: `<micro_step_plan planner="${planner}">\n${raw.slice(0, 900)}\n</micro_step_plan>`,
        };
      }
    } catch {
      /* fall through to deterministic micro-plan */
    }
  }

  const reqs = extractRequirementsChecklist(opts.prompt).slice(0, 4);
  const steps = [
    "1. Call `read_file` (or `grep_search`) on every target file before making any edit.",
    ...reqs.map(
      (r, idx) =>
        `${idx + 2}. Implement ${r.id} (${r.text.slice(0, 100)}) via surgical \`edit_file\`.`,
    ),
    `${reqs.length + 2}. Run verification with \`propose_command\` and confirm zero errors before replying.`,
  ];
  return {
    plannerModel: planner ?? "deterministic-planner",
    planBlock: `<micro_step_plan planner="${planner ?? "deterministic-planner"}">\n${steps.join("\n")}\n</micro_step_plan>`,
  };
}
