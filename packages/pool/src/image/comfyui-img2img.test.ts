import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import { createComfyEngine, img2imgGraph } from "./comfyui.js";
import type { FetchLike } from "./http.js";

const job: ImageJob = {
  prompt: "a fox in snow",
  width: 768,
  height: 512,
  count: 1,
  op: "img2img",
  inputImageId: "img-ref",
  strength: 0.4,
  contentMode: "safe",
  seed: 9,
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const ckptInfo = {
  CheckpointLoaderSimple: { input: { required: { ckpt_name: [["sdxl.safetensors"]] } } },
};

type Node = { class_type: string; inputs: Record<string, unknown> };

describe("ComfyUI img2img graph", () => {
  it("loads the reference, scales it to the asked size, encodes it, and denoises by strength", () => {
    const g = img2imgGraph(job, "m.safetensors", "ref.png") as Record<string, Node>;
    expect(g["4"]).toMatchObject({ class_type: "LoadImage", inputs: { image: "ref.png" } });
    expect(g["10"]).toMatchObject({
      class_type: "ImageScale",
      inputs: { image: ["4", 0], width: 768, height: 512 },
    });
    expect(g["11"]).toMatchObject({ class_type: "VAEEncode", inputs: { pixels: ["10", 0] } });
    expect(g["5"]?.inputs).toMatchObject({ latent_image: ["11", 0], denoise: 0.4, seed: 9 });
  });

  it("has no empty latent, so the picture is the only starting point", () => {
    const g = img2imgGraph(job, "m.safetensors", "ref.png") as Record<string, Node>;
    const classes = Object.values(g).map((n) => n.class_type);
    expect(classes).not.toContain("EmptyLatentImage");
  });

  it("uses 0.6 when the job names no strength", () => {
    const g = img2imgGraph({ ...job, strength: undefined }, "m.safetensors", "ref.png") as Record<
      string,
      Node
    >;
    expect(g["5"]?.inputs.denoise).toBe(0.6);
  });

  it("keeps the VAE source for split Flux checkpoints", () => {
    const g = img2imgGraph(job, "flux2_dev_fp8mixed.safetensors", "ref.png") as Record<
      string,
      Node
    >;
    expect(g["11"]?.inputs.vae).toEqual(["9", 0]);
  });
});

describe("ComfyUI adapter img2img", () => {
  it("advertises img2img alongside generate", async () => {
    const f: FetchLike = async (url) =>
      url.includes("/object_info/") ? json(ckptInfo) : json({}, 404);
    const engine = createComfyEngine({ id: "comfy", baseUrl: "http://127.0.0.1:8188", fetch: f });
    const info = await engine.describe();
    expect(info.ops).toEqual(expect.arrayContaining(["generate", "img2img"]));
  });

  it("uploads the picture to ComfyUI's input folder, then queues the img2img graph", async () => {
    const seen: { uploaded: boolean; prompt?: Record<string, Node> } = { uploaded: false };
    let polls = 0;
    const f: FetchLike = async (url, init) => {
      if (url.includes("/object_info/")) return json(ckptInfo);
      if (url.endsWith("/upload/image")) {
        seen.uploaded = init?.body instanceof FormData;
        return json({ name: "iris-ref.png" });
      }
      if (url.endsWith("/prompt")) {
        seen.prompt = JSON.parse(String(init?.body)).prompt;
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
    const engine = createComfyEngine({
      id: "comfy",
      baseUrl: "http://127.0.0.1:8188",
      pollMs: 1,
      fetch: f,
    });
    const picture = new Uint8Array([137, 80, 78, 71]);
    const out = await engine.run(job, () => undefined, new AbortController().signal, {
      image: picture,
    });
    expect(seen.uploaded).toBe(true);
    expect(seen.prompt?.["4"]).toMatchObject({
      class_type: "LoadImage",
      inputs: { image: "iris-ref.png" },
    });
    expect(out.images).toHaveLength(1);
  });

  it("refuses img2img without a picture", async () => {
    const engine = createComfyEngine({
      id: "comfy",
      baseUrl: "http://127.0.0.1:8188",
      fetch: async (url) => (url.includes("/object_info/") ? json(ckptInfo) : json({}, 404)),
    });
    await expect(engine.run(job, () => undefined, new AbortController().signal)).rejects.toThrow(
      /needs an input image/,
    );
  });
});
