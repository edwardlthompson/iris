import { describe, expect, it } from "vitest";
import { EngineInfoSchema, ImageJobSchema, ImageContentModeSchema } from "./image.js";

const info = {
  id: "comfy-local",
  kind: "local",
  models: ["sdxl"],
  ops: ["generate", "upscale"],
  contentModes: ["safe", "unrestricted"],
  dialect: "tags",
  sizes: [{ width: 1024, height: 1024 }],
  pricePerImageUsd: 0,
};

describe("image protocol", () => {
  it("accepts a local engine description", () => {
    expect(EngineInfoSchema.parse(info).id).toBe("comfy-local");
  });

  it("requires every engine to support Safe mode", () => {
    expect(() => EngineInfoSchema.parse({ ...info, contentModes: ["unrestricted"] })).toThrow();
  });

  it("rejects an unknown op or content mode", () => {
    expect(() => EngineInfoSchema.parse({ ...info, ops: ["video"] })).toThrow();
    expect(ImageContentModeSchema.safeParse("nsfw").success).toBe(false);
  });

  it("defaults a job to Safe mode, one image, and the generate op", () => {
    const job = ImageJobSchema.parse({ prompt: "a red fox", width: 512, height: 512 });
    expect(job.contentMode).toBe("safe");
    expect(job.op).toBe("generate");
    expect(job.count).toBe(1);
  });

  it("rejects an empty prompt and absurd sizes", () => {
    expect(() => ImageJobSchema.parse({ prompt: "  ", width: 512, height: 512 })).toThrow();
    expect(() => ImageJobSchema.parse({ prompt: "x", width: 99999, height: 512 })).toThrow();
  });

  it("requires an input image for img2img, inpaint and upscale", () => {
    const base = { prompt: "x", width: 512, height: 512 };
    expect(() => ImageJobSchema.parse({ ...base, op: "upscale" })).toThrow();
    expect(ImageJobSchema.parse({ ...base, op: "upscale", inputImageId: "img1" }).op).toBe(
      "upscale",
    );
  });

  it("takes a denoise strength from 0 to 1 for img2img, and an upscale factor of 2 or 4", () => {
    const base = { prompt: "x", width: 512, height: 512, inputImageId: "img1" };
    expect(ImageJobSchema.parse({ ...base, op: "img2img", strength: 0.4 }).strength).toBe(0.4);
    expect(() => ImageJobSchema.parse({ ...base, op: "img2img", strength: 1.5 })).toThrow();
    expect(ImageJobSchema.parse({ ...base, op: "upscale", scale: 4 }).scale).toBe(4);
    expect(() => ImageJobSchema.parse({ ...base, op: "upscale", scale: 3 })).toThrow();
  });

  it("takes an optional checkpoint name, and refuses an empty name or a path", () => {
    const base = { prompt: "x", width: 512, height: 512 };
    const named = "sd_xl_turbo_1.0_fp16.safetensors";
    expect(ImageJobSchema.parse({ ...base, model: named }).model).toBe(named);
    expect(() => ImageJobSchema.parse({ ...base, model: "" })).toThrow();
    expect(() => ImageJobSchema.parse({ ...base, model: "../secret.safetensors" })).toThrow();
    expect(() => ImageJobSchema.parse({ ...base, model: "D:\\models\\x.safetensors" })).toThrow();
  });
});

describe("style reference op", () => {
  it("is an op an engine can declare", () => {
    const engine = {
      id: "comfy",
      kind: "local",
      models: [],
      ops: ["generate", "style"],
      contentModes: ["safe"],
      dialect: "tags",
      sizes: [{ width: 1024, height: 1024 }],
    };
    expect(EngineInfoSchema.parse(engine).ops).toEqual(["generate", "style"]);
  });

  it("needs a reference picture, as img2img does", () => {
    const base = { prompt: "a fox", width: 512, height: 512 };
    expect(() => ImageJobSchema.parse({ ...base, op: "style" })).toThrow();
    expect(ImageJobSchema.parse({ ...base, op: "style", inputImageId: "img1" }).op).toBe("style");
  });
});
