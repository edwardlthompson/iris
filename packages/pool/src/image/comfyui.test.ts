import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import { createComfyEngine, samplerPresetFor, txt2imgGraph } from "./comfyui.js";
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

  it("queues the graph, waits for history, and downloads the images", async () => {
    let polls = 0;
    const f: FetchLike = async (url) => {
      if (url.includes("/object_info/")) return json(ckptInfo);
      if (url.endsWith("/prompt")) return json({ prompt_id: "p1" });
      if (url.includes("/history/p1")) {
        polls += 1;
        return json(
          polls < 2
            ? {}
            : {
                p1: {
                  outputs: {
                    "7": { images: [{ filename: "a.png", subfolder: "", type: "output" }] },
                  },
                },
              },
        );
      }
      if (url.includes("/view?")) return new Response(new Uint8Array([137, 80]), { status: 200 });
      return json({}, 404);
    };
    const engine = createComfyEngine({
      id: "comfy",
      baseUrl: "http://127.0.0.1:8188",
      pollMs: 1,
      fetch: f,
    });
    const result = await engine.run(job, () => undefined, new AbortController().signal);
    expect(result.model).toBe("sdxl.safetensors");
    expect(result.images[0]?.bytes[0]).toBe(137);
    expect(polls).toBe(2);
  });

  it("fails clearly when no checkpoint is installed", async () => {
    const f: FetchLike = async () => json({});
    const engine = createComfyEngine({ id: "comfy", baseUrl: "http://x", fetch: f });
    await expect(engine.run(job, () => undefined, new AbortController().signal)).rejects.toThrow(
      /no checkpoint/,
    );
  });

  it("interrupts the engine when the run is stopped", async () => {
    const calls: string[] = [];
    const ac = new AbortController();
    const f: FetchLike = async (url) => {
      calls.push(url);
      if (url.includes("/object_info/")) return json(ckptInfo);
      if (url.endsWith("/prompt")) {
        setTimeout(() => ac.abort(), 5);
        return json({ prompt_id: "p1" });
      }
      return json({});
    };
    const engine = createComfyEngine({ id: "comfy", baseUrl: "http://x", pollMs: 10, fetch: f });
    await expect(engine.run(job, () => undefined, ac.signal)).rejects.toThrow(/stopped/);
    expect(calls.some((u) => u.endsWith("/interrupt"))).toBe(true);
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
    const f: FetchLike = async (url, init) => {
      if (url.includes("/object_info/")) {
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
      if (url.includes("/history/p1")) {
        return json({
          p1: {
            outputs: { "7": { images: [{ filename: "a.png", subfolder: "", type: "output" }] } },
          },
        });
      }
      if (url.includes("/view?")) return new Response(new Uint8Array([137]), { status: 200 });
      return json({}, 404);
    };
    const engine = createComfyEngine({ id: "comfy", baseUrl: "http://x", pollMs: 1, fetch: f });
    const result = await engine.run(
      { ...job, model: "v1-5.safetensors" },
      () => undefined,
      new AbortController().signal,
    );
    expect(result.model).toBe("v1-5.safetensors");
    expect(posted[0]?.["1"]?.inputs.ckpt_name).toBe("v1-5.safetensors");
  });

  it("refuses a model the engine does not hold before it queues anything", async () => {
    const calls: string[] = [];
    const f: FetchLike = async (url) => {
      calls.push(url);
      if (url.includes("/object_info/")) return json(ckptInfo);
      return json({}, 404);
    };
    const engine = createComfyEngine({ id: "comfy", baseUrl: "http://x", fetch: f });
    await expect(
      engine.run(
        { ...job, model: "missing.safetensors" },
        () => undefined,
        new AbortController().signal,
      ),
    ).rejects.toThrow(/does not have missing\.safetensors/);
    expect(calls.some((u) => u.endsWith("/prompt"))).toBe(false);
  });

  it("names the node and the error ComfyUI gives when a run fails with no image", async () => {
    const f: FetchLike = async (url) => {
      if (url.includes("/object_info/")) return json(ckptInfo);
      if (url.endsWith("/prompt")) return json({ prompt_id: "p1" });
      if (url.includes("/history/p1")) {
        return json({
          p1: {
            outputs: {},
            status: {
              status_str: "error",
              completed: true,
              messages: [
                ["execution_start", { prompt_id: "p1", timestamp: 1 }],
                [
                  "execution_error",
                  {
                    prompt_id: "p1",
                    node_id: 5,
                    node_type: "KSampler",
                    exception_type: "torch.OutOfMemoryError",
                    exception_message: "CUDA out of memory.\n Tried to allocate 2.00 GiB.",
                    timestamp: 2,
                  },
                ],
              ],
            },
          },
        });
      }
      return json({}, 404);
    };
    const engine = createComfyEngine({ id: "comfy", baseUrl: "http://x", pollMs: 1, fetch: f });
    await expect(engine.run(job, () => undefined, new AbortController().signal)).rejects.toThrow(
      "comfy returned no image. ComfyUI said: KSampler (node 5): torch.OutOfMemoryError: CUDA out of memory. Tried to allocate 2.00 GiB.",
    );
  });

  it("keeps the plain no-image error when ComfyUI gives no reason", async () => {
    const f: FetchLike = async (url) => {
      if (url.includes("/object_info/")) return json(ckptInfo);
      if (url.endsWith("/prompt")) return json({ prompt_id: "p1" });
      if (url.includes("/history/p1")) return json({ p1: { outputs: {} } });
      return json({}, 404);
    };
    const engine = createComfyEngine({ id: "comfy", baseUrl: "http://x", pollMs: 1, fetch: f });
    await expect(engine.run(job, () => undefined, new AbortController().signal)).rejects.toThrow(
      /^comfy returned no image$/,
    );
  });
});
