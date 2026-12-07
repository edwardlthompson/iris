import type { EngineInfo, ImageEngine, ImageJob, ImageProgress, ImageResult } from "@iris/protocol";
import { b64ToBytes, getJson, pingHealth, type FetchLike } from "./http.js";

export type OpenAiImagesOptions = {
  id: string;
  baseUrl: string;
  model: string;
  pricePerImageUsd: number | null;
  /** Looks the key up by its reference at call time. The key is never stored on the engine or sent to the phone. */
  resolveKey: () => Promise<string | null>;
  userMarkedUnrestricted?: boolean;
  fetch?: FetchLike;
};

/** An OpenAI-style /images/generations endpoint reached through the pool. */
export function createOpenAiImagesEngine(opts: OpenAiImagesOptions): ImageEngine {
  const f = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, "");
  return {
    id: opts.id,
    kind: "cloud",
    async describe(): Promise<EngineInfo> {
      return {
        id: opts.id,
        kind: "cloud",
        models: [opts.model],
        ops: ["generate"],
        contentModes: opts.userMarkedUnrestricted ? ["safe", "unrestricted"] : ["safe"],
        dialect: "sentence",
        sizes: [
          { width: 1024, height: 1024 },
          { width: 1536, height: 1024 },
          { width: 1024, height: 1536 },
        ],
        pricePerImageUsd: opts.pricePerImageUsd,
        userMarkedUnrestricted: opts.userMarkedUnrestricted ?? false,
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
      const out = await getJson<{ data: Array<{ b64_json?: string }> }>(
        f,
        opts.id,
        `${base}/images/generations`,
        {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
          signal,
          body: JSON.stringify({
            model: opts.model,
            prompt: job.prompt,
            n: job.count,
            size: `${job.width}x${job.height}`,
            response_format: "b64_json",
          }),
        },
      );
      onProgress({ step: 1, of: 1 });
      const images = out.data.flatMap((d, i) =>
        d.b64_json ? [{ id: `${opts.id}-${started}-${i}`, bytes: b64ToBytes(d.b64_json) }] : [],
      );
      if (images.length === 0) throw new Error(`${opts.id} returned no image`);
      return {
        engineId: opts.id,
        model: opts.model,
        seed: null,
        width: job.width,
        height: job.height,
        steps: null,
        seconds: (Date.now() - started) / 1000,
        costUsd: (opts.pricePerImageUsd ?? 0) * images.length,
        sentPrompt: job.prompt,
        images,
      };
    },
  };
}
