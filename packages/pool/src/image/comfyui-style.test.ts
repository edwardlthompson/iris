import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import { createComfyEngine, isFluxCheckpoint, styleGraph } from "./comfyui.js";
import type { FetchLike } from "./http.js";

const FLUX = "flux1-dev-fp8.safetensors";
const SDXL = "sd_xl_base_1.0.safetensors";
const STYLE_MODEL = "flux1-redux-dev.safetensors";
const CLIP_VISION = "sigclip_vision_patch14_384.safetensors";

const job: ImageJob = {
  prompt: "a fox in snow",
  width: 768,
  height: 512,
  count: 1,
  op: "style",
  inputImageId: "img-ref",
  contentMode: "safe",
  seed: 9,
};
const picture = new Uint8Array([137, 80, 78, 71]);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

/** The object_info shape ComfyUI sends for a node with one list input. */
const listing = (node: string, input: string, names: string[]) => ({
  [node]: { input: { required: { [input]: [names] } } },
});

type Node = { class_type: string; inputs: Record<string, unknown> };

/** A ComfyUI that lists the given files, takes an upload, runs one graph and returns one picture. */
function fakeComfy(files: {
  checkpoints: string[];
  styleModels?: string[];
  clipVisions?: string[];
}) {
  const seen: { uploaded: boolean; prompts: Array<Record<string, Node>> } = {
    uploaded: false,
    prompts: [],
  };
  let polls = 0;
  const f: FetchLike = async (url, init) => {
    if (url.endsWith("/object_info/CheckpointLoaderSimple")) {
      return json(listing("CheckpointLoaderSimple", "ckpt_name", files.checkpoints));
    }
    if (url.endsWith("/object_info/StyleModelLoader")) {
      return json(listing("StyleModelLoader", "style_model_name", files.styleModels ?? []));
    }
    if (url.endsWith("/object_info/CLIPVisionLoader")) {
      return json(listing("CLIPVisionLoader", "clip_name", files.clipVisions ?? []));
    }
    if (url.endsWith("/upload/image")) {
      seen.uploaded = init?.body instanceof FormData;
      return json({ name: "iris-ref.png" });
    }
    if (url.endsWith("/prompt")) {
      seen.prompts.push(JSON.parse(String(init?.body)).prompt);
      return json({ prompt_id: "p1" });
    }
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
  return { f, seen };
}

const ready = { checkpoints: [FLUX], styleModels: [STYLE_MODEL], clipVisions: [CLIP_VISION] };
const engineFor = (f: FetchLike) =>
  createComfyEngine({ id: "comfy", baseUrl: "http://127.0.0.1:8188", pollMs: 1, fetch: f });
const models = { styleModel: STYLE_MODEL, clipVision: CLIP_VISION };

describe("Flux style graph", () => {
  it("feeds the reference through CLIP vision and a style model into the positive prompt", () => {
    const g = styleGraph(job, FLUX, "ref.png", models) as Record<string, Node>;
    expect(g["12"]).toMatchObject({ class_type: "LoadImage", inputs: { image: "ref.png" } });
    expect(g["13"]).toMatchObject({
      class_type: "CLIPVisionLoader",
      inputs: { clip_name: CLIP_VISION },
    });
    expect(g["14"]).toMatchObject({
      class_type: "CLIPVisionEncode",
      inputs: { clip_vision: ["13", 0], image: ["12", 0], crop: "none" },
    });
    expect(g["15"]).toMatchObject({
      class_type: "StyleModelLoader",
      inputs: { style_model_name: STYLE_MODEL },
    });
    expect(g["16"]).toMatchObject({
      class_type: "StyleModelApply",
      inputs: {
        conditioning: ["2", 0],
        style_model: ["15", 0],
        clip_vision_output: ["14", 0],
        strength: 1,
        strength_type: "multiply",
      },
    });
    expect(g["5"]?.inputs.positive).toEqual(["16", 0]);
  });

  it("keeps the empty latent, so the prompt still sets the content and nothing is denoised", () => {
    const g = styleGraph(job, FLUX, "ref.png", models) as Record<string, Node>;
    expect(g["4"]?.class_type).toBe("EmptyLatentImage");
    expect(g["5"]?.inputs).toMatchObject({ latent_image: ["4", 0], denoise: 1, seed: 9 });
  });

  it("keeps the split-checkpoint text encoder as the conditioning source", () => {
    const g = styleGraph(job, "flux2_dev_fp8mixed.safetensors", "ref.png", models) as Record<
      string,
      Node
    >;
    expect(g["2"]?.inputs.clip).toEqual(["8", 0]);
    expect(g["16"]?.inputs.conditioning).toEqual(["2", 0]);
  });

  it("recognises Flux checkpoints by their family, and no others", () => {
    expect(isFluxCheckpoint(FLUX)).toBe(true);
    expect(isFluxCheckpoint("CyberRealistic_Flux_V2.1_AIO.safetensors")).toBe(true);
    expect(isFluxCheckpoint(SDXL)).toBe(false);
  });
});

describe("ComfyUI style engine", () => {
  it("advertises style when a Flux checkpoint and both style files are installed", async () => {
    const info = await engineFor(fakeComfy(ready).f).describe();
    expect(info.ops).toEqual(expect.arrayContaining(["generate", "img2img", "style"]));
  });

  it("leaves style out when no style model is installed", async () => {
    const info = await engineFor(fakeComfy({ ...ready, styleModels: [] }).f).describe();
    expect(info.ops).not.toContain("style");
  });

  it("leaves style out when no CLIP-vision file is installed", async () => {
    const info = await engineFor(fakeComfy({ ...ready, clipVisions: [] }).f).describe();
    expect(info.ops).not.toContain("style");
  });

  it("leaves style out when no Flux checkpoint is installed", async () => {
    const info = await engineFor(fakeComfy({ ...ready, checkpoints: [SDXL] }).f).describe();
    expect(info.ops).not.toContain("style");
  });

  it("uploads the reference, queues the style graph, and returns the picture", async () => {
    const { f, seen } = fakeComfy(ready);
    const out = await engineFor(f).run(job, () => undefined, new AbortController().signal, {
      image: picture,
    });
    expect(seen.uploaded).toBe(true);
    expect(seen.prompts[0]?.["12"]).toMatchObject({
      class_type: "LoadImage",
      inputs: { image: "iris-ref.png" },
    });
    expect(seen.prompts[0]?.["16"]).toMatchObject({ class_type: "StyleModelApply" });
    expect(out.images).toHaveLength(1);
  });

  it("uses an installed Flux checkpoint when none is named", async () => {
    const { f, seen } = fakeComfy({ ...ready, checkpoints: [SDXL, FLUX] });
    await engineFor(f).run(job, () => undefined, new AbortController().signal, { image: picture });
    expect(seen.prompts[0]?.["1"]?.inputs.ckpt_name).toBe(FLUX);
  });

  it("refuses a named non-Flux checkpoint before queuing anything", async () => {
    const { f, seen } = fakeComfy({ ...ready, checkpoints: [FLUX, SDXL] });
    await expect(
      engineFor(f).run({ ...job, model: SDXL }, () => undefined, new AbortController().signal, {
        image: picture,
      }),
    ).rejects.toThrow(/needs a Flux checkpoint/);
    expect(seen.prompts).toHaveLength(0);
  });

  it("refuses style when no Flux checkpoint is installed", async () => {
    const { f, seen } = fakeComfy({ ...ready, checkpoints: [SDXL] });
    await expect(
      engineFor(f).run(job, () => undefined, new AbortController().signal, { image: picture }),
    ).rejects.toThrow(/no Flux checkpoint/);
    expect(seen.prompts).toHaveLength(0);
  });

  it("refuses style when no style model is installed", async () => {
    const { f, seen } = fakeComfy({ ...ready, styleModels: [] });
    await expect(
      engineFor(f).run(job, () => undefined, new AbortController().signal, { image: picture }),
    ).rejects.toThrow(/no style model/);
    expect(seen.prompts).toHaveLength(0);
  });

  it("refuses style without a picture", async () => {
    await expect(
      engineFor(fakeComfy(ready).f).run(job, () => undefined, new AbortController().signal),
    ).rejects.toThrow(/needs an input image/);
  });
});
