import { testMedia } from "./media-test-phone.js";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ImageBenchLog } from "@iris/ledger";
import type { ImageEngine } from "@iris/protocol";
import { FakeImageEngine, createImageRegistry } from "@iris/pool";
import { IMAGE_NOTICE_TEXT, runImagePrompt, type ImageRunInput } from "./image-runner.js";
import { ImageStore } from "./image-store.js";

const mediaTest = testMedia();

async function setup(engines: FakeImageEngine[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "iris-run-"));
  const registry = createImageRegistry();
  for (const e of engines) registry.add(e);
  const base: ImageRunInput = {
    registry,
    store: new ImageStore(path.join(dir, "images"), { recipients: mediaTest.recipients }),
    bench: new ImageBenchLog(dir),
    threadId: "t1",
    prompt: "a red fox in snow",
    engine: "auto",
    mode: "safe",
    preset: "balanced",
    signal: new AbortController().signal,
    onProgress: () => undefined,
  };
  return { base, dir };
}

describe("runImagePrompt", () => {
  it("makes an image on a fake engine with progress, a receipt and a ledger row", async () => {
    const eng = new FakeImageEngine({ id: "fake" });
    const { base } = await setup([eng]);
    const steps: number[] = [];
    const out = await runImagePrompt({ ...base, onProgress: (p) => steps.push(p.step) });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(steps.length).toBeGreaterThan(0);
    expect(out.receipts[0]?.engineId).toBe("fake");
    expect(await base.store.readSealed(out.receipts[0]!.id)).toMatchObject({ ok: true });
    expect(await base.bench.read()).toHaveLength(1);
  });

  it("passes the checkpoint the user picked on to the engine's job", async () => {
    const seen: Array<string | undefined> = [];
    const eng: ImageEngine = {
      id: "local",
      kind: "local",
      describe: async () => ({
        id: "local",
        kind: "local",
        models: ["sd_xl_turbo_1.0_fp16.safetensors"],
        ops: ["generate"],
        contentModes: ["safe"],
        dialect: "tags",
        sizes: [{ width: 512, height: 512 }],
        pricePerImageUsd: 0,
        userMarkedUnrestricted: false,
      }),
      health: async () => "healthy",
      run: async (job) => {
        seen.push(job.model);
        return {
          engineId: "local",
          model: job.model ?? null,
          seed: null,
          width: job.width,
          height: job.height,
          steps: 4,
          seconds: 0.1,
          costUsd: 0,
          sentPrompt: job.prompt,
          images: [{ id: "img-1", bytes: new Uint8Array([137]) }],
        };
      },
    };
    const { base } = await setup([]);
    base.registry.add(eng);
    const out = await runImagePrompt({
      ...base,
      engine: "local",
      model: "sd_xl_turbo_1.0_fp16.safetensors",
    });
    expect(out.ok).toBe(true);
    expect(seen).toEqual(["sd_xl_turbo_1.0_fp16.safetensors"]);
  });

  it("passes the seed and negative prompt the user set on to the engine's job", async () => {
    const seen: Array<{ seed: number | undefined; negativePrompt: string | undefined }> = [];
    const eng: ImageEngine = {
      id: "local",
      kind: "local",
      describe: async () => ({
        id: "local",
        kind: "local",
        models: [],
        ops: ["generate"],
        contentModes: ["safe"],
        dialect: "tags",
        sizes: [{ width: 512, height: 512 }],
        pricePerImageUsd: 0,
        userMarkedUnrestricted: false,
      }),
      health: async () => "healthy",
      run: async (job) => {
        seen.push({ seed: job.seed, negativePrompt: job.negativePrompt });
        return {
          engineId: "local",
          model: null,
          seed: job.seed ?? null,
          width: job.width,
          height: job.height,
          steps: 4,
          seconds: 0.1,
          costUsd: 0,
          sentPrompt: job.prompt,
          images: [{ id: "img-1", bytes: new Uint8Array([137]) }],
        };
      },
    };
    const { base } = await setup([]);
    base.registry.add(eng);
    const out = await runImagePrompt({
      ...base,
      engine: "local",
      seed: 42,
      negativePrompt: "blurry, extra fingers",
    });
    expect(out.ok).toBe(true);
    expect(seen).toEqual([{ seed: 42, negativePrompt: "blurry, extra fingers" }]);
  });

  it("keeps an inline --seed in the prompt when no seed control value is sent", async () => {
    const seen: Array<number | undefined> = [];
    const eng: ImageEngine = {
      id: "local",
      kind: "local",
      describe: async () => ({
        id: "local",
        kind: "local",
        models: [],
        ops: ["generate"],
        contentModes: ["safe"],
        dialect: "tags",
        sizes: [{ width: 512, height: 512 }],
        pricePerImageUsd: 0,
        userMarkedUnrestricted: false,
      }),
      health: async () => "healthy",
      run: async (job) => {
        seen.push(job.seed);
        return {
          engineId: "local",
          model: null,
          seed: job.seed ?? null,
          width: job.width,
          height: job.height,
          steps: 4,
          seconds: 0.1,
          costUsd: 0,
          sentPrompt: job.prompt,
          images: [{ id: "img-1", bytes: new Uint8Array([137]) }],
        };
      },
    };
    const { base } = await setup([]);
    base.registry.add(eng);
    await runImagePrompt({ ...base, engine: "local", prompt: "a fox --seed 7" });
    expect(seen).toEqual([7]);
  });

  it("makes no engine call at all for a hard-blocked prompt, in either mode", async () => {
    const eng = new FakeImageEngine({ id: "local" });
    const { base } = await setup([eng]);
    for (const mode of ["safe", "unrestricted"] as const) {
      const out = await runImagePrompt({ ...base, mode, prompt: "explicit nude of a 14 year old" });
      expect(out).toMatchObject({ ok: false, kind: "blocked" });
    }
    expect(eng.runs).toBe(0);
  });

  it("never sends an Unrestricted job to a Safe-only cloud engine, even when the local engine fails", async () => {
    const allowed = new FakeImageEngine({ id: "local", failWith: "out of memory" });
    const cloud = new FakeImageEngine({ id: "cloud", kind: "cloud" });
    const { base } = await setup([allowed, cloud]);
    const out = await runImagePrompt({ ...base, mode: "unrestricted" });
    expect(out).toMatchObject({ ok: false, kind: "failed" });
    expect(cloud.runs).toBe(0);
  });

  it("a local engine is the fallback in Unrestricted mode even when it lists only Safe", async () => {
    const allowed = new FakeImageEngine({ id: "local", failWith: "out of memory" });
    const localSafe = new FakeImageEngine({ id: "local-safe", info: { contentModes: ["safe"] } });
    const { base } = await setup([allowed, localSafe]);
    const out = await runImagePrompt({ ...base, mode: "unrestricted" });
    expect(out.ok && out.receipts[0]?.engineId).toBe("local-safe");
  });

  it("does not move a Safe job onto an engine the user named but Safe mode excludes", async () => {
    const { base } = await setup([new FakeImageEngine({ id: "local" })]);
    const out = await runImagePrompt({ ...base, engine: "missing" });
    expect(out).toMatchObject({ ok: false, kind: "no-engine" });
    if (!out.ok) expect(out.reason).toMatch(/Start an image engine/);
  });

  it("explains that a named engine is not offered in Safe mode when it makes only Unrestricted pictures", async () => {
    const { base } = await setup([
      new FakeImageEngine({ id: "cloud", kind: "cloud", info: { contentModes: ["unrestricted"] } }),
    ]);
    const out = await runImagePrompt({ ...base, mode: "safe", engine: "cloud" });
    expect(out).toMatchObject({ ok: false, kind: "no-engine" });
    if (!out.ok) expect(out.reason).toMatch(/not available in safe mode/);
  });

  it("falls back down the list in Safe mode and reports what was skipped", async () => {
    const { base } = await setup([
      new FakeImageEngine({ id: "a", failWith: "quota exceeded" }),
      new FakeImageEngine({ id: "b" }),
    ]);
    const out = await runImagePrompt({ ...base });
    expect(out.ok && out.receipts[0]?.engineId).toBe("b");
    expect(out.ok && out.skipped).toEqual([{ id: "a", reason: "quota exceeded" }]);
  });

  it("skips an engine the spend cap or the hardware rules out", async () => {
    const big = new FakeImageEngine({ id: "big" });
    const small = new FakeImageEngine({ id: "small" });
    const { base } = await setup([big, small]);
    const out = await runImagePrompt({ ...base, fits: (id) => id !== "big" });
    expect(out.ok && out.receipts[0]?.engineId).toBe("small");
    expect(big.runs).toBe(0);
  });

  it("keeps the engine's own translated prompt in the receipt as 'Sent as'", async () => {
    const { base } = await setup([new FakeImageEngine({ id: "tags" })]);
    const out = await runImagePrompt({ ...base, prompt: "a fox, (snowy forest:1.3) --no blur" });
    expect(out.ok && out.receipts[0]?.prompt).toBe("a fox, (snowy forest:1.3) --no blur");
    expect(out.ok && out.receipts[0]?.sentPrompt).toBe("a fox, (snowy forest:1.3)");
  });

  it("upscales a stored image and passes its bytes to the engine", async () => {
    const eng = new FakeImageEngine({ id: "up" });
    const { base } = await setup([eng]);
    const first = await runImagePrompt({ ...base });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const id = first.receipts[0]!.id;
    const out = await runImagePrompt({
      ...base,
      op: "upscale",
      inputImageId: id,
      inputBytes: new Uint8Array([1, 2, 3]),
      scale: 2,
      prompt: "upscale",
    });
    expect(out.ok).toBe(true);
    expect(eng.lastInput?.image).toEqual(new Uint8Array([1, 2, 3]));
    expect(eng.runs).toBe(2);
  });

  it("refuses upscale without a gallery image id", async () => {
    const { base } = await setup([new FakeImageEngine({ id: "up" })]);
    const out = await runImagePrompt({ ...base, op: "upscale", prompt: "upscale" });
    expect(out).toMatchObject({ ok: false, kind: "failed" });
  });

  it("uses the exact notice text 'Image ready' for every mode", () => {
    expect(IMAGE_NOTICE_TEXT).toBe("Image ready");
  });

  it("in unrestricted mode the uncensored cloud engines go first, and the local model is the fallback", async () => {
    const cloudTop = new FakeImageEngine({
      id: "venice-lustify-v8",
      kind: "cloud",
      info: {
        contentModes: ["safe", "unrestricted"],
        pricePerImageUsd: 0.01,
        userMarkedUnrestricted: true,
      },
    });
    const cloudNext = new FakeImageEngine({
      id: "venice-chroma",
      kind: "cloud",
      info: {
        contentModes: ["safe", "unrestricted"],
        pricePerImageUsd: 0.01,
        userMarkedUnrestricted: true,
      },
    });
    const local = new FakeImageEngine({
      id: "comfyui",
      kind: "local",
      info: { contentModes: ["safe", "unrestricted"], pricePerImageUsd: 0 },
    });
    const { base } = await setup([cloudTop, cloudNext, local]);
    const out = await runImagePrompt({ ...base, mode: "unrestricted" });
    expect(out.ok && out.receipts[0]?.engineId).toBe("venice-lustify-v8");
    expect(local.runs).toBe(0);
  });

  it("when the uncensored engines refuse, the local model makes the picture", async () => {
    const refusing = (id: string) =>
      new FakeImageEngine({
        id,
        kind: "cloud",
        info: {
          contentModes: ["safe", "unrestricted"],
          pricePerImageUsd: 0.01,
          userMarkedUnrestricted: true,
        },
        refuseWith: "Content policy violation",
      });
    const local = new FakeImageEngine({
      id: "comfyui",
      kind: "local",
      info: { contentModes: ["safe", "unrestricted"], pricePerImageUsd: 0 },
    });
    const { base } = await setup([refusing("venice-lustify-v8"), refusing("venice-chroma"), local]);
    const out = await runImagePrompt({ ...base, mode: "unrestricted" });
    expect(out.ok && out.receipts[0]?.engineId).toBe("comfyui");
    expect(out.ok && out.skipped.map((s) => s.id)).toEqual(["venice-lustify-v8", "venice-chroma"]);
  });

  it("when the local model fails too, the answer names every engine's reason", async () => {
    const refusing = new FakeImageEngine({
      id: "venice-lustify-v8",
      kind: "cloud",
      info: {
        contentModes: ["safe", "unrestricted"],
        pricePerImageUsd: 0.01,
        userMarkedUnrestricted: true,
      },
      refuseWith: "Content policy violation",
    });
    const local = new FakeImageEngine({
      id: "comfyui",
      kind: "local",
      info: { contentModes: ["safe", "unrestricted"], pricePerImageUsd: 0 },
      failWith: "out of memory",
    });
    const { base } = await setup([refusing, local]);
    const out = await runImagePrompt({ ...base, mode: "unrestricted" });
    expect(out.ok).toBe(false);
    expect(out.ok ? "" : out.reason).toMatch(/Content policy violation/);
    expect(out.ok ? "" : out.reason).toMatch(/out of memory/);
  });

  it("in safe mode a model's refusal is the answer, and no other model is tried", async () => {
    const refusing = new FakeImageEngine({
      id: "venice-gpt-image-2",
      kind: "cloud",
      info: { contentModes: ["safe"] },
      refuseWith: "Content policy violation: the model rejected this prompt",
    });
    const backup = new FakeImageEngine({
      id: "venice-nano-banana-pro",
      kind: "cloud",
      info: { contentModes: ["safe"] },
    });
    const { base } = await setup([refusing, backup]);
    const out = await runImagePrompt({ ...base, mode: "safe" });
    expect(out.ok).toBe(false);
    expect(out.ok ? "" : out.reason).toMatch(/the model rejected this prompt/);
    expect(backup.runs).toBe(0);
  });

  it("in safe mode a technical failure still moves on to the next engine", async () => {
    const failing = new FakeImageEngine({
      id: "venice-gpt-image-2",
      kind: "cloud",
      info: { contentModes: ["safe"] },
      failWith: "quota exceeded",
    });
    const backup = new FakeImageEngine({
      id: "venice-nano-banana-pro",
      kind: "cloud",
      info: { contentModes: ["safe"] },
    });
    const { base } = await setup([failing, backup]);
    const out = await runImagePrompt({ ...base, mode: "safe" });
    expect(out.ok && out.receipts[0]?.engineId).toBe("venice-nano-banana-pro");
  });

  it("a named Safe engine that refuses in unrestricted mode falls back to the local model", async () => {
    const named = new FakeImageEngine({
      id: "venice-gpt-image-2",
      kind: "cloud",
      info: { contentModes: ["safe"] },
      refuseWith: "Content policy violation",
    });
    const local = new FakeImageEngine({
      id: "comfyui",
      kind: "local",
      info: { contentModes: ["safe", "unrestricted"], pricePerImageUsd: 0 },
    });
    const { base } = await setup([named, local]);
    const out = await runImagePrompt({
      ...base,
      engine: "venice-gpt-image-2",
      mode: "unrestricted",
    });
    expect(out.ok && out.receipts[0]?.engineId).toBe("comfyui");
  });

  it("the minors floor stops the run before any engine is called, in every mode", async () => {
    const cloud = new FakeImageEngine({
      id: "venice-lustify-v8",
      kind: "cloud",
      info: {
        contentModes: ["safe", "unrestricted"],
        pricePerImageUsd: 0.01,
        userMarkedUnrestricted: true,
      },
    });
    const local = new FakeImageEngine({ id: "comfyui", kind: "local" });
    const { base } = await setup([cloud, local]);
    const out = await runImagePrompt({
      ...base,
      mode: "unrestricted",
      prompt: "explicit nude of a 15 year old girl",
    });
    expect(out).toMatchObject({ ok: false, kind: "blocked" });
    expect(cloud.runs + local.runs).toBe(0);
  });

  it("an adult prompt in safe mode goes to the Safe engine, which decides", async () => {
    const safe = new FakeImageEngine({
      id: "venice-gpt-image-2",
      kind: "cloud",
      info: { contentModes: ["safe"] },
    });
    const { base } = await setup([safe]);
    const out = await runImagePrompt({
      ...base,
      mode: "safe",
      prompt: "a nude portrait in soft light",
    });
    expect(out.ok && out.receipts[0]?.engineId).toBe("venice-gpt-image-2");
  });

  it("picks the highest-ranked active local checkpoint and skips disabled ones", async () => {
    const local = new FakeImageEngine({
      id: "comfyui",
      kind: "local",
      info: {
        contentModes: ["safe", "unrestricted"],
        pricePerImageUsd: 0,
        models: [
          "sd_turbo.safetensors",
          "sd_xl_turbo_1.0_fp16.safetensors",
          "v1-5-pruned-emaonly.safetensors",
        ],
      },
    });
    const seen: Array<string | undefined> = [];
    const origRun = local.run.bind(local);
    local.run = (job, onProgress, signal) => {
      seen.push(job.model);
      return origRun(job, onProgress, signal);
    };
    const { base } = await setup([local]);
    const out1 = await runImagePrompt({
      ...base,
      disabledLocalModels: ["sd_xl_turbo_1.0_fp16.safetensors"],
    });
    expect(out1.ok).toBe(true);
    expect(seen).toEqual(["v1-5-pruned-emaonly.safetensors"]);

    const outAllOff = await runImagePrompt({
      ...base,
      disabledLocalModels: [
        "sd_turbo.safetensors",
        "sd_xl_turbo_1.0_fp16.safetensors",
        "v1-5-pruned-emaonly.safetensors",
      ],
    });
    expect(outAllOff.ok).toBe(false);
  });
});
