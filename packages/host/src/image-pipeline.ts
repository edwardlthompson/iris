import { mkdir, writeFile } from "node:fs/promises";
import { jsonArray, readStateFile } from "./state-file.js";
import path from "node:path";
import { runImageJob, type ImageRegistry } from "@iris/pool";
import type {
  EngineInfo,
  ImageContentMode,
  ImageJob,
  ImageOp,
  ImageRunInput,
} from "@iris/protocol";
import { checkImagePrompt, engineAllowsMode, gateEngines, translatePrompt } from "@iris/router";
import type { ImageStore } from "./image-store.js";
import { NEEDS_PHONE_PICTURE } from "./image-runner.js";
import { randomUUID } from "node:crypto";

/** One step: the op, the engine ("auto" lets the gate pick), and for inpaint the stored mask image. */
export type PipelineStep = { op: ImageOp; engine: string; maskImageId?: string };
export type Recipe = { id: string; name: string; steps: PipelineStep[] };

export type StepPlan = {
  index: number;
  op: ImageOp;
  engineId: string | null;
  costUsd: number;
  problem?: string;
};
export type RecipePlan = { steps: StepPlan[]; totalCostUsd: number; ok: boolean };

/** Problems that need no engine list: the first step must make a picture, and inpaint needs a mask image. */
function shapeProblem(step: PipelineStep, index: number): string | null {
  if (index === 0 && step.op !== "generate")
    return "The first step must make a new image (generate).";
  if (step.op === "inpaint" && !step.maskImageId) return "Inpaint needs a mask image.";
  return null;
}

/** Chooses the engine for each step and the full cost, before anything runs. Every step obeys the current mode. */
export function planRecipe(
  recipe: Recipe,
  infos: EngineInfo[],
  mode: ImageContentMode,
  count = 1,
): RecipePlan {
  const steps = recipe.steps.map((step, index): StepPlan => {
    const shape = shapeProblem(step, index);
    if (shape) return { index, op: step.op, engineId: null, costUsd: 0, problem: shape };
    // A step after the first takes the previous image in, so an Unrestricted image never reaches a Safe-only engine.
    const allowed = gateEngines(infos, {
      mode,
      op: step.op,
      ...(index > 0 ? { inputMode: mode } : {}),
    });
    // Unrestricted: a named engine is planned even when it lists only Safe, because the model decides what it makes.
    // Safe keeps the gate.
    const namedInfo = infos.find((e) => e.id === step.engine);
    const namedUnrestricted =
      mode === "unrestricted" && namedInfo && namedInfo.ops.includes(step.op)
        ? namedInfo
        : undefined;
    const named =
      step.engine === "auto"
        ? allowed[0]
        : (allowed.find((e) => e.id === step.engine) ?? namedUnrestricted);
    if (!named) {
      const exists = infos.some((e) => e.id === step.engine);
      const why = exists
        ? `${step.engine} cannot do ${step.op} in ${mode} mode.`
        : `No engine is available for ${step.op} in ${mode} mode.`;
      return { index, op: step.op, engineId: null, costUsd: 0, problem: why };
    }
    return {
      index,
      op: step.op,
      engineId: named.id,
      costUsd: (named.pricePerImageUsd ?? 0) * count,
    };
  });
  return {
    steps,
    totalCostUsd: steps.reduce((a, s) => a + s.costUsd, 0),
    ok: steps.every((s) => s.engineId !== null),
  };
}

export type RunRecipeInput = {
  recipe: Recipe;
  prompt: string;
  mode: ImageContentMode;
  threadId: string;
  registry: ImageRegistry;
  store: ImageStore;
  signal: AbortSignal;
  /** The masks inpaint steps need, by mask image id. The phone sends them: a kept mask is sealed to it. */
  masks?: ReadonlyMap<string, Uint8Array>;
  now?: () => number;
  onStep?: (index: number, engineId: string) => void;
};

export type RunRecipeOutput =
  { ok: true; receiptIds: string[] } | { ok: false; reason: string; failedStep: number | null };

/**
 * The pictures a step works on: the earlier step's picture, held in memory from the run that made it, and for inpaint the
 * mask the phone sent. Generate takes none.
 */
async function stepInputs(
  step: PipelineStep,
  previous: Uint8Array | undefined,
  masks: ReadonlyMap<string, Uint8Array>,
): Promise<{ ok: true; input: ImageRunInput } | { ok: false; reason: string }> {
  const input: ImageRunInput = {};
  if (step.op !== "generate") {
    if (!previous) return { ok: false, reason: "This step needs an earlier image." };
    input.image = previous;
  }
  if (step.op === "inpaint") {
    if (!step.maskImageId) return { ok: false, reason: "Inpaint needs a mask image." };
    const mask = masks.get(step.maskImageId);
    if (!mask) return { ok: false, reason: `The mask image is missing: ${NEEDS_PHONE_PICTURE}` };
    input.mask = mask;
  }
  return { ok: true, input };
}

/** Runs the steps in order. A step that fails stops the recipe; nothing is rerouted to another mode. */
export async function runRecipe(input: RunRecipeInput): Promise<RunRecipeOutput> {
  const check = checkImagePrompt(input.prompt);
  if (check.blocked) return { ok: false, reason: check.reason, failedStep: null };
  const infos = await Promise.all(
    input.registry.all().map((e: import("@iris/protocol").ImageEngine) => e.describe()),
  );
  const plan = planRecipe(input.recipe, infos, input.mode);
  const bad = plan.steps.find((s) => s.engineId === null);
  if (bad)
    return { ok: false, reason: bad.problem ?? "A step has no engine.", failedStep: bad.index };

  const receiptIds: string[] = [];
  let previous: string | undefined;
  let previousBytes: Uint8Array | undefined;
  for (const step of plan.steps) {
    const info = infos.find((i: import("@iris/protocol").EngineInfo) => i.id === step.engineId)!;
    // Safe is re-checked at run time: the gate in planRecipe saw the engine list at planning time.
    if (input.mode === "safe" && !engineAllowsMode(info, "safe")) {
      return {
        ok: false,
        reason: `${info.id} is not allowed in ${input.mode} mode.`,
        failedStep: step.index,
      };
    }
    // The prompt is written for each engine that may run this step: the named engine, then the local fallbacks.
    const jobFor = (engine: EngineInfo): ImageJob => {
      const t = translatePrompt(input.prompt, {
        dialect: engine.dialect,
        supportsNegative: engine.dialect === "tags",
        sizes: engine.sizes,
      });
      return {
        prompt: t.prompt,
        ...(t.negativePrompt ? { negativePrompt: t.negativePrompt } : {}),
        ...t.size,
        count: 1,
        op: step.op,
        contentMode: input.mode,
        ...(previous ? { inputImageId: previous } : {}),
      };
    };
    // Unrestricted: the named engine is tried first, then the local engines as the fallback. Safe: only the named
    // engine runs, and its refusal ends the recipe.
    const fallbacks =
      input.mode === "unrestricted"
        ? infos.filter((e) => e.kind === "local" && e.id !== info.id && e.ops.includes(step.op))
        : [];
    // The step's own recipe entry carries the mask id; the plan does not.
    const picture = await stepInputs(
      input.recipe.steps[step.index]!,
      previousBytes,
      input.masks ?? new Map(),
    );
    if (!picture.ok) return { ok: false, reason: picture.reason, failedStep: step.index };
    input.onStep?.(step.index, info.id);
    try {
      const out = await runImageJob({
        registry: input.registry,
        order: [info.id, ...fallbacks.map((e) => e.id)],
        job: jobFor(info),
        jobFor: (id) => jobFor(infos.find((e) => e.id === id) ?? info),
        input: picture.input,
        onProgress: () => undefined,
        signal: input.signal,
        stopOnRefusal: input.mode === "safe",
      });
      const img = out.result.images[0];
      if (!img)
        return { ok: false, reason: `${info.id} returned no image.`, failedStep: step.index };
      const id = `img-${randomUUID().slice(0, 12)}`;
      await input.store.save(img.bytes, {
        id,
        threadId: input.threadId,
        engineId: out.result.engineId,
        model: out.result.model,
        seed: out.result.seed,
        width: out.result.width,
        height: out.result.height,
        steps: out.result.steps,
        seconds: out.result.seconds,
        costUsd: out.result.costUsd,
        prompt: input.prompt,
        sentPrompt: out.result.sentPrompt,
        contentMode: input.mode,
        createdAt: (input.now ?? Date.now)(),
      });
      receiptIds.push(id);
      previous = id;
      previousBytes = img.bytes;
    } catch (err) {
      return {
        ok: false,
        reason: err instanceof Error ? err.message : String(err),
        failedStep: step.index,
      };
    }
  }
  return { ok: true, receiptIds };
}

/** Recipes live in one small file on the host and survive a restart. */
export function createRecipeStore(dir: string) {
  const file = path.join(dir, "image-recipes.json");
  const read = async (): Promise<Recipe[]> => {
    // Rule R-02: save and remove write this list back, so an unreadable list is kept aside, never read as empty.
    return readStateFile(file, [] as Recipe[], (text) => jsonArray<Recipe>(text));
  };
  return {
    list: read,
    async save(name: string, steps: PipelineStep[]): Promise<Recipe> {
      if (steps.length === 0) throw new Error("A recipe needs at least one step.");
      const recipe: Recipe = {
        id: `recipe-${randomUUID().slice(0, 8)}`,
        name: name.trim() || "Recipe",
        steps,
      };
      await mkdir(dir, { recursive: true });
      await writeFile(file, JSON.stringify([...(await read()), recipe]), "utf8");
      return recipe;
    },
    async remove(id: string): Promise<void> {
      await writeFile(file, JSON.stringify((await read()).filter((r) => r.id !== id)), "utf8");
    },
  };
}

const OPS: readonly ImageOp[] = ["generate", "img2img", "inpaint", "upscale"];
/** Most steps one recipe may have. Each step can be a paid call, so the cap keeps one tap from running away. */
export const MAX_RECIPE_STEPS = 8;

/**
 * Checks a step list from the phone before it is saved: known ops, an engine on every step, at most
 * MAX_RECIPE_STEPS steps, and a first step that makes a new picture. A mask is checked when the recipe runs,
 * because the mask image must exist then. Returns the clean steps, or the reason to show.
 */
export function parseSteps(
  raw: unknown,
): { ok: true; steps: PipelineStep[] } | { ok: false; reason: string } {
  if (!Array.isArray(raw) || raw.length === 0)
    return { ok: false, reason: "A recipe needs at least one step." };
  if (raw.length > MAX_RECIPE_STEPS)
    return { ok: false, reason: `A recipe can have at most ${MAX_RECIPE_STEPS} steps.` };
  const steps: PipelineStep[] = [];
  for (const item of raw as unknown[]) {
    const s = (item ?? {}) as Record<string, unknown>;
    if (!OPS.includes(s.op as ImageOp)) return { ok: false, reason: "Each step needs a known op." };
    const engine = typeof s.engine === "string" ? s.engine.trim() : "";
    if (!engine) return { ok: false, reason: "Each step needs an engine." };
    const mask = typeof s.maskImageId === "string" ? s.maskImageId.trim() : "";
    steps.push({ op: s.op as ImageOp, engine, ...(mask ? { maskImageId: mask } : {}) });
  }
  if (steps[0]?.op !== "generate")
    return { ok: false, reason: "The first step must make a new image (generate)." };
  return { ok: true, steps };
}
