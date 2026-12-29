import { testMedia } from "./media-test-phone.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FakeImageEngine, createImageRegistry } from "@iris/pool";
import { createRecipeStore, planRecipe, runRecipe, type Recipe } from "./image-pipeline.js";
import { ImageStore, type ImageReceipt } from "./image-store.js";

const mediaTest = testMedia();

const recipe: Recipe = {
  id: "r",
  name: "draft then upscale",
  steps: [
    { op: "generate", engine: "fast" },
    { op: "upscale", engine: "big" },
  ],
};

async function setup(engines: FakeImageEngine[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-pipe-"));
  const registry = createImageRegistry();
  for (const e of engines) registry.add(e);
  return {
    dir,
    registry,
    store: new ImageStore(path.join(dir, "images"), { recipients: mediaTest.recipients }),
  };
}
const infosOf = (engines: FakeImageEngine[]) => Promise.all(engines.map((e) => e.describe()));

/** A stored picture with a known id, for steps that start from a picture already on the host. */
const receiptOf = (id: string): ImageReceipt => ({
  id,
  threadId: "t",
  engineId: "saved",
  model: null,
  seed: null,
  width: 64,
  height: 64,
  steps: null,
  seconds: 0,
  costUsd: 0,
  prompt: "saved",
  sentPrompt: "saved",
  contentMode: "safe",
  createdAt: 0,
});

describe("planRecipe", () => {
  it("shows every step's engine and the full cost before anything runs", async () => {
    const engines = [
      new FakeImageEngine({ id: "fast" }),
      new FakeImageEngine({ id: "big", kind: "cloud" }),
    ];
    const plan = planRecipe(recipe, await infosOf(engines), "safe");
    expect(plan.ok).toBe(true);
    expect(plan.steps.map((s) => s.engineId)).toEqual(["fast", "big"]);
    expect(plan.totalCostUsd).toBeCloseTo(0.04);
  });

  it("plans a named cloud engine in Unrestricted mode too: the model decides what it makes", async () => {
    const engines = [
      new FakeImageEngine({ id: "fast" }),
      new FakeImageEngine({ id: "big", kind: "cloud" }),
    ];
    const plan = planRecipe(recipe, await infosOf(engines), "unrestricted");
    expect(plan.ok).toBe(true);
    expect(plan.steps[1]?.engineId).toBe("big");
  });

  it("lets Auto pick any allowed engine for a step and reports one when none can", async () => {
    const auto: Recipe = { id: "a", name: "a", steps: [{ op: "generate", engine: "auto" }] };
    const engines = [
      new FakeImageEngine({ id: "x", kind: "cloud", info: { contentModes: ["safe"] } }),
    ];
    expect(planRecipe(auto, await infosOf(engines), "safe").ok).toBe(true);
    const none = planRecipe(auto, await infosOf(engines), "unrestricted");
    expect(none.steps[0]?.problem).toMatch(/No engine is available/);
  });

  it("refuses a recipe whose first step does not make a new image, before any engine runs", async () => {
    const engines = [new FakeImageEngine({ id: "big" })];
    const bad: Recipe = { id: "x", name: "x", steps: [{ op: "upscale", engine: "big" }] };
    const plan = planRecipe(bad, await infosOf(engines), "safe");
    expect(plan.ok).toBe(false);
    expect(plan.steps[0]?.problem).toMatch(/first step must make a new image/);
  });

  it("refuses an inpaint step that names no mask image", async () => {
    const engines = [new FakeImageEngine({ id: "fast" }), new FakeImageEngine({ id: "big" })];
    const bad: Recipe = {
      id: "x",
      name: "x",
      steps: [
        { op: "generate", engine: "fast" },
        { op: "inpaint", engine: "big" },
      ],
    };
    const plan = planRecipe(bad, await infosOf(engines), "safe");
    expect(plan.steps[1]?.problem).toBe("Inpaint needs a mask image.");
  });
});

describe("runRecipe", () => {
  it("runs each step on its own engine and passes the previous image along", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const big = new FakeImageEngine({ id: "big" });
    const { registry, store } = await setup([fast, big]);
    const seen: string[] = [];
    const out = await runRecipe({
      recipe,
      prompt: "a fox",
      mode: "safe",
      threadId: "t",
      registry,
      store,
      signal: new AbortController().signal,
      onStep: (_i, id) => seen.push(id),
    });
    expect(out.ok && out.receiptIds).toHaveLength(2);
    expect(seen).toEqual(["fast", "big"]);
    expect(fast.runs).toBe(1);
    expect(big.runs).toBe(1);
    expect(await store.list("t")).toHaveLength(2);
  });

  it("tries a named Safe-only engine in Unrestricted mode, and a local engine answers when it refuses", async () => {
    const safeOnly = new FakeImageEngine({
      id: "big",
      kind: "cloud",
      info: { contentModes: ["safe"] },
      refuseWith: "Content policy violation: declined",
    });
    const fast = new FakeImageEngine({ id: "fast" });
    const { registry, store } = await setup([fast, safeOnly]);
    const out = await runRecipe({
      recipe,
      prompt: "a fox",
      mode: "unrestricted",
      threadId: "t",
      registry,
      store,
      signal: new AbortController().signal,
    });
    expect(out.ok).toBe(true);
    expect(safeOnly.runs).toBe(1);
    expect(out.ok && out.receiptIds).toHaveLength(2);
  });

  it("in Safe mode a model's refusal ends the recipe at that step, with the model's own words", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const big = new FakeImageEngine({
      id: "big",
      refuseWith: "Content policy violation: declined by the model",
    });
    const { registry, store } = await setup([fast, big]);
    const out = await runRecipe({
      recipe,
      prompt: "a fox",
      mode: "safe",
      threadId: "t",
      registry,
      store,
      signal: new AbortController().signal,
    });
    expect(out).toMatchObject({ ok: false, failedStep: 1 });
    expect(out.ok === false && out.reason).toMatch(/declined by the model/);
    expect(fast.runs).toBe(1);
  });

  it("makes no engine call for a blocked prompt", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const big = new FakeImageEngine({ id: "big" });
    const { registry, store } = await setup([fast, big]);
    const out = await runRecipe({
      recipe,
      prompt: "nude photo of Taylor Swift",
      mode: "unrestricted",
      threadId: "t",
      registry,
      store,
      signal: new AbortController().signal,
    });
    expect(out).toMatchObject({ ok: false, failedStep: null });
    expect(fast.runs + big.runs).toBe(0);
  });

  it("stops at the failing step and names it", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const big = new FakeImageEngine({ id: "big", failWith: "out of memory" });
    const { registry, store } = await setup([fast, big]);
    const out = await runRecipe({
      recipe,
      prompt: "a fox",
      mode: "safe",
      threadId: "t",
      registry,
      store,
      signal: new AbortController().signal,
    });
    expect(out).toMatchObject({ ok: false, failedStep: 1 });
    expect(out.ok === false && out.reason).toMatch(/out of memory/);
  });

  it("hands the earlier picture's bytes to the step that works on it", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const big = new FakeImageEngine({ id: "big" });
    const { registry, store } = await setup([fast, big]);
    const out = await runRecipe({
      recipe,
      prompt: "a fox",
      mode: "safe",
      threadId: "t",
      registry,
      store,
      signal: new AbortController().signal,
    });
    expect(out.ok).toBe(true);
    // The fake draft returns four bytes, so the upscale step must receive exactly those.
    expect(big.lastInput?.image).toEqual(new Uint8Array([137, 80, 78, 71]));
    expect(fast.lastInput?.image).toBeUndefined();
  });

  it("gives an inpaint step the saved mask image", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const painter = new FakeImageEngine({ id: "painter" });
    const { registry, store } = await setup([fast, painter]);
    await store.save(new Uint8Array([1, 2, 3]), receiptOf("mask-1"));
    const fix: Recipe = {
      id: "f",
      name: "fix",
      steps: [
        { op: "generate", engine: "fast" },
        { op: "inpaint", engine: "painter", maskImageId: "mask-1" },
      ],
    };
    const out = await runRecipe({
      recipe: fix,
      prompt: "a fox",
      mode: "safe",
      threadId: "t",
      registry,
      store,
      masks: new Map([["mask-1", new Uint8Array([1, 2, 3])]]),
      signal: new AbortController().signal,
    });
    expect(out.ok).toBe(true);
    expect(painter.lastInput?.mask).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("stops at an inpaint step whose mask is gone, before its engine runs", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const painter = new FakeImageEngine({ id: "painter" });
    const { registry, store } = await setup([fast, painter]);
    const fix: Recipe = {
      id: "f",
      name: "fix",
      steps: [
        { op: "generate", engine: "fast" },
        { op: "inpaint", engine: "painter", maskImageId: "missing" },
      ],
    };
    const out = await runRecipe({
      recipe: fix,
      prompt: "a fox",
      mode: "safe",
      threadId: "t",
      registry,
      store,
      signal: new AbortController().signal,
    });
    expect(out).toMatchObject({ ok: false, failedStep: 1 });
    expect(out.ok === false && out.reason).toMatch(/mask image is missing/);
    expect(painter.runs).toBe(0);
  });
});

describe("recipe store", () => {
  it("saves recipes, lists them after a restart, and removes one", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-recipes-"));
    const a = await createRecipeStore(dir).save("draft", [{ op: "generate", engine: "auto" }]);
    await createRecipeStore(dir).save("two", [{ op: "generate", engine: "auto" }]);
    const again = createRecipeStore(dir);
    expect((await again.list()).map((r) => r.name)).toEqual(["draft", "two"]);
    await again.remove(a.id);
    expect((await again.list()).map((r) => r.name)).toEqual(["two"]);
  });

  it("refuses an empty recipe", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-recipes-"));
    await expect(createRecipeStore(dir).save("x", [])).rejects.toThrow(/at least one step/);
  });
});
