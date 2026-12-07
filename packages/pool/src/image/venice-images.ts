import type { EngineInfo, ImageEngine, ImageJob, ImageProgress, ImageResult } from "@iris/protocol";
import { b64ToBytes, pingHealth, type FetchLike } from "./http.js";

export type VeniceImagesOptions = {
  id: string;
  baseUrl?: string;
  model: string;
  pricePerImageUsd: number | null;
  resolveKey: () => Promise<string | null>;
  unrestricted?: boolean;
  fetch?: FetchLike;
};

/** Native Venice /image/generate endpoint supporting safe_mode: false for unrestricted models. */
export function createVeniceImagesEngine(opts: VeniceImagesOptions): ImageEngine {
  const f = opts.fetch ?? fetch;
  const base = (opts.baseUrl ?? "https://api.venice.ai/api/v1").replace(/\/$/, "");
  return {
    id: opts.id,
    kind: "cloud",
    async describe(): Promise<EngineInfo> {
      return {
        id: opts.id,
        kind: "cloud",
        models: [opts.model],
        ops: ["generate"],
        contentModes: opts.unrestricted ? ["safe", "unrestricted"] : ["safe"],
        dialect: "sentence",
        sizes: [
          { width: 1024, height: 1024 },
          { width: 1280, height: 768 },
          { width: 768, height: 1280 },
        ],
        pricePerImageUsd: opts.pricePerImageUsd,
        userMarkedUnrestricted: opts.unrestricted ?? false,
      };
    },
    async health() {
      const key = await opts.resolveKey();
      if (!key) return "down";
      return pingHealth(f, `${base}/models`, { authorization: `Bearer ${key}` });
    },
    async run(
      job: ImageJob,
      onProgress: (p: ImageProgress) => void,
      signal: AbortSignal,
    ): Promise<ImageResult> {
      const key = await opts.resolveKey();
      if (!key) throw new Error(`${opts.id} has no key set`);
      const started = Date.now();
      onProgress({ step: 0, of: 1 });
      const safeMode = !(opts.unrestricted && job.contentMode === "unrestricted");
      const res = await f(`${base}/image/generate`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        signal,
        body: JSON.stringify({
          model: opts.model,
          prompt: job.prompt,
          width: job.width,
          height: job.height,
          safe_mode: safeMode,
          hide_watermark: true,
          ...(job.steps ? { steps: job.steps } : {}),
          ...(job.seed !== undefined ? { seed: job.seed } : {}),
          ...(job.negativePrompt ? { negative_prompt: job.negativePrompt } : {}),
        }),
      });
      if (!res.ok) {
        const body = (await res.text().catch(() => "")).slice(0, 200);
        throw new Error(`${opts.id} answered ${res.status}${body ? `: ${body}` : ""}`);
      }
      if (
        !safeMode &&
        (res.headers.get("x-venice-is-content-violation") === "true" ||
          res.headers.get("x-venice-is-blurred") === "true")
      ) {
        throw new Error(`${opts.id} censored the image; trying next model`);
      }
      const out = (await res.json()) as { images?: string[] };
      onProgress({ step: 1, of: 1 });
      const images = (out.images ?? []).flatMap((b64, i) =>
        b64 ? [{ id: `${opts.id}-${started}-${i}`, bytes: b64ToBytes(b64) }] : [],
      );
      if (images.length === 0) throw new Error(`${opts.id} returned no image`);
      return {
        engineId: opts.id,
        model: opts.model,
        seed: job.seed ?? null,
        width: job.width,
        height: job.height,
        steps: job.steps ?? null,
        seconds: (Date.now() - started) / 1000,
        costUsd: (opts.pricePerImageUsd ?? 0) * images.length,
        sentPrompt: job.prompt,
        images,
      };
    },
  };
}
