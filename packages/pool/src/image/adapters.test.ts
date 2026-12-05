import { describe, expect, it } from "vitest";
import type { ImageJob } from "@iris/protocol";
import { createA1111Engine } from "./a1111.js";
import { createOpenAiImagesEngine } from "./openai-images.js";
import type { FetchLike } from "./http.js";

const job: ImageJob = {
  prompt: "a fox",
  width: 512,
  height: 512,
  count: 2,
  op: "generate",
  contentMode: "safe",
};
const PNG = Buffer.from([137, 80, 78, 71]).toString("base64");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("A1111 adapter", () => {
  it("posts txt2img with the job and returns the decoded images", async () => {
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    const f: FetchLike = async (url, init) => {
      seen.push({ url, body: init?.body ? JSON.parse(String(init.body)) : {} });
      return json({ images: [PNG, PNG] });
    };
    const engine = createA1111Engine({ id: "a1111", baseUrl: "http://127.0.0.1:7860/", fetch: f });
    const result = await engine.run(
      { ...job, negativePrompt: "blurry", seed: 7 },
      () => undefined,
      new AbortController().signal,
    );
    expect(seen[0]?.url).toBe("http://127.0.0.1:7860/sdapi/v1/txt2img");
    expect(seen[0]?.body).toMatchObject({
      prompt: "a fox",
      negative_prompt: "blurry",
      seed: 7,
      batch_size: 2,
    });
    expect(result.images).toHaveLength(2);
    expect(result.images[0]?.bytes[0]).toBe(137);
    expect(result.costUsd).toBe(0);
  });

  it("names the engine and the status when it answers an error", async () => {
    const f: FetchLike = async () => json({ error: "oom" }, 500);
    const engine = createA1111Engine({ id: "a1111", baseUrl: "http://x", fetch: f });
    await expect(engine.run(job, () => undefined, new AbortController().signal)).rejects.toThrow(
      /a1111 answered 500/,
    );
  });

  it("is down when nothing answers", async () => {
    const f: FetchLike = async () => {
      throw new Error("ECONNREFUSED");
    };
    expect(await createA1111Engine({ id: "a", baseUrl: "http://x", fetch: f }).health()).toBe(
      "down",
    );
  });

  it("lists installed models and offers both content modes as a local engine", async () => {
    const f: FetchLike = async () => json([{ title: "sdxl.safetensors" }]);
    const info = await createA1111Engine({ id: "a", baseUrl: "http://x", fetch: f }).describe();
    expect(info.models).toEqual(["sdxl.safetensors"]);
    expect(info.contentModes).toEqual(["safe", "unrestricted"]);
  });
});

describe("OpenAI-style images adapter", () => {
  const make = (over: Partial<Parameters<typeof createOpenAiImagesEngine>[0]> = {}) =>
    createOpenAiImagesEngine({
      id: "cloud",
      baseUrl: "https://api.example.test/v1",
      model: "img-1",
      pricePerImageUsd: 0.04,
      resolveKey: async () => "k-123",
      fetch: async () => json({ data: [{ b64_json: PNG }, { b64_json: PNG }] }),
      ...over,
    });

  it("returns images, prices them, and is Safe-only unless the user marked it", async () => {
    const engine = make();
    const result = await engine.run(job, () => undefined, new AbortController().signal);
    expect(result.images).toHaveLength(2);
    expect(result.costUsd).toBeCloseTo(0.08);
    expect((await engine.describe()).contentModes).toEqual(["safe"]);
    expect((await make({ userMarkedUnrestricted: true }).describe()).contentModes).toContain(
      "unrestricted",
    );
  });

  it("sends the key as a bearer header and never puts it in the result", async () => {
    let auth = "";
    const engine = make({
      fetch: async (_u, init) => {
        auth = String((init?.headers as Record<string, string>).authorization);
        return json({ data: [{ b64_json: PNG }] });
      },
    });
    const result = await engine.run(job, () => undefined, new AbortController().signal);
    expect(auth).toBe("Bearer k-123");
    expect(JSON.stringify(result)).not.toContain("k-123");
  });

  it("fails clearly when no key is set, without calling the network", async () => {
    let called = false;
    const engine = make({
      resolveKey: async () => null,
      fetch: async () => {
        called = true;
        return json({});
      },
    });
    await expect(engine.run(job, () => undefined, new AbortController().signal)).rejects.toThrow(
      /no key set/,
    );
    expect(called).toBe(false);
  });

  it("fails when the reply holds no image", async () => {
    const engine = make({ fetch: async () => json({ data: [{}] }) });
    await expect(engine.run(job, () => undefined, new AbortController().signal)).rejects.toThrow(
      /no image/,
    );
  });
});

describe("A1111 adapter: img2img, inpaint and upscale", () => {
  const picture = new Uint8Array([9, 8, 7, 6]);
  const mask = new Uint8Array([1, 2, 3, 4]);
  const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64");
  const base = { prompt: "a fox", width: 512, height: 512, count: 1, contentMode: "safe" as const };
  const none = () => new AbortController().signal;
  /** A 24-byte PNG header: the signature, then an IHDR chunk carrying the size. Enough for the size check. */
  const pngHeader = (width: number, height: number) => {
    const b = Buffer.alloc(24);
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(b, 0);
    b.writeUInt32BE(13, 8);
    b.write("IHDR", 12, "latin1");
    b.writeUInt32BE(width, 16);
    b.writeUInt32BE(height, 20);
    return new Uint8Array(b);
  };

  it("lists img2img, inpaint and upscale as ops it can run", async () => {
    const info = await createA1111Engine({
      id: "a",
      baseUrl: "http://x",
      fetch: async () => json([]),
    }).describe();
    expect(info.ops).toEqual(["generate", "img2img", "inpaint", "upscale"]);
  });

  it("img2img sends the input picture and the strength, and no mask", async () => {
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    const f: FetchLike = async (url, init) => {
      seen.push({ url, body: JSON.parse(String(init?.body)) });
      return json({ images: [PNG] });
    };
    const engine = createA1111Engine({ id: "a1111", baseUrl: "http://127.0.0.1:7860/", fetch: f });
    const out = await engine.run(
      { ...base, op: "img2img", inputImageId: "img1", strength: 0.4 },
      () => undefined,
      none(),
      { image: picture },
    );
    expect(seen[0]?.url).toBe("http://127.0.0.1:7860/sdapi/v1/img2img");
    expect(seen[0]?.body).toMatchObject({
      init_images: [b64(picture)],
      denoising_strength: 0.4,
      prompt: "a fox",
    });
    expect(seen[0]?.body).not.toHaveProperty("mask");
    expect(out.images).toHaveLength(1);
  });

  it("inpaint also sends the mask, with white marking the part to repaint", async () => {
    const seen: Array<Record<string, unknown>> = [];
    const f: FetchLike = async (_url, init) => {
      seen.push(JSON.parse(String(init?.body)));
      return json({ images: [PNG] });
    };
    const engine = createA1111Engine({ id: "a1111", baseUrl: "http://x", fetch: f });
    await engine.run({ ...base, op: "inpaint", inputImageId: "img1" }, () => undefined, none(), {
      image: picture,
      mask,
    });
    expect(seen[0]).toMatchObject({
      init_images: [b64(picture)],
      mask: b64(mask),
      inpainting_mask_invert: 0,
    });
  });

  it("upscale posts the picture to extra-single-image with the factor", async () => {
    const seen: Array<{ url: string; body: Record<string, unknown> }> = [];
    const f: FetchLike = async (url, init) => {
      seen.push({ url, body: JSON.parse(String(init?.body)) });
      return json({ image: PNG, html_info: "" });
    };
    const engine = createA1111Engine({ id: "a1111", baseUrl: "http://x", fetch: f });
    const out = await engine.run(
      { ...base, op: "upscale", inputImageId: "img1", scale: 4 },
      () => undefined,
      none(),
      { image: picture },
    );
    expect(seen[0]?.url).toBe("http://x/sdapi/v1/extra-single-image");
    expect(seen[0]?.body).toMatchObject({
      image: b64(picture),
      upscaling_resize: 4,
      upscaler_1: "Lanczos",
    });
    expect(out.images).toHaveLength(1);
  });

  it("refuses an op whose input is missing, before any network call", async () => {
    let called = false;
    const f: FetchLike = async () => {
      called = true;
      return json({});
    };
    const engine = createA1111Engine({ id: "a1111", baseUrl: "http://x", fetch: f });
    await expect(
      engine.run({ ...base, op: "img2img", inputImageId: "i" }, () => undefined, none()),
    ).rejects.toThrow(/img2img needs an input image/);
    await expect(
      engine.run({ ...base, op: "inpaint", inputImageId: "i" }, () => undefined, none(), {
        image: picture,
      }),
    ).rejects.toThrow(/inpaint needs a mask image/);
    expect(called).toBe(false);
  });

  it("reads the size of the result from its PNG header", async () => {
    const f: FetchLike = async () =>
      json({ image: Buffer.from(pngHeader(1024, 768)).toString("base64") });
    const engine = createA1111Engine({ id: "a1111", baseUrl: "http://x", fetch: f });
    const out = await engine.run(
      { ...base, op: "upscale", inputImageId: "img1", scale: 2 },
      () => undefined,
      none(),
      { image: picture },
    );
    expect(out.width).toBe(1024);
    expect(out.height).toBe(768);
  });
});
