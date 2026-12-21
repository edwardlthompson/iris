import type {
  EngineInfo,
  ImageEngine,
  ImageJob,
  ImageProgress,
  ImageResult,
  ImageRunInput,
} from "@iris/protocol";
import { b64ToBytes, getJson, pingHealth, pngSize, type FetchLike } from "./http.js";

export type A1111Options = { id: string; baseUrl: string; fetch?: FetchLike };

/** img2img's default: how far the picture may change. Low keeps the input, high replaces it. */
const DEFAULT_STRENGTH = 0.6;
/** The upscaler for the upscale op. "Lanczos" is built into A1111 and Forge, so it needs no model download. */
const UPSCALER = "Lanczos";

const toB64 = (bytes: Uint8Array): string => Buffer.from(bytes).toString("base64");

/** Automatic1111 / Forge web API (/sdapi/v1). Routes follow the public API; check them against the installed version. */
export function createA1111Engine(opts: A1111Options): ImageEngine {
  const f = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, "");
  const post = (body: unknown, signal: AbortSignal): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify(body),
  });

  /** One route per op. Every route returns base64 pictures, so the caller handles them the same way. */
  const produce = async (
    job: ImageJob,
    signal: AbortSignal,
    input?: ImageRunInput,
  ): Promise<string[]> => {
    if (job.op === "upscale") {
      const picture = needPicture(job, input);
      const out = await getJson<{ image?: string }>(
        f,
        opts.id,
        `${base}/sdapi/v1/extra-single-image`,
        post(
          {
            image: toB64(picture),
            resize_mode: 0,
            upscaling_resize: job.scale ?? 2,
            upscaler_1: UPSCALER,
          },
          signal,
        ),
      );
      return out.image ? [out.image] : [];
    }
    if (job.op === "img2img" || job.op === "inpaint") {
      const picture = needPicture(job, input);
      const body: Record<string, unknown> = {
        init_images: [toB64(picture)],
        denoising_strength: job.strength ?? DEFAULT_STRENGTH,
        prompt: job.prompt,
        negative_prompt: job.negativePrompt ?? "",
        width: job.width,
        height: job.height,
        steps: job.steps ?? 20,
        seed: job.seed ?? -1,
        cfg_scale: job.cfg ?? 7,
        ...(job.sampler ? { sampler_name: job.sampler } : {}),
        ...(job.scheduler ? { scheduler: job.scheduler } : {}),
        ...(job.model ? { override_settings: { sd_model_checkpoint: job.model } } : {}),
        batch_size: job.count,
      };
      if (job.op === "inpaint") {
        if (!input?.mask) throw new Error("inpaint needs a mask image.");
        // White marks the part to repaint, the usual convention for a mask.
        Object.assign(body, {
          mask: toB64(input.mask),
          inpainting_mask_invert: 0,
          inpainting_fill: 1,
          inpaint_full_res: false,
          mask_blur: 4,
        });
      }
      const out = await getJson<{ images?: string[] }>(
        f,
        opts.id,
        `${base}/sdapi/v1/img2img`,
        post(body, signal),
      );
      return out.images ?? [];
    }
    const out = await getJson<{ images: string[] }>(
      f,
      opts.id,
      `${base}/sdapi/v1/txt2img`,
      post(
        {
          prompt: job.prompt,
          negative_prompt: job.negativePrompt ?? "",
          width: job.width,
          height: job.height,
          steps: job.steps ?? 20,
          seed: job.seed ?? -1,
          cfg_scale: job.cfg ?? 7,
          ...(job.sampler ? { sampler_name: job.sampler } : {}),
          ...(job.scheduler ? { scheduler: job.scheduler } : {}),
          ...(job.model ? { override_settings: { sd_model_checkpoint: job.model } } : {}),
          batch_size: job.count,
        },
        signal,
      ),
    );
    return out.images;
  };

  return {
    id: opts.id,
    kind: "local",
    async describe(): Promise<EngineInfo> {
      const models = await getJson<Array<{ title: string }>>(
        f,
        opts.id,
        `${base}/sdapi/v1/sd-models`,
      ).catch(() => []);
      return {
        id: opts.id,
        kind: "local",
        models: models.map((m) => m.title),
        ops: ["generate", "img2img", "inpaint", "upscale"],
        contentModes: ["safe", "unrestricted"],
        dialect: "tags",
        sizes: [
          { width: 512, height: 512 },
          { width: 768, height: 768 },
          { width: 1024, height: 1024 },
        ],
        pricePerImageUsd: 0,
        userMarkedUnrestricted: false,
      };
    },
    health: () => pingHealth(f, `${base}/internal/ping`),
    async run(
      job: ImageJob,
      onProgress: (p: ImageProgress) => void,
      signal: AbortSignal,
      input?: ImageRunInput,
    ): Promise<ImageResult> {
      const started = Date.now();
      const steps = job.steps ?? 20;
      // Upscale is one pass with no steps, so its progress runs from 0 to 1.
      const upscaling = job.op === "upscale";
      const of = upscaling ? 1 : steps;
      onProgress({ step: 0, of });
      const bytes = (await produce(job, signal, input)).map(b64ToBytes);
      onProgress({ step: of, of });
      const size = bytes[0] ? pngSize(bytes[0]) : null;
      return {
        engineId: opts.id,
        model: null,
        seed: job.seed ?? null,
        // The picture's own header gives the real size; a non-PNG reply falls back to the job's size.
        width: size?.width ?? job.width,
        height: size?.height ?? job.height,
        steps: upscaling ? null : steps,
        seconds: (Date.now() - started) / 1000,
        costUsd: 0,
        sentPrompt: job.prompt,
        images: bytes.map((b, i) => ({ id: `${opts.id}-${started}-${i}`, bytes: b })),
      };
    },
  };
}

function needPicture(job: ImageJob, input: ImageRunInput | undefined): Uint8Array {
  if (!input?.image) throw new Error(`${job.op} needs an input image.`);
  return input.image;
}
