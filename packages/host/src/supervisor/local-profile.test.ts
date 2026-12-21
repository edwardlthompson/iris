import { describe, expect, it } from "vitest";
import { POOL_TOOLS } from "../pool-tools.js";
import {
  buildDistinctMicroStepPlan,
  buildOllamaStrictTools,
  clampLocalTemperature,
  enforceReadBeforeEdit,
  isSmallOrLocalModel,
  LOCAL_MAX_TEMPERATURE,
  pickDistinctPlannerModel,
} from "./local-profile.js";

describe("Local & small-model execution profile (#106)", () => {
  it("detects Ollama/LMStudio and <= 32B models and clamps temperature <= 0.2", () => {
    expect(isSmallOrLocalModel("ollama/qwen2.5-coder:14b")).toBe(true);
    expect(isSmallOrLocalModel("venice/qwen-7b-instruct")).toBe(true);
    expect(isSmallOrLocalModel("venice/claude-sonnet-5-5")).toBe(false);

    expect(clampLocalTemperature(0.8)).toBe(LOCAL_MAX_TEMPERATURE);
    expect(clampLocalTemperature(0.1)).toBe(0.1);
    expect(clampLocalTemperature(undefined)).toBeLessThanOrEqual(LOCAL_MAX_TEMPERATURE);
  });

  it("enforces hard per-turn read-before-edit on unread target files", () => {
    const readSet = new Set(["src/already-read.ts"]);
    expect(enforceReadBeforeEdit("src/unread.ts", readSet)).toContain(
      "Rejected (read-before-edit)",
    );
    expect(enforceReadBeforeEdit("src/already-read.ts", readSet)).toBeNull();
    expect(enforceReadBeforeEdit("already-read.ts", readSet)).toBeNull();
  });

  it("attaches strict JSON-schema tool parameter constraints for Ollama", () => {
    const strict = buildOllamaStrictTools(POOL_TOOLS.slice(0, 3)) as Array<{
      function: { strict?: boolean; parameters?: { additionalProperties?: boolean } };
    }>;
    expect(strict).toHaveLength(3);
    for (const tool of strict) {
      expect(tool.function.strict).toBeUndefined();
      expect(tool.function.parameters?.additionalProperties).toBe(false);
    }
  });

  it("picks a distinct planner model (canonicalModelKey != worker) for micro-step decomposition", async () => {
    const planner = pickDistinctPlannerModel("ollama/qwen2.5-coder:14b", [
      "ollama/qwen2.5-coder:14b",
      "venice/deepseek-v4-1-flash",
    ]);
    expect(planner).toBe("venice/deepseek-v4-1-flash");

    const plan = await buildDistinctMicroStepPlan({
      prompt: "1. Update src/a.ts\n2. Run pnpm test",
      workerModel: "ollama/qwen2.5-coder:14b",
      availableModels: ["ollama/qwen2.5-coder:14b", "venice/deepseek-v4-1-flash"],
      callPlanner: async (m) =>
        `1. read_file src/a.ts\n2. edit_file src/a.ts\n3. propose_command pnpm test (planned by ${m})`,
    });
    expect(plan.plannerModel).toBe("venice/deepseek-v4-1-flash");
    expect(plan.planBlock).toContain("<micro_step_plan");
    expect(plan.planBlock).toContain("read_file src/a.ts");
  });
});
