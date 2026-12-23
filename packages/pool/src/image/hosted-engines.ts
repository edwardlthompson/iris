import type { EngineInfo, ImageEngine, ImageJob, ImageProgress, ImageResult } from "@iris/protocol";
import { b64ToBytes, type FetchLike } from "./http.js";
import { refusalFromResponse } from "./refusal.js";

export interface HostedImageSpec {
  id: string;
  label: string;
  envKey: string;
  endpoint: string;
  model: string;
  pricePerImageUsd: number;
  authHeader?: "bearer" | "x-goog-api-key" | "api-key" | "x-key";
}

/** Hosted image engines with provider-native payloads & async/URL response handling (X-007, E-001, E-002). */
export const HOSTED_IMAGE_SPECS: readonly HostedImageSpec[] = [
  {
    id: "gemini-imagen",
    label: "Gemini Imagen 3",
    envKey: "GEMINI_API_KEY",
    endpoint:
      "https://generativelanguage.googleapis.com/v1beta/models/imagen-3.0-generate-002:predict",
    model: "imagen-3.0-generate-002",
    pricePerImageUsd: 0.03,
    authHeader: "x-goog-api-key",
  },
  {
    id: "grok-imagine",
    label: "Grok Imagine",
    envKey: "XAI_API_KEY",
    endpoint: "https://api.x.ai/v1/images/generations",
    model: "grok-2-image",
    pricePerImageUsd: 0.07,
    authHeader: "bearer",
  },
  {
    id: "ideogram",
    label: "Ideogram",
    envKey: "IDEOGRAM_API_KEY",
    endpoint: "https://api.ideogram.ai/generate",
    model: "V_2",
    pricePerImageUsd: 0.08,
    authHeader: "api-key",
  },
  {
    id: "recraft",
    label: "Recraft v3",
    envKey: "RECRAFT_API_KEY",
    endpoint: "https://external.api.recraft.ai/v1/images/generations",
    model: "recraftv3",
    pricePerImageUsd: 0.04,
    authHeader: "bearer",
  },
  {
    id: "krea",
    label: "Krea AI",
    envKey: "KREA_API_KEY",
    endpoint: "https://api.krea.ai/generate/image/bfl/flux-1-dev",
    model: "flux-1-dev",
    pricePerImageUsd: 0.04,
    authHeader: "bearer",
  },
  {
    id: "leonardo",
    label: "Leonardo AI",
    envKey: "LEONARDO_API_KEY",
    endpoint: "https://cloud.leonardo.ai/api/rest/v1/generations",
    model: "leonardo-phoenix",
    pricePerImageUsd: 0.03,
    authHeader: "bearer",
  },
  {
    id: "firefly",
    label: "Adobe Firefly",
    envKey: "FIREFLY_API_KEY",
    endpoint: "https://firefly-api.adobe.io/v3/images/generate",
    model: "firefly-image-3",
    pricePerImageUsd: 0.05,
    authHeader: "bearer",
  },
  {
    id: "flux-hosted",
    label: "FLUX Pro (BFL)",
    envKey: "BFL_API_KEY",
    endpoint: "https://api.bfl.ml/v1/flux-pro-1.1",
    model: "flux-pro-1.1",
    pricePerImageUsd: 0.04,
    authHeader: "x-key",
  },
];

function aspectRatioLabel(width: number, height: number): string {
  const r = width / Math.max(1, height);
  if (r > 1.9) return "21:9";
  if (r > 1.45) return "16:9";
  if (r > 1.2) return "4:3";
  if (r < 0.65) return "9:16";
  if (r < 0.85) return "3:4";
  return "1:1";
}

/** Build the provider-native JSON request body honoring count, size, seed, steps, cfg, and negativePrompt (E-001, E-002). */
export function buildHostedPayload(spec: HostedImageSpec, job: ImageJob): Record<string, unknown> {
  const count = Math.max(1, Math.min(8, job.count ?? 1));
  const size = `${job.width}x${job.height}`;
  const aspect = aspectRatioLabel(job.width, job.height);
  switch (spec.id) {
    case "gemini-imagen":
      return {
        instances: [{ prompt: job.prompt }],
        parameters: {
          sampleCount: count,
          aspectRatio: aspect,
          ...(job.negativePrompt ? { negativePrompt: job.negativePrompt } : {}),
          ...(job.seed !== undefined ? { seed: job.seed } : {}),
        },
      };
    case "grok-imagine":
      return {
        model: spec.model,
        prompt: job.prompt,
        n: count,
        response_format: "b64_json",
      };
    case "ideogram":
      return {
        image_request: {
          prompt: job.prompt,
          model: spec.model,
          aspect_ratio: `ASPECT_${aspect.replace(":", "_")}`,
          num_images: count,
          ...(job.negativePrompt ? { negative_prompt: job.negativePrompt } : {}),
          ...(job.seed !== undefined ? { seed: job.seed } : {}),
        },
      };
    case "recraft":
      return {
        model: spec.model,
        prompt: job.prompt,
        n: count,
        size,
        response_format: "b64_json",
        ...(job.negativePrompt ? { negative_prompt: job.negativePrompt } : {}),
        ...(job.transparentBg ? { background: "transparent" } : {}),
      };
    case "krea":
      return {
        prompt: job.prompt,
        width: job.width,
        height: job.height,
        batch_size: count,
        ...(job.steps !== undefined ? { steps: job.steps } : {}),
        ...(job.seed !== undefined ? { seed: job.seed } : {}),
        ...(job.negativePrompt ? { negative_prompt: job.negativePrompt } : {}),
      };
    case "leonardo":
      return {
        prompt: job.prompt,
        width: job.width,
        height: job.height,
        num_images: count,
        ...(job.negativePrompt ? { negative_prompt: job.negativePrompt } : {}),
        ...(job.seed !== undefined ? { seed: job.seed } : {}),
        ...(job.steps !== undefined ? { num_inference_steps: job.steps } : {}),
        ...(job.cfg !== undefined ? { guidance_scale: job.cfg } : {}),
      };
    case "firefly":
      return {
        prompt: job.prompt,
        numVariations: count,
        size: { width: job.width, height: job.height },
        ...(job.negativePrompt ? { negativePrompt: job.negativePrompt } : {}),
        ...(job.seed !== undefined ? { seeds: [job.seed] } : {}),
      };
    case "flux-hosted":
      return {
        prompt: job.prompt,
        width: job.width,
        height: job.height,
        ...(job.steps !== undefined ? { steps: job.steps } : {}),
        ...(job.seed !== undefined ? { seed: job.seed } : {}),
        ...(job.cfg !== undefined ? { guidance: job.cfg } : {}),
        output_format: "png",
      };
    default:
      return { model: spec.model, prompt: job.prompt, n: count, size, response_format: "b64_json" };
  }
}

async function fetchUrlBytes(url: string, f: FetchLike, signal: AbortSignal): Promise<Uint8Array> {
  const res = await f(url, { signal });
  if (!res.ok) throw new Error(`image download HTTP ${res.status}`);
  return new Uint8Array(await res.arrayBuffer());
}

/** Extract bytes from b64 arrays, URL arrays, or async polling responses across all 8 hosted engines. */
async function extractHostedImages(
  spec: HostedImageSpec,
  json: Record<string, unknown>,
  headers: Record<string, string>,
  f: FetchLike,
  signal: AbortSignal,
): Promise<Uint8Array[]> {
  const out: Uint8Array[] = [];
  // 1) OpenAI / Grok / Recraft / Ideogram data[]
  if (Array.isArray(json.data)) {
    for (const item of json.data as Array<{ b64_json?: string; url?: string }>) {
      if (item?.b64_json) out.push(b64ToBytes(item.b64_json));
      else if (item?.url) out.push(await fetchUrlBytes(item.url, f, signal));
    }
    if (out.length) return out;
  }
  // 2) Gemini Imagen predictions[]
  if (Array.isArray(json.predictions)) {
    for (const item of json.predictions as Array<{ bytesBase64Encoded?: string }>) {
      if (item?.bytesBase64Encoded) out.push(b64ToBytes(item.bytesBase64Encoded));
    }
    if (out.length) return out;
  }
  // 3) Adobe Firefly outputs[]
  if (Array.isArray(json.outputs)) {
    for (const item of json.outputs as Array<{ image?: { url?: string } }>) {
      if (item?.image?.url) out.push(await fetchUrlBytes(item.image.url, f, signal));
    }
    if (out.length) return out;
  }
  // 4) Krea direct image_urls[] / urls[]
  const directUrls = (json.image_urls ?? json.urls) as unknown;
  if (Array.isArray(directUrls)) {
    for (const u of directUrls) {
      if (typeof u === "string") out.push(await fetchUrlBytes(u, f, signal));
    }
    if (out.length) return out;
  }
  // 5) Leonardo async polling (sdGenerationJob.generationId)
  const leoJobId = (json.sdGenerationJob as { generationId?: string } | undefined)?.generationId;
  if (spec.id === "leonardo" && leoJobId) {
    const pollUrl = `${spec.endpoint}/${encodeURIComponent(leoJobId)}`;
    for (let i = 0; i < 30; i += 1) {
      const r = await f(pollUrl, { headers, signal });
      if (r.ok) {
        const d = (await r.json()) as {
          generations_by_pk?: { status?: string; generated_images?: Array<{ url?: string }> };
        };
        const imgs = d.generations_by_pk?.generated_images ?? [];
        if (imgs.length) {
          for (const img of imgs) if (img.url) out.push(await fetchUrlBytes(img.url, f, signal));
          return out;
        }
        if (d.generations_by_pk?.status === "FAILED") throw new Error("leonardo generation failed");
      }
      await new Promise((res) => setTimeout(res, 1500));
    }
  }
  // 6) BFL FLUX async polling (polling_url or id)
  const pollUrl =
    typeof json.polling_url === "string"
      ? json.polling_url
      : spec.id === "flux-hosted" && typeof json.id === "string"
        ? `https://api.bfl.ml/v1/get_result?id=${encodeURIComponent(json.id)}`
        : null;
  if (pollUrl) {
    for (let i = 0; i < 30; i += 1) {
      const r = await f(pollUrl, { headers, signal });
      if (r.ok) {
        const d = (await r.json()) as { status?: string; result?: { sample?: string } };
        if (d.status === "Ready" && d.result?.sample) {
          out.push(await fetchUrlBytes(d.result.sample, f, signal));
          return out;
        }
        if (d.status === "Error" || d.status === "Failed") {
          throw new Error(`${spec.id} generation failed`);
        }
      }
      await new Promise((res) => setTimeout(res, 1500));
    }
  }
  return out;
}

export function createHostedImageEngine(
  spec: HostedImageSpec,
  opts?: { resolveKey?: () => Promise<string | null>; fetch?: FetchLike },
): ImageEngine {
  const f = opts?.fetch ?? fetch;
  const resolveKey = opts?.resolveKey ?? (async () => process.env[spec.envKey] || null);
  return {
    id: spec.id,
    kind: "cloud",
    async describe(): Promise<EngineInfo> {
      return {
        id: spec.id,
        kind: "cloud",
        models: [spec.model],
        ops:
          spec.id === "firefly" || spec.id === "flux-hosted"
            ? ["generate", "inpaint"]
            : ["generate"],
        contentModes: ["safe"],
        dialect: "sentence",
        sizes: [
          { width: 1024, height: 1024 },
          { width: 1344, height: 768 },
          { width: 768, height: 1344 },
          { width: 1536, height: 640 },
        ],
        pricePerImageUsd: spec.pricePerImageUsd,
        userMarkedUnrestricted: false,
      };
    },
    async health() {
      const k = await resolveKey();
      return k ? "healthy" : "down";
    },
    async run(
      job: ImageJob,
      onProgress: (p: ImageProgress) => void,
      signal: AbortSignal,
    ): Promise<ImageResult> {
      const key = await resolveKey();
      if (!key) throw new Error(`${spec.id} requires ${spec.envKey}`);
      onProgress({ step: 0, of: 1 });

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (spec.authHeader === "x-goog-api-key") headers["x-goog-api-key"] = key;
      else if (spec.authHeader === "api-key") headers["Api-Key"] = key;
      else if (spec.authHeader === "x-key") headers["x-key"] = key;
      else headers.Authorization = `Bearer ${key}`;

      const body = buildHostedPayload(spec, job);
      const started = Date.now();
      const res = await f(spec.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw (
          refusalFromResponse(spec.id, res.status, text) ??
          new Error(`${spec.id} HTTP ${res.status}`)
        );
      }
      const json = (await res.json()) as Record<string, unknown>;
      const rawImgs = await extractHostedImages(spec, json, headers, f, signal);
      onProgress({ step: 1, of: 1 });
      return {
        engineId: spec.id,
        model: spec.model,
        seed: job.seed ?? null,
        width: job.width,
        height: job.height,
        steps: job.steps ?? null,
        seconds: (Date.now() - started) / 1000,
        sentPrompt: job.prompt,
        images: rawImgs.map((bytes, i) => ({ id: `${spec.id}-${started}-${i}`, bytes })),
        costUsd: spec.pricePerImageUsd * Math.max(1, rawImgs.length),
      };
    },
  };
}

export function createAllHostedImageEngines(fetchFn?: FetchLike): ImageEngine[] {
  return HOSTED_IMAGE_SPECS.map((spec) =>
    createHostedImageEngine(spec, fetchFn ? { fetch: fetchFn } : undefined),
  );
}
