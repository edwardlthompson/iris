import { testMedia } from "./media-test-phone.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FakeImageEngine } from "@iris/pool";
import { createImageService } from "./image-service.js";

const mediaTest = testMedia();

const probe = async () => ({
  gpu: null,
  ramMb: null,
  cpuCores: null,
  arch: null,
  unifiedMemory: false,
  freeDiskMb: null,
  probedAt: 0,
});

async function service(engines: FakeImageEngine[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-recipe-svc-"));
  const svc = createImageService({
    ...mediaTest.options,
    dir,
    discover: async () => engines,
    probe,
  });
  const sent: Array<Record<string, unknown>> = [];
  const send = (r: Record<string, unknown>) => void sent.push(r);
  return { svc, sent, send };
}

/** The last reply of one type, so a test reads what the phone would show last. */
const last = (sent: Array<Record<string, unknown>>, type: string) =>
  sent.filter((m) => m.type === type).at(-1);

describe("image recipes on the host", () => {
  it("saves a recipe, lists it, and removes it", async () => {
    const { svc, sent, send } = await service([new FakeImageEngine({ id: "fast" })]);
    await svc.handle(
      {
        type: "image_recipe_save",
        name: "draft",
        steps: [{ op: "generate", engine: "auto" }],
      },
      send,
    );
    const saved = last(sent, "image_recipe_saved") as { recipe: { id: string; name: string } };
    expect(saved.recipe.name).toBe("draft");
    await svc.handle({ type: "image_recipe_list" }, send);
    expect((last(sent, "image_recipe_list") as { recipes: unknown[] }).recipes).toHaveLength(1);
    await svc.handle({ type: "image_recipe_remove", id: saved.recipe.id }, send);
    await svc.handle({ type: "image_recipe_list" }, send);
    expect((last(sent, "image_recipe_list") as { recipes: unknown[] }).recipes).toHaveLength(0);
  });

  it("refuses an unknown op, an empty recipe, and a recipe that does not start by making a picture", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle(
      {
        type: "image_recipe_save",
        name: "x",
        steps: [{ op: "video", engine: "auto" }],
      },
      send,
    );
    await svc.handle({ type: "image_recipe_save", name: "x", steps: [] }, send);
    await svc.handle(
      {
        type: "image_recipe_save",
        name: "x",
        steps: [{ op: "upscale", engine: "auto" }],
      },
      send,
    );
    expect(sent.filter((m) => m.type === "image_error")).toHaveLength(3);
    expect(last(sent, "image_error")).toMatchObject({ kind: "recipe" });
    expect(last(sent, "image_recipe_saved")).toBeUndefined();
  });

  it("runs a saved recipe, reports each step, and returns the new receipts", async () => {
    const { svc, sent, send } = await service([
      new FakeImageEngine({ id: "fast" }),
      new FakeImageEngine({ id: "big" }),
    ]);
    await svc.handle(
      {
        type: "image_recipe_save",
        name: "draft then upscale",
        steps: [
          { op: "generate", engine: "fast" },
          { op: "upscale", engine: "big" },
        ],
      },
      send,
    );
    const id = (last(sent, "image_recipe_saved") as { recipe: { id: string } }).recipe.id;
    await svc.handle(
      { type: "image_recipe_run", recipeId: id, threadId: "t", prompt: "a fox" },
      send,
    );
    expect(sent.filter((m) => m.type === "image_recipe_step")).toMatchObject([
      { index: 0, of: 2, engine: "fast" },
      { index: 1, of: 2, engine: "big" },
    ]);
    const done = last(sent, "image_recipe_done") as {
      receipts: Array<{ engineId: string }>;
      notice: string;
    };
    expect(done.receipts.map((r) => r.engineId)).toEqual(["fast", "big"]);
    expect(done.notice).toBe("Image ready");
  });

  it("refuses a second run while another image is being made", async () => {
    const slow = new FakeImageEngine({ id: "slow", delayMs: 80 });
    const { svc, sent, send } = await service([slow]);
    await svc.handle(
      {
        type: "image_recipe_save",
        name: "draft",
        steps: [{ op: "generate", engine: "slow" }],
      },
      send,
    );
    const id = (last(sent, "image_recipe_saved") as { recipe: { id: string } }).recipe.id;
    const first = svc.handle(
      { type: "image_recipe_run", recipeId: id, threadId: "t", prompt: "a fox" },
      send,
    );
    await svc.handle(
      { type: "image_recipe_run", recipeId: id, threadId: "t", prompt: "a cat" },
      send,
    );
    expect(
      sent.some((m) => m.type === "image_error" && /already being made/.test(String(m.reason))),
    ).toBe(true);
    await first;
  });

  it("reports a recipe that is gone as an error, not a crash", async () => {
    const { svc, sent, send } = await service([new FakeImageEngine({ id: "fast" })]);
    await svc.handle(
      { type: "image_recipe_run", recipeId: "recipe-gone", threadId: "t", prompt: "a fox" },
      send,
    );
    expect(last(sent, "image_error")).toMatchObject({ type: "image_error", kind: "recipe" });
  });

  it("says a blocked prompt was blocked, and makes no engine call", async () => {
    const fast = new FakeImageEngine({ id: "fast" });
    const { svc, sent, send } = await service([fast]);
    await svc.handle(
      {
        type: "image_recipe_save",
        name: "draft",
        steps: [{ op: "generate", engine: "fast" }],
      },
      send,
    );
    const id = (last(sent, "image_recipe_saved") as { recipe: { id: string } }).recipe.id;
    await svc.handle(
      {
        type: "image_recipe_run",
        recipeId: id,
        threadId: "t",
        prompt: "nude photo of Taylor Swift",
      },
      send,
    );
    expect(last(sent, "image_error")).toMatchObject({ kind: "blocked" });
    expect(fast.runs).toBe(0);
  });
});
