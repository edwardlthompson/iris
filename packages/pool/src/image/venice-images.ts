import type {
  EngineInfo,
  ImageEngine,
  ImageJob,
  ImageProgress,
  ImageQuality,
  ImageResult,
} from "@iris/protocol";
import { b64ToBytes, pingHealth, type FetchLike } from "./http.js";
import { ImageRefusal, refusalFromResponse } from "./refusal.js";

export type VeniceImagesOptions = {
  id: string;
  baseUrl?: string;
  model: string;
  pricePerImageUsd: number | null;
  resolveKey: () => Promise<string | null>;
  unrestricted?: boolean;
  /** Set for a model that takes a quality field (GPT Image 2): its price per image at each quality. Absent means no quality field is sent. */
  qualityPricesUsd?: Record<ImageQuality, number>;
  fetch?: FetchLike;
};

/**
 * Venice's native /image/generate. An Unrestricted picture is sent with safe_mode false, so Venice does not blur it. A Safe
 * picture keeps Venice's own blur on (safe_mode true): the censored model does the censoring, and Iris adds none on top.
 * A refusal or a blur comes back as an ImageRefusal carrying the model's own words.
 */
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
      // Only a model that takes quality is sent the field; the rest keep the endpoint as it was.
      const quality = opts.qualityPricesUsd && job.quality ? job.quality : undefined;
      const unitUsd =
        quality && opts.qualityPricesUsd
          ? opts.qualityPricesUsd[quality]
          : (opts.pricePerImageUsd ?? 0);
      const res = await f(`${base}/image/generate`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        signal,
        body: JSON.stringify({
          model: opts.model,
          prompt: job.prompt,
          width: job.width,
          height: job.height,
          // Unrestricted: never blurred. Safe: the provider's own blur stays on, so the model does the censoring.
          safe_mode: job.contentMode !== "unrestricted",
          hide_watermark: true,
          ...(job.steps ? { steps: job.steps } : {}),
          ...(job.seed !== undefined ? { seed: job.seed } : {}),
          ...(job.negativePrompt ? { negative_prompt: job.negativePrompt } : {}),
          ...(quality ? { quality } : {}),
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw (
          refusalFromResponse(opts.id, res.status, text) ??
          new Error(`${opts.id} answered ${res.status}${text ? `: ${text.slice(0, 200)}` : ""}`)
        );
      }
      // Venice's own flags. A content-violation flag or a blurred picture is the model's answer, not a technical failure.
      if (res.headers.get("x-venice-is-content-violation") === "true") {
        throw new ImageRefusal(
          `${opts.id} refused: Venice flagged its own output as a content violation.`,
        );
      }
      if (res.headers.get("x-venice-is-blurred") === "true") {
        throw new ImageRefusal(`${opts.id} refused: its own filter blurred the picture.`);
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
        costUsd: unitUsd * images.length,
        sentPrompt: job.prompt,
        images,
      };
    },
  };
}
