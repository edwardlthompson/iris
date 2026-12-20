import type { EngineInfo, ImageEngine, ImageJob, ImageProgress, ImageResult } from "@iris/protocol";
import { b64ToBytes, type FetchLike } from "./http.js";

export interface HostedImageSpec {
  id: string;
  label: string;
  envKey: string;
  endpoint: string;
  model: string;
  pricePerImageUsd: number;
  authHeader?: "bearer" | "x-goog-api-key" | "api-key" | "x-key";
}

/** Hosted image engines for Gemini Imagen, Grok Imagine, Ideogram, Recraft, Krea, Leonardo, Adobe Firefly, and BFL FLUX. */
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
        ops: ["generate"],
        contentModes: ["safe"],
        dialect: "sentence",
        sizes: [
          { width: 1024, height: 1024 },
          { width: 1280, height: 768 },
          { width: 768, height: 1280 },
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

      const body =
        spec.id === "gemini-imagen"
          ? { instances: [{ prompt: job.prompt }], parameters: { sampleCount: 1 } }
          : spec.id === "ideogram"
            ? { image_request: { prompt: job.prompt, model: spec.model } }
            : { model: spec.model, prompt: job.prompt, n: 1, response_format: "b64_json" };

      const started = Date.now();
      const res = await f(spec.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal,
      });
      if (!res.ok) throw new Error(`${spec.id} HTTP ${res.status}`);
      const json = (await res.json()) as Record<string, unknown>;
      const b64 =
        (json.data as Array<{ b64_json?: string }> | undefined)?.[0]?.b64_json ??
        (json.predictions as Array<{ bytesBase64Encoded?: string }> | undefined)?.[0]
          ?.bytesBase64Encoded ??
        "";
      const bytes = b64 ? b64ToBytes(b64) : new Uint8Array();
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
        images: bytes.length ? [{ id: `${spec.id}-${started}-0`, bytes }] : [],
        costUsd: spec.pricePerImageUsd,
      };
    },
  };
}

export function createAllHostedImageEngines(fetchFn?: FetchLike): ImageEngine[] {
  return HOSTED_IMAGE_SPECS.map((spec) =>
    createHostedImageEngine(spec, fetchFn ? { fetch: fetchFn } : undefined),
  );
}
