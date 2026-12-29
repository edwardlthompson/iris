import { testMedia } from "./media-test-phone.js";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildHostedPayload,
  createHostedImageEngine,
  HOSTED_IMAGE_SPECS,
  txt2imgGraph,
} from "@iris/pool";
import { applyBrandKitToPrompt, listBrandKits, saveBrandKit } from "./image-brand-kit.js";
import { createModelInstaller } from "./image-model-install.js";
import {
  COMFY_SUPPORT_ASSETS,
  FREE_IMAGE_MODELS,
  MODERN_WORKFLOW_TEMPLATES,
} from "./image-models.js";
import {
  applyComfyWorkflowBindings,
  buildVideoMotionConfig,
  detectTypographyRoute,
  listComfyWorkflows,
  saveComfyWorkflow,
} from "./image-studio-pro.js";
import { readPngMetadata, traceBitmapRunsToSvg } from "./image-studio.js";
import { ImageStore } from "./image-store.js";
import { buildXyGridJobs } from "./image-xy-grid.js";

/** The repository root, whatever folder the tests run from (packages/host or the root). */
const mediaTest = testMedia();

const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");

function makePngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  return Buffer.concat([len, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
}

describe("Section E — Image Generator & Studio", () => {
  let prevHome: string | undefined;
  let tmpHome: string;

  beforeEach(() => {
    prevHome = process.env.IRIS_HOME;
    tmpHome = mkdtempSync(join(tmpdir(), "iris-sec-e-"));
    process.env.IRIS_HOME = tmpHome;
  });

  afterEach(() => {
    if (prevHome === undefined) delete process.env.IRIS_HOME;
    else process.env.IRIS_HOME = prevHome;
    rmSync(tmpHome, { recursive: true, force: true });
  });

  it("X-004: ModelRow forwards censored flag accurately for FLUX & SD3.5 checkpoints", async () => {
    const installer = createModelInstaller({ catalogue: FREE_IMAGE_MODELS });
    const rows = await installer.states(null);
    expect(rows.find((r) => r.id === "flux1-krea-dev-fp8")?.censored).toBe(true);
    expect(rows.find((r) => r.id === "flux1-dev-fp8")?.censored).toBe(true);
    expect(rows.find((r) => r.id === "sd35-large-fp8")?.censored).toBe(true);
    expect(rows.find((r) => r.id === "cyberrealistic-flux-v21")?.censored).toBe(false);
    expect(rows.find((r) => r.id === "juggernaut-xl-v9")?.censored).toBe(false);
  });

  it("X-007 / E-001 / E-002: hosted engines emit provider-native payloads & forward params", async () => {
    const job = {
      prompt: "Red fox in snow",
      negativePrompt: "blurry",
      width: 1344,
      height: 768,
      count: 2,
      seed: 42,
      steps: 24,
      cfg: 6.5,
      op: "generate" as const,
      contentMode: "safe" as const,
    };
    const spec = (id: string) => HOSTED_IMAGE_SPECS.find((s) => s.id === id)!;
    expect(buildHostedPayload(spec("gemini-imagen"), job).parameters).toMatchObject({
      sampleCount: 2,
      aspectRatio: "16:9",
      negativePrompt: "blurry",
      seed: 42,
    });
    expect(buildHostedPayload(spec("ideogram"), job).image_request).toMatchObject({
      num_images: 2,
      negative_prompt: "blurry",
      seed: 42,
    });
    expect(buildHostedPayload(spec("leonardo"), job)).toMatchObject({
      num_images: 2,
      width: 1344,
      height: 768,
      guidance_scale: 6.5,
      num_inference_steps: 24,
    });
    expect(buildHostedPayload(spec("firefly"), job)).toMatchObject({
      numVariations: 2,
      size: { width: 1344, height: 768 },
      seeds: [42],
    });
    expect(buildHostedPayload(spec("flux-hosted"), job)).toMatchObject({
      width: 1344,
      height: 768,
      guidance: 6.5,
      steps: 24,
      seed: 42,
    });

    // Test Leonardo async polling + URL download
    let step = 0;
    const engine = createHostedImageEngine(spec("leonardo"), {
      resolveKey: async () => "tok",
      fetch: (async (url: string) => {
        step += 1;
        if (step === 1)
          return new Response(JSON.stringify({ sdGenerationJob: { generationId: "g1" } }));
        if (url.includes("/g1")) {
          return new Response(
            JSON.stringify({
              generations_by_pk: {
                status: "COMPLETE",
                generated_images: [{ url: "https://cdn.example/out.png" }],
              },
            }),
          );
        }
        return new Response(new Uint8Array([137, 80, 78, 71]));
      }) as unknown as typeof fetch,
    });
    const out = await engine.run(job, () => {}, new AbortController().signal);
    expect(out.images).toHaveLength(1);
    expect(out.images[0]?.bytes.length).toBe(4);
  });

  it("E-004 / E-005 / E-007 / E-024: catalog assets, modern templates, sampler/cfg/LoraLoader nodes", () => {
    expect(COMFY_SUPPORT_ASSETS.some((a) => a.fileName === "clip_l.safetensors")).toBe(true);
    expect(COMFY_SUPPORT_ASSETS.some((a) => a.fileName === "ae.safetensors")).toBe(true);
    expect(MODERN_WORKFLOW_TEMPLATES["flux-kontext"].mode).toBe("img2img");
    expect(MODERN_WORKFLOW_TEMPLATES["wan21-i2v"].mode).toBe("video");

    const g = txt2imgGraph(
      {
        prompt: "mountain",
        width: 1024,
        height: 1024,
        count: 1,
        op: "generate",
        contentMode: "safe",
        cfg: 4.2,
        sampler: "dpmpp_2m",
        scheduler: "karras",
        loras: [{ name: "detail.safetensors", weight: 0.75 }],
      },
      "sd_xl_base_1.0.safetensors",
    ) as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
    expect(g["200"]?.class_type).toBe("LoraLoader");
    expect(g["200"]?.inputs.lora_name).toBe("detail.safetensors");
    expect(g["5"]?.inputs.cfg).toBe(4.2);
    expect(g["5"]?.inputs.sampler_name).toBe("dpmpp_2m");
    expect(g["5"]?.inputs.scheduler).toBe("karras");
    expect(g["5"]?.inputs.model).toEqual(["200", 0]);
  });

  it("X-006 / E-031 / E-033 / E-035 / E-041 / E-043 / E-044: SVG tracer, PNG iTXt/zTXt, video workflow, brand kit, XY grid & Comfy bindings", () => {
    // E-031: real SVG <path> vector output (not embedded PNG!)
    const rgba = new Uint8Array([255, 0, 0, 255, 255, 0, 0, 255, 0, 0, 0, 0, 0, 0, 255, 255]);
    const svg = traceBitmapRunsToSvg(2, 2, rgba);
    expect(svg).toContain('<path fill="#ff0000"');
    expect(svg).not.toContain("data:image/png");

    // E-041: PNG tEXt + zTXt + iTXt metadata parser
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const tTxt = makePngChunk("tEXt", Buffer.from("parameters\0steps: 20", "utf8"));
    const zTxt = makePngChunk(
      "zTXt",
      Buffer.concat([
        Buffer.from("prompt\0\0", "latin1"),
        deflateSync(Buffer.from("dragon", "utf8")),
      ]),
    );
    const iTxt = makePngChunk("iTXt", Buffer.from("author\0\0\0\0\0iris-bot", "utf8"));
    const iEnd = makePngChunk("IEND", Buffer.alloc(0));
    const meta = readPngMetadata(Buffer.concat([sig, tTxt, zTxt, iTxt, iEnd]));
    expect(meta.parameters).toBe("steps: 20");
    expect(meta.prompt).toBe("dragon");
    expect(meta.author).toBe("iris-bot");

    // E-035: local Wan / LTX video workflow JSON
    const vid = buildVideoMotionConfig({ prompt: "waves", engine: "ltx", durationSec: 3, fps: 16 });
    expect(vid.frames).toBe(48);
    expect((vid.workflow["3"] as { class_type: string }).class_type).toBe("EmptyLTXVLatentVideo");
    expect(detectTypographyRoute('Poster saying "OPEN"').recommendedModel).toBe(
      "venice-gpt-image-2",
    );

    // E-033: brand kits
    saveBrandKit({
      name: "Iris Neon",
      palette: ["#0ea5e9", "#a855f7", "bad"],
      fontStyle: "geometric sans",
      negativeConstraints: "comic sans",
    });
    const kits = listBrandKits();
    expect(kits[0]?.palette).toEqual(["#0ea5e9", "#a855f7"]);
    const applied = applyBrandKitToPrompt("dashboard hero", kits[0]!);
    expect(applied.prompt).toContain("#0ea5e9");
    expect(applied.negativePrompt).toBe("comic sans");

    // E-043: XY grid matrix
    const cells = buildXyGridJobs({
      basePrompt: "castle",
      xAxis: { key: "cfg", values: [1, 4, 7] },
      yAxis: { key: "steps", values: [10, 20] },
      seed: 99,
    });
    expect(cells).toHaveLength(6);
    expect(cells[5]?.cfg).toBe(7);
    expect(cells[5]?.steps).toBe(20);

    // E-044: Comfy workflow save + bind
    const raw = JSON.stringify({
      "6": { class_type: "CLIPTextEncode", inputs: { text: "old prompt" } },
    });
    const saved = saveComfyWorkflow("Demo", raw);
    expect(listComfyWorkflows()[0]?.id).toBe(saved.id);
    const patched = applyComfyWorkflowBindings(raw, [
      { nodeId: "6", inputName: "text", value: "new prompt" },
    ]) as Record<string, { inputs: { text: string } }>;
    expect(patched["6"]?.inputs.text).toBe("new prompt");
  });

  it("X-005 / E-039: images-tab.js has no undefined paintGallery() or thumbs references", () => {
    const src = readFileSync(join(REPO_ROOT, "apps", "phone", "www", "images-tab.js"), "utf8");
    expect(src).not.toContain("paintGallery(");
    expect(src).not.toMatch(/\bthumbs\.get\(/);
    expect(src).not.toContain("showCreativeUpscaleSheet({");
  });

  it("E-013: emits a SeamlessTile node in the txt2img graph", async () => {
    const g = txt2imgGraph(
      {
        prompt: "brick wall",
        width: 1024,
        height: 1024,
        count: 1,
        op: "generate",
        contentMode: "safe",
        seamlessTile: true,
      },
      "sd_xl_base_1.0.safetensors",
    ) as Record<string, { class_type: string; inputs: Record<string, unknown> }>;
    expect(g["210"]?.class_type).toBe("SeamlessTile");
    expect(g["5"]?.inputs.model).toEqual(["210", 0]);
  });

  it("E-042: a corrupt unrestricted.key from the earlier store is never overwritten, and its pictures stay put", async () => {
    const imgDir = join(tmpHome, "images");
    const legacy = join(imgDir, "unrestricted");
    mkdirSync(legacy, { recursive: true });
    writeFileSync(join(tmpHome, "unrestricted.key"), "corrupt-key-bytes", "utf8");
    writeFileSync(join(legacy, "old.enc"), "not a picture", "utf8");
    writeFileSync(join(legacy, "old.meta.enc"), "not a receipt", "utf8");
    const store = new ImageStore(imgDir, { recipients: mediaTest.recipients });
    expect(await store.migrateLegacy()).toEqual({ migrated: 0, failed: 1 });
    await store.save(new Uint8Array([1, 2, 3]), {
      id: "img1",
      threadId: "t1",
      engineId: "comfyui",
      model: null,
      seed: 1,
      width: 64,
      height: 64,
      steps: 1,
      seconds: 1,
      costUsd: 0,
      prompt: "p",
      sentPrompt: "p",
      contentMode: "unrestricted",
      createdAt: Date.now(),
    });
    expect(readFileSync(join(tmpHome, "unrestricted.key"), "utf8")).toBe("corrupt-key-bytes");
    expect(readFileSync(join(legacy, "old.meta.enc"), "utf8")).toBe("not a receipt");
  });
});
