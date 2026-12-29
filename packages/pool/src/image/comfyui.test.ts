import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import {
  OUTPUT_NODE,
  clampJobSize,
  createComfyEngine,
  pictureFromFrame,
  queueGraphPictures,
  samplerPresetFor,
  txt2imgGraph,
} from "./comfyui.js";
import {
  DROP,
  PNG_PICTURE,
  executing,
  executionError,
  liveFeedFake,
  pictureFrame,
  progress,
  type FakeComfy,
} from "./comfy-feed-fake.js";
import type { FetchLike } from "./http.js";

const job: ImageJob = {
  prompt: "a fox",
  width: 512,
  height: 512,
  count: 1,
  op: "generate",
  contentMode: "safe",
  seed: 5,
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const ckptInfo = {
  CheckpointLoaderSimple: { input: { required: { ckpt_name: [["sdxl.safetensors"]] } } },
};
const noAbort = () => new AbortController().signal;

/** A ComfyUI that lists one checkpoint and accepts prompts with the id p1. */
const promptInner = (): FetchLike => async (url) => {
  if (url.includes("/object_info/CheckpointLoaderSimple")) return json(ckptInfo);
  if (url.endsWith("/prompt")) return json({ prompt_id: "p1" });
  return json({}, 404);
};

/** The engine under test, reading its pictures from the fake's live feed. */
const engineFor = (f: FakeComfy) =>
  createComfyEngine({
    id: "comfy",
    baseUrl: "http://127.0.0.1:8188",
    fetch: f,
    webSocket: f.webSocket,
  });

describe("ComfyUI adapter", () => {
  it("builds a graph that carries the prompt, size, steps and seed", () => {
    const g = txt2imgGraph(
      { ...job, steps: 9, negativePrompt: "blurry" },
      "m.safetensors",
    ) as Record<string, { inputs: Record<string, unknown> }>;
    expect(g["2"]?.inputs.text).toBe("a fox");
    expect(g["3"]?.inputs.text).toBe("blurry");
    expect(g["4"]?.inputs).toMatchObject({ width: 512, height: 512 });
    expect(g["5"]?.inputs).toMatchObject({ steps: 9, seed: 5 });
  });

  it("ends the graph in a websocket save node, so a picture never lands in ComfyUI's folders", () => {
    const g = txt2imgGraph(job, "m.safetensors") as Record<
      string,
      { class_type: string; inputs: Record<string, unknown> }
    >;
    expect(g[OUTPUT_NODE]).toEqual({
      class_type: "SaveImageWebsocket",
      inputs: { images: ["6", 0] },
    });
    const classes = Object.values(g).map((n) => n.class_type);
    expect(classes).not.toContain("PreviewImage");
    expect(classes).not.toContain("SaveImage");
  });

  it("queues the graph on its live feed, and returns the pictures the output node sends", async () => {
    const requested: string[] = [];
    const inner = promptInner();
    const fake = liveFeedFake(async (url, init) => {
      requested.push(url);
      return inner(url, init);
    });
    const res = await engineFor(fake).run(job, () => undefined, noAbort());
    expect(res.model).toBe("sdxl.safetensors");
    expect(res.images).toHaveLength(1);
    expect([...res.images[0]!.bytes]).toEqual([...PNG_PICTURE]);
    // The feed opens, then the prompt is queued for that client, and the feed closes when the run is over.
    const client = fake.events[0]!.split(" ")[1];
    expect(fake.events).toEqual([`open ${client}`, `prompt ${client}`, `close ${client}`]);
    // The picture comes over the feed, never back from ComfyUI's folders or history.
    expect(requested.some((u) => u.includes("/view") || u.includes("/history/p1"))).toBe(false);
  });

  it("takes sampler previews only from the output node, so an earlier preview is never a picture", async () => {
    const out = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 9, 9]);
    const fake = liveFeedFake(promptInner(), {
      messagesFor: (promptId) => [
        executing("5", promptId),
        pictureFrame(new Uint8Array([255, 216, 255, 1]), 1), // a JPEG sampler preview
        pictureFrame(PNG_PICTURE), // a PNG sampler preview, sent while the sampler runs
        executing(OUTPUT_NODE, promptId),
        pictureFrame(out),
        executing(null, promptId),
      ],
    });
    const res = await engineFor(fake).run(job, () => undefined, noAbort());
    expect(res.images).toHaveLength(1);
    expect([...res.images[0]!.bytes]).toEqual([...out]);
  });

  it("fails closed when the output node sends a picture that is not PNG", async () => {
    const fake = liveFeedFake(promptInner(), {
      messagesFor: (promptId) => [
        executing(OUTPUT_NODE, promptId),
        pictureFrame(new Uint8Array([255, 216, 255]), 1),
      ],
    });
    await expect(engineFor(fake).run(job, () => undefined, noAbort())).rejects.toThrow(
      /format Iris does not take/,
    );
  });

  it("reports the sampler's steps, and not the output node's own progress", async () => {
    const steps: Array<{ step: number; of: number }> = [];
    const fake = liveFeedFake(promptInner(), {
      messagesFor: (promptId) => [
        executing("5", promptId),
        progress(2, 4, promptId, "5"),
        executing(OUTPUT_NODE, promptId),
        progress(0, 1, promptId, OUTPUT_NODE),
        pictureFrame(PNG_PICTURE),
        executing(null, promptId),
      ],
    });
    await engineFor(fake).run(job, (p) => steps.push(p), noAbort());
    expect(steps).toContainEqual({ step: 2, of: 4 });
    expect(steps).not.toContainEqual({ step: 0, of: 1 });
  });

  it("names the node and the error ComfyUI gives when a run fails with no image", async () => {
    const fake = liveFeedFake(promptInner(), {
      messagesFor: (promptId) => [
        executing("5", promptId),
        executionError(promptId, {
          node_id: 5,
          node_type: "KSampler",
          exception_type: "torch.OutOfMemoryError",
          exception_message: "CUDA out of memory.\n Tried to allocate 2.00 GiB.",
        }),
      ],
    });
    await expect(engineFor(fake).run(job, () => undefined, noAbort())).rejects.toThrow(
      "comfy returned no image. ComfyUI said: KSampler (node 5): torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 2.00 GiB.",
    );
  });

  it("keeps the plain no-image error when ComfyUI gives no reason", async () => {
    const inner = promptInner();
    const fake = liveFeedFake(
      async (url, init) => {
        if (url.includes("/history/p1")) return json({ p1: { outputs: {} } });
        return inner(url, init);
      },
      { messagesFor: (promptId) => [executing(null, promptId)] },
    );
    await expect(engineFor(fake).run(job, () => undefined, noAbort())).rejects.toThrow(
      /^comfy returned no image$/,
    );
  });

  it("fails when the live feed drops before the run finishes", async () => {
    const fake = liveFeedFake(promptInner(), {
      messagesFor: (promptId) => [executing("5", promptId), DROP],
    });
    await expect(engineFor(fake).run(job, () => undefined, noAbort())).rejects.toThrow(
      /closed its live feed before the run finished/,
    );
  });

  it("fails clearly when the live feed will not open, and queues nothing", async () => {
    const fake = liveFeedFake(promptInner(), { opens: false });
    await expect(engineFor(fake).run(job, () => undefined, noAbort())).rejects.toThrow(
      "Could not open comfy's live feed.",
    );
    expect(fake.events).toEqual([]);
  });

  it("stops the run: ComfyUI is told to interrupt it, and the feed is closed", async () => {
    const ac = new AbortController();
    const calls: string[] = [];
    const fake = liveFeedFake(
      async (url) => {
        calls.push(url);
        if (url.includes("/object_info/CheckpointLoaderSimple")) return json(ckptInfo);
        if (url.endsWith("/prompt")) {
          setTimeout(() => ac.abort(), 5);
          return json({ prompt_id: "p1" });
        }
        return json({}, 404);
      },
      { messagesFor: () => [] },
    );
    await expect(engineFor(fake).run(job, () => undefined, ac.signal)).rejects.toThrow(/stopped/);
    expect(calls.some((u) => u.endsWith("/interrupt"))).toBe(true);
    expect(fake.events.at(-1)?.startsWith("close ")).toBe(true);
  });

  it("queues nothing when the run was stopped before it began", async () => {
    const ac = new AbortController();
    ac.abort();
    const calls: string[] = [];
    const inner = promptInner();
    const fake = liveFeedFake(async (url, init) => {
      calls.push(url);
      return inner(url, init);
    });
    await expect(engineFor(fake).run(job, () => undefined, ac.signal)).rejects.toThrow(/stopped/);
    expect(calls.some((u) => u.endsWith("/prompt"))).toBe(false);
    expect(fake.events).toEqual([]);
  });

  it("refuses before it queues when ComfyUI has no SaveImageWebsocket node", async () => {
    const fake = liveFeedFake(promptInner(), { saveNode: false });
    await expect(engineFor(fake).run(job, () => undefined, noAbort())).rejects.toThrow(
      /has no SaveImageWebsocket node/,
    );
    expect(fake.events).toEqual([]);
  });

  it("uses the turbo recipe for a turbo checkpoint and the classic one for the rest", () => {
    const turbo = txt2imgGraph(job, "sd_xl_turbo_1.0_fp16.safetensors") as Record<
      string,
      { inputs: Record<string, unknown> }
    >;
    expect(turbo["5"]?.inputs).toMatchObject({ steps: 4, cfg: 1, sampler_name: "euler_ancestral" });
    const classic = txt2imgGraph(job, "v1-5-pruned-emaonly.safetensors") as Record<
      string,
      { inputs: Record<string, unknown> }
    >;
    expect(classic["5"]?.inputs).toMatchObject({ steps: 20, cfg: 7, sampler_name: "euler" });
    expect(samplerPresetFor("sd_turbo.safetensors").steps).toBe(4);
  });

  it("runs the checkpoint the job names, not the first one the engine lists", async () => {
    const posted: Array<Record<string, { inputs: Record<string, unknown> }>> = [];
    const fake = liveFeedFake(async (url, init) => {
      if (url.includes("/object_info/CheckpointLoaderSimple")) {
        return json({
          CheckpointLoaderSimple: {
            input: { required: { ckpt_name: [["sdxl.safetensors", "v1-5.safetensors"]] } },
          },
        });
      }
      if (url.endsWith("/prompt")) {
        posted.push(JSON.parse(String(init?.body)).prompt);
        return json({ prompt_id: "p1" });
      }
      return json({}, 404);
    });
    const result = await engineFor(fake).run(
      { ...job, model: "v1-5.safetensors" },
      () => undefined,
      noAbort(),
    );
    expect(result.model).toBe("v1-5.safetensors");
    expect(posted[0]?.["1"]?.inputs.ckpt_name).toBe("v1-5.safetensors");
  });

  it("refuses a model the engine does not hold before it queues anything", async () => {
    const fake = liveFeedFake(async (url) => {
      if (url.includes("/object_info/CheckpointLoaderSimple")) return json(ckptInfo);
      return json({}, 404);
    });
    await expect(
      engineFor(fake).run({ ...job, model: "missing.safetensors" }, () => undefined, noAbort()),
    ).rejects.toThrow(/does not have missing\.safetensors/);
    expect(fake.events).toEqual([]);
  });

  it("clamps 512px-trained checkpoints down from 1024x1024 to prevent cursed artifacts", () => {
    expect(clampJobSize(1024, 1024, "sd_xl_turbo_1.0_fp16.safetensors")).toEqual({
      width: 512,
      height: 512,
    });
    expect(clampJobSize(1024, 1024, "v1-5-pruned-emaonly.safetensors")).toEqual({
      width: 512,
      height: 512,
    });
    expect(clampJobSize(1024, 1024, "flux-dev.safetensors")).toEqual({
      width: 1024,
      height: 1024,
    });
  });

  it("defaults to the highest-ranked local checkpoint instead of alphabetical order", async () => {
    const posted: Array<Record<string, { inputs: Record<string, unknown> }>> = [];
    const fake = liveFeedFake(async (url, init) => {
      if (url.includes("/object_info/CheckpointLoaderSimple")) {
        return json({
          CheckpointLoaderSimple: {
            input: {
              required: {
                ckpt_name: [
                  [
                    "sd_turbo.safetensors",
                    "sd_xl_turbo_1.0_fp16.safetensors",
                    "v1-5-pruned-emaonly.safetensors",
                  ],
                ],
              },
            },
          },
        });
      }
      if (url.endsWith("/prompt")) {
        posted.push(JSON.parse(String(init?.body)).prompt);
        return json({ prompt_id: "p1" });
      }
      return json({}, 404);
    });
    const res = await engineFor(fake).run(
      { ...job, width: 1024, height: 1024 },
      () => undefined,
      noAbort(),
    );
    expect(res.model).toBe("sd_xl_turbo_1.0_fp16.safetensors");
    expect(res.width).toBe(512);
    expect(res.height).toBe(512);
    expect(posted[0]?.["1"]?.inputs.ckpt_name).toBe("sd_xl_turbo_1.0_fp16.safetensors");
  });

  it("uses DualCLIPLoader + VAELoader for split Flux Krea checkpoints", async () => {
    const posted: Array<Record<string, { class_type: string; inputs: Record<string, unknown> }>> =
      [];
    const fake = liveFeedFake(async (url, init) => {
      if (url.endsWith("/object_info/CheckpointLoaderSimple")) {
        return json({
          CheckpointLoaderSimple: {
            input: { required: { ckpt_name: [["flux1-krea-dev_fp8_scaled.safetensors"]] } },
          },
        });
      }
      if (url.endsWith("/prompt")) {
        const body = JSON.parse(String(init?.body ?? "{}")) as {
          prompt: Record<string, { class_type: string; inputs: Record<string, unknown> }>;
        };
        posted.push(body.prompt);
        return json({ prompt_id: "p1" });
      }
      return json({}, 404);
    });
    const res = await engineFor(fake).run(
      {
        ...job,
        prompt: "cinematic lighthouse",
        model: "flux1-krea-dev_fp8_scaled.safetensors",
      },
      () => undefined,
      noAbort(),
    );

    expect(res.images).toHaveLength(1);
    expect(posted[0]?.["1"]?.inputs.ckpt_name).toBe("flux1-krea-dev_fp8_scaled.safetensors");
    expect(posted[0]?.["8"]).toEqual({
      class_type: "DualCLIPLoader",
      inputs: {
        clip_name1: "clip_l.safetensors",
        clip_name2: "t5xxl_fp8_e4m3fn.safetensors",
        type: "flux",
      },
    });
    expect(posted[0]?.["9"]).toEqual({
      class_type: "VAELoader",
      inputs: { vae_name: "ae.safetensors" },
    });
    expect(posted[0]?.["3"]?.inputs.clip).toEqual(["8", 0]);
    expect(posted[0]?.["6"]?.inputs.vae).toEqual(["9", 0]);
  });

  it("queues any graph and returns its pictures, so the eval tool can use the same path", async () => {
    const fake = liveFeedFake(promptInner());
    const pictures = await queueGraphPictures({
      id: "comfy",
      baseUrl: "http://127.0.0.1:8188",
      graph: txt2imgGraph(job, "sdxl.safetensors"),
      fetch: fake,
      webSocket: fake.webSocket,
    });
    expect(pictures.map((p) => [...p])).toEqual([[...PNG_PICTURE]]);
  });

  it("reads a picture frame's format and bytes, and passes other messages by", () => {
    const picture = pictureFromFrame(pictureFrame(PNG_PICTURE));
    expect(picture?.format).toBe(2);
    expect([...(picture?.bytes ?? [])]).toEqual([...PNG_PICTURE]);
    expect(pictureFromFrame("{}")).toBeNull();
    expect(pictureFromFrame(new ArrayBuffer(4))).toBeNull();
  });
});
