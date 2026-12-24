import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";
import { irisHome } from "./iris-home.js";

export const STYLE_PRESETS: Record<string, string> = {
  photorealistic: "ultra-detailed 8k photograph, natural lighting, 50mm lens, sharp focus",
  cinematic:
    "cinematic film still, anamorphic lens flare, dramatic volumetric lighting, color graded",
  anime: "high-detail anime illustration, crisp cel shading, expressive lighting, studio quality",
  "ui-mockup": "clean modern SaaS UI mockup, Dribbble shot, crisp typography, balanced whitespace",
  "3d-render":
    "octane 3D render, subsurface scattering, physically based materials, studio softbox",
  "line-art": "clean black ink line art on white paper, crisp technical vector strokes",
  "logo-vector":
    "minimalist flat vector logo mark, centered on solid background, scalable SVG aesthetic",
};

/** Expand a short prompt with curated style preset tokens. */
export function enhanceImagePrompt(prompt: string, styleId?: string): string {
  const clean = String(prompt || "").trim();
  if (!clean) return "";
  const suffix = styleId ? STYLE_PRESETS[styleId] : undefined;
  return suffix
    ? `${clean}, ${suffix}`
    : `${clean}, highly detailed, balanced composition, crisp lighting`;
}

/**
 * The engine that makes typography pictures: GPT Image 2 on Venice. The image ladder registers it whenever a Venice key
 * is set, and it renders text well. Ideogram needs its own key, which this computer does not have, and its adapter calls
 * the legacy /generate route, so it is no longer the default.
 */
export const TYPOGRAPHY_ENGINE = "venice-gpt-image-2";

/** Auto-detect quoted typography in a prompt and recommend the engine that renders it (`recommendedModel` is an engine id). */
export function detectTypographyRoute(prompt: string): {
  hasText: boolean;
  recommendedModel: string | null;
} {
  const hasText =
    /"[^"]{2,60}"/.test(prompt) || /\b(?:logo|poster|sign|banner|typography|title)\b/i.test(prompt);
  return { hasText, recommendedModel: hasText ? TYPOGRAPHY_ENGINE : null };
}

/** Build parameters for Creative Detail-Injection Upscaler (`Creativity`, `HDR`, `Resemblance`). */
export function buildCreativeUpscalePayload(opts: {
  imageId: string;
  creativity?: number;
  hdr?: number;
  resemblance?: number;
}): { imageId: string; denoisingStrength: number; hdrBoost: number; controlWeight: number } {
  return {
    imageId: opts.imageId,
    denoisingStrength: Math.min(0.85, Math.max(0.1, opts.creativity ?? 0.35)),
    hdrBoost: Math.min(1, Math.max(0, opts.hdr ?? 0.25)),
    controlWeight: Math.min(1, Math.max(0.2, opts.resemblance ?? 0.75)),
  };
}

/** Build Wan 2.1 / LTX-Video local ComfyUI workflow graph + camera motion settings (E-035, E-036). */
export function buildVideoMotionConfig(opts: {
  prompt?: string;
  engine?: "wan21" | "ltx";
  cameraPan?: "none" | "left" | "right" | "up" | "down";
  zoom?: number;
  orbit?: number;
  lipSyncAudioPath?: string;
  durationSec?: number;
  fps?: number;
}): {
  cameraPan: string;
  zoom: number;
  orbit: number;
  lipSyncAudioPath?: string;
  frames: number;
  fps: number;
  workflow: Record<string, unknown>;
} {
  const sec = Math.min(10, Math.max(2, opts.durationSec ?? 4));
  const fps = Math.min(30, Math.max(8, opts.fps ?? 16));
  const frames = sec * fps;
  const engine = opts.engine === "ltx" ? "ltx" : "wan21";
  const workflow: Record<string, unknown> =
    engine === "ltx"
      ? {
          "1": {
            class_type: "CheckpointLoaderSimple",
            inputs: { ckpt_name: "ltx-video-2b-v0.9.safetensors" },
          },
          "2": {
            class_type: "CLIPTextEncode",
            inputs: { text: opts.prompt || "", clip: ["1", 1] },
          },
          "2b": {
            class_type: "CLIPTextEncode",
            inputs: { text: "", clip: ["1", 1] },
          },
          "3": {
            class_type: "EmptyLTXVLatentVideo",
            inputs: { width: 768, height: 512, length: frames, batch_size: 1 },
          },
          "4": {
            class_type: "KSampler",
            inputs: {
              model: ["1", 0],
              positive: ["2", 0],
              negative: ["2b", 0],
              latent_image: ["3", 0],
              steps: 20,
              cfg: 3,
              sampler_name: "euler",
              scheduler: "normal",
              denoise: 1,
              seed: Math.floor(Math.random() * 1e9),
            },
          },
          "5": { class_type: "VAEDecode", inputs: { samples: ["4", 0], vae: ["1", 2] } },
          "6": {
            class_type: "SaveAnimatedWEBP",
            inputs: { images: ["5", 0], filename_prefix: "iris_ltx", fps },
          },
        }
      : {
          "1": {
            class_type: "UNETLoader",
            inputs: {
              unet_name: "wan2.1_i2v_480p_14B_fp8_e4m3fn.safetensors",
              weight_dtype: "fp8_e4m3fn",
            },
          },
          "1b": {
            class_type: "CLIPLoader",
            inputs: {
              clip_name: "umt5_xxl_fp8_e4m3fn_scaled.safetensors",
              type: "wan",
            },
          },
          "1c": {
            class_type: "VAELoader",
            inputs: { vae_name: "wan_2.1_vae.safetensors" },
          },
          "2": {
            class_type: "CLIPTextEncode",
            inputs: {
              text: `${opts.prompt || ""}${opts.cameraPan && opts.cameraPan !== "none" ? `, camera pan ${opts.cameraPan}` : ""}`,
              clip: ["1b", 0],
            },
          },
          "2b": {
            class_type: "CLIPTextEncode",
            inputs: { text: "", clip: ["1b", 0] },
          },
          "3": {
            class_type: "WanImageToVideo",
            inputs: {
              positive: ["2", 0],
              negative: ["2b", 0],
              vae: ["1c", 0],
              width: 832,
              height: 480,
              length: frames,
              batch_size: 1,
            },
          },
          "4": {
            class_type: "KSampler",
            inputs: {
              model: ["1", 0],
              positive: ["3", 0],
              negative: ["3", 1],
              latent_image: ["3", 2],
              steps: 25,
              cfg: 6,
              sampler_name: "euler",
              scheduler: "simple",
              denoise: 1,
              seed: Math.floor(Math.random() * 1e9),
            },
          },
          "4b": {
            class_type: "VAEDecode",
            inputs: { samples: ["4", 0], vae: ["1c", 0] },
          },
          "5": {
            class_type: "SaveAnimatedWEBP",
            inputs: { images: ["4b", 0], filename_prefix: "iris_wan", fps },
          },
        };
  return {
    cameraPan: opts.cameraPan || "none",
    zoom: Number(opts.zoom ?? 1),
    orbit: Number(opts.orbit ?? 0),
    ...(opts.lipSyncAudioPath ? { lipSyncAudioPath: opts.lipSyncAudioPath } : {}),
    frames,
    fps,
    workflow,
  };
}

/** Query Civitai's public models/LoRAs API. NSFW models are included unless the caller asks for SFW only. */
export async function searchCivitaiModels(
  query: string,
  types: "Checkpoint" | "LORA" = "LORA",
  opts?: { nsfw?: boolean },
): Promise<
  Array<{ id: number; name: string; type: string; triggerWords: string[]; downloadUrl: string }>
> {
  const nsfw = opts?.nsfw === false ? "false" : "true";
  const url = `https://civitai.com/api/v1/models?limit=8&nsfw=${nsfw}&types=${encodeURIComponent(types)}&query=${encodeURIComponent(query)}`;
  const res = await fetch(url).catch(() => null);
  if (!res?.ok) return [];
  const data = (await res.json()) as {
    items?: Array<{
      id: number;
      name: string;
      type: string;
      modelVersions?: Array<{ trainedWords?: string[]; downloadUrl?: string }>;
    }>;
  };
  return (data.items || []).map((it) => ({
    id: it.id,
    name: it.name,
    type: it.type,
    triggerWords: it.modelVersions?.[0]?.trainedWords || [],
    downloadUrl: it.modelVersions?.[0]?.downloadUrl || "",
  }));
}

/** Prepare Voice Cloning / SFX / Music generation job descriptor. */
export function buildAudioGenSpec(opts: {
  mode: "voice_clone" | "sfx" | "music";
  prompt: string;
  refAudioPath?: string;
  referenceVoicePath?: string;
  durationSec?: number;
}): { ok: boolean; mode: string; commandHint: string } {
  const ref = opts.referenceVoicePath || opts.refAudioPath || "default.wav";
  return {
    ok: true,
    mode: opts.mode,
    commandHint:
      opts.mode === "voice_clone"
        ? `xtts --text "${opts.prompt.slice(0, 120)}" --speaker "${ref}"`
        : `audiocraft --mode ${opts.mode} --duration ${opts.durationSec ?? 6} --prompt "${opts.prompt.slice(0, 120)}"`,
  };
}

export interface ComfyWorkflowBinding {
  nodeId: string;
  title: string;
  inputName: string;
  value: string | number | boolean;
  valueType: string;
}

/** Extract editable scalar inputs from a ComfyUI API workflow JSON so UI controls can bind to them (E-044). */
export function extractComfyWorkflowInputs(raw: string): ComfyWorkflowBinding[] {
  try {
    const graph = JSON.parse(raw) as Record<
      string,
      { class_type?: string; _meta?: { title?: string }; inputs?: Record<string, unknown> }
    >;
    const out: ComfyWorkflowBinding[] = [];
    for (const [nodeId, node] of Object.entries(graph || {})) {
      if (!node || typeof node !== "object" || !node.inputs) continue;
      const title = node._meta?.title || node.class_type || `Node ${nodeId}`;
      for (const [inputName, val] of Object.entries(node.inputs)) {
        if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
          out.push({ nodeId, title, inputName, value: val, valueType: typeof val });
        }
      }
    }
    return out.slice(0, 40);
  } catch {
    return [];
  }
}

export interface SavedComfyWorkflow {
  id: string;
  name: string;
  raw: string;
  bindings: ComfyWorkflowBinding[];
  savedAt: number;
}

function savedWorkflowsFile(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "comfy-workflows.json");
}

export function listComfyWorkflows(): SavedComfyWorkflow[] {
  return safeReadJson<SavedComfyWorkflow[]>(savedWorkflowsFile(), []);
}

/** Persist an arbitrary ComfyUI API workflow JSON with auto-extracted editable bindings (E-044). */
export function saveComfyWorkflow(name: string, raw: string): SavedComfyWorkflow {
  const bindings = extractComfyWorkflowInputs(raw);
  const rec: SavedComfyWorkflow = {
    id: `cw-${Date.now().toString(36)}`,
    name: String(name || "Custom Workflow").slice(0, 80),
    raw,
    bindings,
    savedAt: Date.now(),
  };
  const all = listComfyWorkflows();
  all.unshift(rec);
  atomicWriteJson(savedWorkflowsFile(), all.slice(0, 50));
  return rec;
}

/** Apply user slider/text overrides onto a saved ComfyUI workflow JSON before queueing (E-044). */
export function applyComfyWorkflowBindings(
  raw: string,
  overrides: Array<{ nodeId: string; inputName: string; value: string | number | boolean }>,
): Record<string, unknown> {
  const graph = JSON.parse(raw) as Record<string, { inputs?: Record<string, unknown> }>;
  for (const ov of overrides) {
    const node = graph[ov.nodeId];
    if (node?.inputs && ov.inputName in node.inputs) {
      node.inputs[ov.inputName] = ov.value;
    }
  }
  return graph;
}

/** Stream a Civitai model/LoRA to disk (no RAM blowup) with optional SHA-256 verification (E-024). */
export async function downloadCivitaiModelToComfy(
  downloadUrl: string,
  filename: string,
  kind: "LORA" | "Checkpoint" = "LORA",
  fetchFn: typeof fetch = fetch,
  opts?: { modelsDir?: string; expectedSha256?: string },
): Promise<{ ok: boolean; path?: string; bytes?: number; sha256?: string; error?: string }> {
  if (!/^https:\/\/civitai\.com\//i.test(downloadUrl)) {
    return { ok: false, error: "Only civitai.com download URLs are allowed." };
  }
  const baseModels =
    opts?.modelsDir ||
    process.env.COMFYUI_MODELS_DIR ||
    join(
      process.env.COMFYUI_DIR ||
        [join(homedir(), "ComfyUI"), "C:\\ComfyUI", join(irisHome(), "comfyui")].find((d) =>
          existsSync(d),
        ) ||
        join(irisHome(), "comfyui"),
      "models",
    );
  const sub = kind === "Checkpoint" ? "checkpoints" : "loras";
  const dir = join(baseModels, sub);
  mkdirSync(dir, { recursive: true });
  const safeName =
    basename(filename).replace(/[^a-zA-Z0-9._-]/g, "_") || `civitai-${Date.now()}.safetensors`;
  const dest = join(dir, safeName);
  const res = await fetchFn(downloadUrl, { signal: AbortSignal.timeout(300_000) });
  if (!res.ok) return { ok: false, error: `Civitai download HTTP ${res.status}` };
  if (res.body) {
    const nodeStream = Readable.fromWeb(
      res.body as unknown as import("node:stream/web").ReadableStream,
    );
    await pipeline(nodeStream, createWriteStream(dest));
  } else {
    writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  }
  const buf = readFileSync(dest);
  const sha256 = createHash("sha256").update(buf).digest("hex");
  if (opts?.expectedSha256 && sha256.toLowerCase() !== opts.expectedSha256.toLowerCase()) {
    return {
      ok: false,
      path: dest,
      bytes: buf.length,
      sha256,
      error: "SHA-256 verification failed.",
    };
  }
  return { ok: true, path: dest, bytes: buf.length, sha256 };
}
