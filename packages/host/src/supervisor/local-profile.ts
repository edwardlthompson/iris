/**
 * Local & Small-Model Execution Profile (#106).
 * Provides:
 *  1. Distinct-model micro-step planner (`canonicalModelKey(planner) !== canonicalModelKey(worker)`)
 *  2. Hard per-turn read-before-edit enforcement
 *  3. Strict JSON-schema tool parameter constraints for Ollama / local servers
 *  4. Temperature cap (`<= 0.2`) to prevent hallucinated search/replace blocks
 */

import { canonicalModelKey } from "../benchmark-ladder.js";
import { isLocalModelId } from "../local-model-ref.js";
import { extractRequirementsChecklist } from "./requirements.js";

export const LOCAL_MAX_TEMPERATURE = 0.2;
export const DEFAULT_LOCAL_TEMPERATURE = 0.15;

const SMALL_PARAM_RE = /(?:^|[-_/:])(?:0\.5|1\.5|[1-9]|1[0-9]|2[0-9]|3[0-9])b(?:$|[-_/:a-z0-9])/i;

export function isSmallOrLocalModel(modelId: string): boolean {
  const lower = String(modelId || "")
    .trim()
    .toLowerCase();
  if (!lower) return false;
  if (isLocalModelId(lower)) return true;
  if (SMALL_PARAM_RE.test(lower)) return true;
  return /\b(?:nano|micro|flash-lite|haiku-3|qwen2\.5-coder-7b|devstral-small)\b/i.test(lower);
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

/** Hard per-turn read-before-edit gate for local/small models (full normalized relative path). */
export function enforceReadBeforeEdit(
  targetRelPath: string,
  readPathsThisTurn: ReadonlySet<string>,
): string | null {
  const norm = normRelPath(targetRelPath);
  if (!norm) return null;
  if (readPathsThisTurn.has(norm)) return null;
  for (const raw of readPathsThisTurn) {
    const r = normRelPath(raw);
    if (r === norm || r.endsWith(`/${norm}`) || norm.endsWith(`/${r}`)) {
      return null;
    }
  }
  return `Rejected (read-before-edit): Call read_file on "${targetRelPath}" in this turn before calling edit_file so your target snippet matches the exact lines on disk.`;
}

function tightenObjectSchema(schema: unknown): unknown {
  if (!schema || typeof schema !== "object" || Array.isArray(schema)) return schema;
  const obj = schema as Record<string, unknown>;
  const out: Record<string, unknown> = { ...obj };
  if (out.properties && typeof out.properties === "object" && !Array.isArray(out.properties)) {
    const nextProps: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(out.properties as Record<string, unknown>)) {
      nextProps[k] = tightenObjectSchema(v);
    }
    out.properties = nextProps;
    // Only lock down closed objects (don't reject arbitrary JSON bags like mcp_call.arguments).
    if (out.additionalProperties === undefined) {
      out.additionalProperties = false;
    }
  }
  if (out.items) {
    out.items = tightenObjectSchema(out.items);
  }
  for (const key of ["anyOf", "oneOf", "allOf"] as const) {
    if (Array.isArray(out[key])) {
      out[key] = (out[key] as unknown[]).map((entry) => tightenObjectSchema(entry));
    }
  }
  return out;
}

/**
 * Recursively tightens object schemas (`additionalProperties: false` on closed objects and nested
 * items) for local models without falsely marking optional parameters required via `strict: true`.
 */
export function buildOllamaStrictTools(
  tools: readonly unknown[],
  opts: { markStrict?: boolean } = {},
): unknown[] {
  return tools.map((raw) => {
    if (!raw || typeof raw !== "object") return raw;
    const t = raw as { type?: string; function?: Record<string, unknown> };
    if (!t.function || typeof t.function !== "object") return raw;
    const params =
      t.function.parameters && typeof t.function.parameters === "object"
        ? tightenObjectSchema(t.function.parameters)
        : { type: "object", properties: {}, additionalProperties: false };
    const fn: Record<string, unknown> = {
      ...t.function,
      parameters: params,
    };
    const pObj = params as { properties?: Record<string, unknown>; required?: string[] };
    const propKeys = Object.keys(pObj.properties ?? {});
    const reqKeys = Array.isArray(pObj.required) ? pObj.required : [];
    // Only set `strict: true` when explicitly requested AND there are no optional properties to reject.
    const allRequired = propKeys.every((k) => reqKeys.includes(k));
    if (opts.markStrict && allRequired) {
      fn.strict = true;
    } else if ("strict" in fn) {
      delete fn.strict;
    }
    return { ...t, function: fn };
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
  // Prefer cloud/mid-tier model first when available, otherwise a distinct local model.
  const nonLocal = candidates.find((m) => !isLocalModelId(m));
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

  const reqs = extractRequirementsChecklist(opts.prompt).slice(0, 10);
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
