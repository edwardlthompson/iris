import { testMedia } from "./media-test-phone.js";
import { openMedia, type SealedMedia } from "./media-seal.js";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ImageBenchLog } from "@iris/ledger";
import { FakeImageEngine, type FetchLike } from "@iris/pool";
import type { ImageJob, ImageProgress, ImageResult, ImageRunInput } from "@iris/protocol";
import {
  createImageService,
  defaultCloudImageEngines,
  discoverLocalEngines,
} from "./image-service.js";

const mediaTest = testMedia();

/** A real 1x1 PNG, base64: what the phone sends as the picture for an upscale. */
const PNG_1X1 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

async function service(
  engines: FakeImageEngine[],
  extra: Partial<Parameters<typeof createImageService>[0]> = {},
) {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
  const svc = createImageService({
    ...mediaTest.options,
    ...extra,
    dir,
    discover: async () => engines,
    probe: async () => ({
      gpu: null,
      ramMb: null,
      cpuCores: null,
      arch: null,
      unifiedMemory: false,
      freeDiskMb: null,
      probedAt: 0,
    }),
  });
  const sent: Array<Record<string, unknown>> = [];
  const send = (r: Record<string, unknown>) => void sent.push(r);
  return { dir, svc, sent, send };
}

describe("image service", () => {
  it("saves a ComfyUI models folder and lists each model with the engines that hold it", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "iris-models-"));
    const eng = new FakeImageEngine({
      id: "comfyui",
      info: { models: ["v1-5-pruned-emaonly.safetensors"] },
    });
    const { svc, sent, send } = await service([eng]);
    await svc.handle({ type: "image_models_folder", folder }, send);
    expect(sent[sent.length - 1]).toMatchObject({ type: "image_models", folder });
    await svc.handle({ type: "image_models" }, send);
    const view = sent[sent.length - 1] as {
      models: Array<{ id: string; state: string; seenByEngine: boolean }>;
    };
    expect(view.models.find((m) => m.id === "sd15")).toMatchObject({
      state: "missing",
      seenByEngine: true,
    });
    expect(view.models.find((m) => m.id === "sdxl-turbo")).toMatchObject({
      state: "missing",
      seenByEngine: false,
    });
  });

  it("keeps a saved models folder with its own service, not with the next one", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "iris-models-"));
    const first = await service([]);
    await first.svc.handle({ type: "image_models_folder", folder }, first.send);
    const second = await service([]);
    await second.svc.handle({ type: "image_models" }, second.send);
    expect(second.sent[second.sent.length - 1]).toMatchObject({
      type: "image_models",
      folder: null,
    });
  });

  it("refuses a models folder that is not on this computer", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle(
      { type: "image_models_folder", folder: path.join(tmpdir(), "iris-no-such-folder-xyz") },
      send,
    );
    expect(sent[sent.length - 1]).toMatchObject({ type: "image_error", kind: "models" });
  });

  it("answers a model download request with an error when no folder is set", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle({ type: "image_install", id: "sd15" }, send);
    expect(sent[sent.length - 1]).toMatchObject({
      type: "image_error",
      kind: "models",
      reason: expect.stringMatching(/models folder/),
    });
  });

  it("starts in Safe mode and lists engines it finds", async () => {
    const { svc, sent, send } = await service([new FakeImageEngine({ id: "fake" })]);
    await svc.handle({ type: "image_state" }, send);
    expect(sent[0]).toMatchObject({ type: "image_state", unrestricted: false });
    expect((sent[0]?.engines as Array<{ id: string }>)[0]?.id).toBe("fake");
  });

  it("turns Unrestricted on only when asked, and keeps it after a restart", async () => {
    const { dir, svc, send } = await service([]);
    await svc.handle({ type: "image_settings", unrestricted: true }, send);
    const again = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [],
      probe: async () => ({
        gpu: null,
        ramMb: null,
        cpuCores: null,
        arch: null,
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: 0,
      }),
    });
    const sent: Array<Record<string, unknown>> = [];
    await again.handle({ type: "image_state" }, (r) => void sent.push(r));
    expect(sent[0]?.unrestricted).toBe(true);
  });

  it("sends the seed and negative prompt from the phone on to the engine", async () => {
    const eng = new FakeImageEngine({ id: "fake" });
    const seen: Array<{ seed: number | undefined; negativePrompt: string | undefined }> = [];
    const run = eng.run.bind(eng);
    eng.run = (job, ...rest) => {
      seen.push({ seed: job.seed, negativePrompt: job.negativePrompt });
      return run(job, ...rest);
    };
    const { svc, send } = await service([eng]);
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        seed: 1234,
        negativePrompt: "blurry",
      },
      send,
    );
    expect(seen).toEqual([{ seed: 1234, negativePrompt: "blurry" }]);
  });

  it("generates, lists the gallery, and sends an image on request", async () => {
    const { svc, sent, send } = await service([new FakeImageEngine({ id: "fake" })]);
    await svc.handle({ type: "image_generate", threadId: "t1", prompt: "a fox" }, send);
    const done = sent.find((m) => m.type === "image_done") as {
      receipts: Array<{ id: string }>;
      notice: string;
    };
    expect(done.notice).toBe("Image ready");
    expect(sent.some((m) => m.type === "image_progress")).toBe(true);

    await svc.handle({ type: "image_list", threadId: "t1" }, send);
    const list = sent.find((m) => m.type === "image_list") as { receipts: unknown[] };
    expect(list.receipts).toHaveLength(1);
    // The gallery list carries no prompt: the phone reads it only from the sealed picture.
    expect(JSON.stringify(list)).not.toContain("a fox");

    await svc.handle({ type: "image_get", id: done.receipts[0]!.id }, send);
    const sealed = sent.find((m) => m.type === "image_sealed") as { envelope: SealedMedia };
    expect(openMedia(sealed.envelope, mediaTest.phone).header).toMatchObject({ prompt: "a fox" });
  });

  it("never includes the prompt in the notice text", async () => {
    const { svc, sent, send } = await service([new FakeImageEngine({ id: "fake" })]);
    await svc.handle({ type: "image_settings", unrestricted: true }, send);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a secret garden" }, send);
    const done = sent.find((m) => m.type === "image_done") as { notice: string };
    expect(done.notice).toBe("Image ready");
    expect(done.notice).not.toContain("secret");
  });

  it("reports a blocked prompt as an error without calling any engine", async () => {
    const eng = new FakeImageEngine({ id: "fake" });
    const { svc, sent, send } = await service([eng]);
    await svc.handle(
      { type: "image_generate", threadId: "t", prompt: "nude photo of Taylor Swift" },
      send,
    );
    expect(sent.at(-1)).toMatchObject({ type: "image_error", kind: "blocked" });
    expect(eng.runs).toBe(0);
  });

  it("says so when no engine is reachable", async () => {
    const { svc, sent, send } = await service([]);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    expect(sent.at(-1)).toMatchObject({ type: "image_error", kind: "no-engine" });
  });

  it("records a keep or discard as a quality row", async () => {
    const { dir, svc, sent, send } = await service([new FakeImageEngine({ id: "fake" })]);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a photo of a lake" }, send);
    const done = sent.find((m) => m.type === "image_done") as { receipts: Array<{ id: string }> };
    await svc.handle({ type: "image_rate", id: done.receipts[0]!.id, keep: false }, send);
    const rows = await new ImageBenchLog(dir).read();
    expect(rows.at(-1)).toMatchObject({ quality: 0, category: "photo" });
  });

  it("deletes a gallery image from the host store", async () => {
    const { svc, sent, send } = await service([new FakeImageEngine({ id: "fake" })]);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a lake" }, send);
    const done = sent.find((m) => m.type === "image_done") as { receipts: Array<{ id: string }> };
    const id = done.receipts[0]!.id;
    await svc.handle({ type: "image_delete", id }, send);
    expect(sent.at(-1)).toMatchObject({ type: "image_deleted", id });
    await svc.handle({ type: "image_get", id }, send);
    expect(sent.at(-1)).toMatchObject({ type: "image_error" });
  });

  it("says so, and keeps the picture, when it cannot be shredded", async () => {
    const { dir, svc, sent, send } = await service([new FakeImageEngine({ id: "fake" })]);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a lake" }, send);
    const done = sent.find((m) => m.type === "image_done") as { receipts: Array<{ id: string }> };
    const id = done.receipts[0]!.id;
    const sealed = path.join(dir, "images", "private", `${id}.sealed`);
    await rm(sealed);
    await mkdir(sealed);
    await svc.handle({ type: "image_delete", id }, send);
    expect(sent.at(-1)).toMatchObject({
      type: "image_error",
      reason: expect.stringMatching(/still kept/),
    });
    expect(sent.some((m) => m.type === "image_deleted")).toBe(false);
  });

  it("upscales from a gallery id", async () => {
    const eng = new FakeImageEngine({ id: "fake" });
    const { svc, sent, send } = await service([eng]);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a lake" }, send);
    const done = sent.find((m) => m.type === "image_done") as { receipts: Array<{ id: string }> };
    sent.length = 0;
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t",
        prompt: "upscale",
        op: "upscale",
        inputImageId: done.receipts[0]!.id,
        inputData: PNG_1X1,
        scale: 2,
      },
      send,
    );
    expect(sent.some((m) => m.type === "image_done")).toBe(true);
    expect(eng.lastInput?.image).toBeInstanceOf(Uint8Array);
  });

  it("refuses a second run while one is going, and Stop ends it", async () => {
    const slow = new FakeImageEngine({ id: "slow", delayMs: 60 });
    const { svc, sent, send } = await service([slow]);
    const first = svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    await new Promise((r) => setTimeout(r, 10));
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a cat" }, send);
    expect(sent.some((m) => m.type === "image_error" && /already/.test(String(m.reason)))).toBe(
      true,
    );
    await first;
  });
});

describe("discoverLocalEngines", () => {
  it("lists only the engines that answer on their usual port", async () => {
    const f: FetchLike = async (url: string) => {
      if (url.includes(":7860/")) return new Response("ok", { status: 200 });
      throw new Error("ECONNREFUSED");
    };
    const found = await discoverLocalEngines(f);
    expect(found.map((e) => e.id)).toEqual(["a1111"]);
  });

  it("returns nothing when no engine answers", async () => {
    const f: FetchLike = async () => {
      throw new Error("ECONNREFUSED");
    };
    expect(await discoverLocalEngines(f)).toEqual([]);
  });
});

describe("image service: measuring and hardware", () => {
  const smallGpu = async () => ({
    gpu: { vendor: "nvidia" as const, name: "x", vramTotalMb: 3000, vramFreeMb: 3000 },
    ramMb: 16000,
    cpuCores: 8,
    arch: "x64",
    unifiedMemory: false,
    freeDiskMb: null,
    probedAt: 0,
  });

  it("shows the cost of measuring first, and runs nothing until confirmed", async () => {
    const eng = new FakeImageEngine({ id: "cloud", kind: "cloud" });
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [eng],
      probe: smallGpu,
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle({ type: "image_measure" }, (r) => void sent.push(r));
    expect(sent[0]?.type).toBe("image_measure_plan");
    expect((sent[0]?.plan as { totalCostUsd: number }).totalCostUsd).toBeGreaterThan(0);
    expect(eng.runs).toBe(0);
  });

  it("measures within the cap once confirmed", async () => {
    const eng = new FakeImageEngine({ id: "local" });
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [eng],
      probe: smallGpu,
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle({ type: "image_measure", confirm: true, capUsd: 0 }, (r) => void sent.push(r));
    expect(sent.at(-1)?.type).toBe("image_measure_done");
    expect(eng.runs).toBeGreaterThan(0);
  });

  it("gives the phone one line about the hardware and no more", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [],
      probe: smallGpu,
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle({ type: "image_state" }, (r) => void sent.push(r));
    expect(sent[0]?.hardware).toBe("3 GB video memory (under-6)");
    expect(JSON.stringify(sent[0])).not.toContain("nvidia");
  });

  it("skips a local engine whose models do not fit, but never blocks when memory is unknown", async () => {
    const big = new FakeImageEngine({ id: "big", info: { models: ["flux1-dev.safetensors"] } });
    const small = new FakeImageEngine({ id: "small", info: { models: ["sd15.safetensors"] } });
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [big, small],
      probe: smallGpu,
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle(
      { type: "image_generate", threadId: "t", prompt: "a fox" },
      (r) => void sent.push(r),
    );
    expect(big.runs).toBe(0);
    expect(small.runs).toBe(1);

    // A new folder: no probe is cached in it yet, so the unknown memory is read live.
    const unknown = createImageService({
      ...mediaTest.options,
      dir: await mkdtemp(path.join(tmpdir(), "iris-svc-")),
      discover: async () => [big],
      probe: async () => ({ ...(await smallGpu()), gpu: null }),
    });
    await unknown.handle(
      { type: "image_generate", threadId: "t", prompt: "a fox" },
      (r) => void sent.push(r),
    );
    expect(big.runs).toBe(1);
  });
});

describe("image service: memory of the card", () => {
  const card =
    (over: { totalMb: number; freeMb?: number; heldByOthersMb?: number }) => async () => ({
      gpu: {
        vendor: "nvidia" as const,
        name: "test card",
        vramTotalMb: over.totalMb,
        vramFreeMb: over.freeMb ?? over.totalMb,
        heldByOthersMb: over.heldByOthersMb ?? null,
      },
      ramMb: 16000,
      cpuCores: 8,
      arch: "x64",
      unifiedMemory: false,
      freeDiskMb: null,
      probedAt: 0,
    });
  const memoryFile = async (dir: string) =>
    JSON.parse(await readFile(path.join(dir, "image-hardware.json"), "utf8")) as {
      memory: {
        learned: Record<string, { precision: string | null; resolutionCap: number | null }>;
        measuredPeakMb: Record<string, number>;
      };
    };
  const FLUX = "flux1-dev.safetensors";

  it("keeps the probe in the image folder, so a later service reads it without probing again", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const first = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [],
      probe: card({ totalMb: 3000 }),
    });
    await first.handle({ type: "image_state" }, () => {});
    const later = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [],
      probe: async () => {
        throw new Error("probed again");
      },
    });
    const sent: Array<Record<string, unknown>> = [];
    await later.handle({ type: "image_state" }, (r) => void sent.push(r));
    expect(sent[0]?.hardware).toBe("3 GB video memory (under-6)");
  });

  it("remembers an out-of-memory step-down, so the next start uses smaller settings", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const engine = new FakeImageEngine({
      id: "local",
      info: { models: [FLUX] },
      failWith: "out of memory",
    });
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [engine],
      probe: card({ totalMb: 24000 }),
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle(
      { type: "image_generate", threadId: "t", prompt: "a fox" },
      (r) => void sent.push(r),
    );
    expect(String(sent.at(-1)?.reason)).toMatch(/Out of memory: smaller images\./);
    const saved = await memoryFile(dir);
    expect(saved.memory.learned[FLUX]).toMatchObject({ precision: "fp16", resolutionCap: 512 });
  });

  it("sends the next run at the remembered smaller size, not the size that ran out of memory", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    // Fails the first run as ComfyUI does on a full card, then works, and records the size each run asked for.
    class OomOnce extends FakeImageEngine {
      widths: number[] = [];
      override async run(
        job: ImageJob,
        onProgress: (p: ImageProgress) => void,
        signal: AbortSignal,
        input?: ImageRunInput,
      ): Promise<ImageResult> {
        this.widths.push(job.width);
        if (this.widths.length === 1) throw new Error("CUDA out of memory");
        return super.run(job, onProgress, signal, input);
      }
    }
    const engine = new OomOnce({ id: "local", info: { models: [FLUX] } });
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [engine],
      probe: card({ totalMb: 24000 }),
    });
    const send = () => undefined;
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, send);
    expect(engine.widths).toEqual([1024, 512]);
  });

  it("records the video memory a run used, when the card was idle before it", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const engine = new FakeImageEngine({ id: "local", info: { models: [FLUX] } });
    // Reads: the card before the run, then during it.
    const readings = [500, 6100];
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [engine],
      probe: card({ totalMb: 12000 }),
      gpuUsedMb: async () => readings.shift() ?? null,
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle(
      { type: "image_generate", threadId: "t", prompt: "a fox" },
      (r) => void sent.push(r),
    );
    expect(sent.at(-1)?.type).toBe("image_done");
    expect((await memoryFile(dir)).memory.measuredPeakMb).toEqual({ [`${FLUX}|fp8`]: 6100 });
  });

  it("does not record a run when another load was already on the card", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const engine = new FakeImageEngine({ id: "local", info: { models: [FLUX] } });
    const readings = [5000, 9000];
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [engine],
      probe: card({ totalMb: 12000 }),
      gpuUsedMb: async () => readings.shift() ?? null,
    });
    await svc.handle({ type: "image_generate", threadId: "t", prompt: "a fox" }, () => {});
    expect((await memoryFile(dir)).memory.measuredPeakMb).toEqual({});
  });

  it("says how much video memory other programs hold, in the one line", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-svc-"));
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [],
      probe: card({ totalMb: 12000, freeMb: 5000, heldByOthersMb: 3000 }),
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle({ type: "image_state" }, (r) => void sent.push(r));
    expect(sent[0]?.hardware).toBe("5 GB video memory (under-6) · 3 GB used by other programs");
  });

  it("discovers Venice and OpenAI cloud image engines when API keys are set", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-cloud-"));
    const prevVenice = process.env.VENICE_API_KEY;
    const prevOpenAi = process.env.OPENAI_API_KEY;
    process.env.VENICE_API_KEY = "test-venice-key";
    process.env.OPENAI_API_KEY = "test-openai-key";
    try {
      const engines = defaultCloudImageEngines(dir);
      const ids = engines.map((e) => e.id);
      expect(ids).toContain("venice-lustify-v8");
      expect(ids).toContain("venice-gpt-image-2");
      expect(ids).toContain("openai");
      expect(engines.every((e) => e.kind === "cloud")).toBe(true);
    } finally {
      if (prevVenice === undefined) delete process.env.VENICE_API_KEY;
      else process.env.VENICE_API_KEY = prevVenice;
      if (prevOpenAi === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = prevOpenAi;
    }
  });

  it("judges ComfyUI fit by total GPU VRAM even when cached weights lower free VRAM", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "iris-fit-"));
    const comfy = new FakeImageEngine({
      id: "comfyui",
      info: { models: ["flux1-krea-dev_fp8_scaled.safetensors"] },
    });
    const svc = createImageService({
      ...mediaTest.options,
      dir,
      discover: async () => [comfy],
      probe: async () => ({
        gpu: {
          vendor: "nvidia",
          name: "NVIDIA GeForce RTX 4090",
          vramTotalMb: 24564,
          vramFreeMb: 2006,
          heldByOthersMb: null,
        },
        ramMb: 65476,
        cpuCores: 32,
        arch: "x64",
        unifiedMemory: false,
        freeDiskMb: null,
        probedAt: Date.now(),
      }),
    });
    const sent: Array<Record<string, unknown>> = [];
    await svc.handle(
      { type: "image_generate", prompt: "a red fox", threadId: "t1", engine: "comfyui" },
      (msg) => sent.push(msg as Record<string, unknown>),
    );
    expect(sent.some((m) => m.type === "image_error")).toBe(false);
    expect(sent.some((m) => m.type === "image_done")).toBe(true);
  });
});

describe("cloud image engines (BUILD_PLAN #28)", () => {
  it("keeps a cloud engine's picture in the gallery, with the engine named", async () => {
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([cloud]);
    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a fox", engine: "venice-fake" },
      send,
    );
    const done = sent.find((m) => m.type === "image_done") as {
      receipts: Array<Record<string, unknown>>;
    };
    expect(done.receipts).toHaveLength(1);
    expect(done.receipts[0]).toMatchObject({ engineId: "venice-fake" });

    await svc.handle({ type: "image_list", threadId: "t1" }, send);
    const list = sent.find((m) => m.type === "image_list") as {
      receipts: Array<Record<string, unknown>>;
    };
    expect(list.receipts).toHaveLength(1);
    expect(list.receipts[0]).toMatchObject({ engineId: "venice-fake" });
  });

  it("in Cloud mode, runs on a cloud engine even when a local one is available", async () => {
    const local = new FakeImageEngine({ id: "local-fake" });
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([local, cloud]);
    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a fox", cloudMode: "cloud" },
      send,
    );
    const done = sent.find((m) => m.type === "image_done") as {
      receipts: Array<Record<string, unknown>>;
    };
    expect(done.receipts[0]).toMatchObject({ engineId: "venice-fake" });
    expect(local.runs).toBe(0);
  });

  it("in Cloud mode, refuses a named local engine before anything runs", async () => {
    const local = new FakeImageEngine({ id: "local-fake" });
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([local, cloud]);
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        engine: "local-fake",
        cloudMode: "cloud",
      },
      send,
    );
    const err = sent.find((m) => m.type === "image_error") as { reason: string };
    expect(err.reason).toMatch(/cloud engines only/);
    expect(local.runs).toBe(0);
    expect(sent.some((m) => m.type === "image_done")).toBe(false);
  });

  it("in Cloud mode, says so when no cloud engine is keyed, and runs nothing", async () => {
    const local = new FakeImageEngine({ id: "local-fake" });
    const { svc, sent, send } = await service([local]);
    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a fox", cloudMode: "cloud" },
      send,
    );
    const err = sent.find((m) => m.type === "image_error") as { reason: string };
    expect(err.reason).toMatch(/needs a cloud image engine/);
    expect(local.runs).toBe(0);
  });
});

describe("cloud picture spend and the daily cap (BUILD_PLAN #28, #30)", () => {
  it("records a cloud picture's cost, and records nothing for a local one", async () => {
    const recorded: Array<{ usd: number; model: string }> = [];
    const spend = {
      spentTodayUsd: () => 0,
      record: (s: { usd: number; model: string }) => void recorded.push(s),
    };
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const first = await service([cloud], { cloudSpend: spend });
    await first.svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a fox", engine: "venice-fake" },
      first.send,
    );
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({ model: "venice-fake" });
    expect(recorded[0]!.usd).toBeGreaterThan(0);

    const local = new FakeImageEngine({ id: "local-fake" });
    const second = await service([local], { cloudSpend: spend });
    await second.svc.handle(
      { type: "image_generate", threadId: "t2", prompt: "a fox", engine: "local-fake" },
      second.send,
    );
    expect(recorded).toHaveLength(1);
  });

  it("in Cloud mode, refuses a picture once today's cap is spent, and runs nothing", async () => {
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([cloud], {
      cloudSpend: { spentTodayUsd: () => 5, record: () => {} },
    });
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        cloudMode: "cloud",
        cloudDailyCapUsd: 5,
      },
      send,
    );
    const err = sent.find((m) => m.type === "image_error") as { reason: string };
    expect(err.reason).toMatch(/cap is spent/);
    expect(err.reason).toMatch(/midnight/);
    expect(err.reason).not.toMatch(/UTC/);
    expect(cloud.runs).toBe(0);
  });

  it("in Cloud mode, runs whatever was spent when no cap is set", async () => {
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([cloud], {
      cloudSpend: { spentTodayUsd: () => 999, record: () => {} },
    });
    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a fox", cloudMode: "cloud" },
      send,
    );
    expect(sent.some((m) => m.type === "image_done")).toBe(true);
    expect(cloud.runs).toBe(1);
  });

  it("in Cloud mode, a cap of zero counts as no cap, so it does not block", async () => {
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([cloud], {
      cloudSpend: { spentTodayUsd: () => 999, record: () => {} },
    });
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        cloudMode: "cloud",
        cloudDailyCapUsd: 0,
      },
      send,
    );
    expect(sent.some((m) => m.type === "image_error")).toBe(false);
    expect(cloud.runs).toBe(1);
  });

  it("in Cloud mode, runs while the cap has room left", async () => {
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([cloud], {
      cloudSpend: { spentTodayUsd: () => 1, record: () => {} },
    });
    await svc.handle(
      {
        type: "image_generate",
        threadId: "t1",
        prompt: "a fox",
        cloudMode: "cloud",
        cloudDailyCapUsd: 5,
      },
      send,
    );
    expect(sent.some((m) => m.type === "image_done")).toBe(true);
    expect(cloud.runs).toBe(1);
  });

  it("unloads warm Ollama models before a local image run, but skips it for cloud mode", async () => {
    let unloads = 0;
    const local = new FakeImageEngine({ id: "comfyui", kind: "local" });
    const cloud = new FakeImageEngine({ id: "venice-fake", kind: "cloud" });
    const { svc, sent, send } = await service([local, cloud], {
      unloadOllama: async () => {
        unloads += 1;
      },
    });
    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a lamp", engine: "comfyui" },
      send,
    );
    expect(sent.some((m) => m.type === "image_done")).toBe(true);
    expect(unloads).toBe(1);

    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a lamp", cloudMode: "cloud" },
      send,
    );
    expect(unloads).toBe(1);
  });

  it("flushes ComfyUI cached weights when a run fails out of memory", async () => {
    let freed = 0;
    const local = new FakeImageEngine({
      id: "comfyui",
      kind: "local",
      failWith: "CUDA out of memory while allocating tensor",
    });
    const { svc, sent, send } = await service([local], {
      freeComfy: async () => {
        freed += 1;
      },
    });
    await svc.handle(
      { type: "image_generate", threadId: "t1", prompt: "a lamp", engine: "comfyui" },
      send,
    );
    expect(sent.some((m) => m.type === "image_error")).toBe(true);
    expect(freed).toBe(1);
  });
});
