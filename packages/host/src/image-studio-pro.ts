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

/** Auto-detect quoted typography in a prompt and recommend typography-capable models. */
export function detectTypographyRoute(prompt: string): {
  hasText: boolean;
  recommendedModel: string | null;
} {
  const hasText =
    /"[^"]{2,60}"/.test(prompt) || /\b(?:logo|poster|sign|banner|typography|title)\b/i.test(prompt);
  return { hasText, recommendedModel: hasText ? "openai/gpt-image-1" : null };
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

/** Build Wan/SVD/Kling video camera & motion brush configuration. */
export function buildVideoMotionConfig(opts: {
  cameraPan?: "none" | "left" | "right" | "up" | "down";
  zoom?: number;
  orbit?: number;
  lipSyncAudioPath?: string;
  durationSec?: number;
}): { cameraPan: string; zoom: number; orbit: number; lipSyncAudioPath?: string; frames: number } {
  const sec = Math.min(10, Math.max(2, opts.durationSec ?? 4));
  return {
    cameraPan: opts.cameraPan || "none",
    zoom: Number(opts.zoom ?? 1),
    orbit: Number(opts.orbit ?? 0),
    ...(opts.lipSyncAudioPath ? { lipSyncAudioPath: opts.lipSyncAudioPath } : {}),
    frames: sec * 16,
  };
}

/** Query Civitai public models/LoRAs API for in-app model browser. */
export async function searchCivitaiModels(
  query: string,
  types: "Checkpoint" | "LORA" = "LORA",
): Promise<
  Array<{ id: number; name: string; type: string; triggerWords: string[]; downloadUrl: string }>
> {
  const url = `https://civitai.com/api/v1/models?limit=8&types=${encodeURIComponent(types)}&query=${encodeURIComponent(query)}`;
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
}): { ok: boolean; mode: string; commandHint: string } {
  return {
    ok: true,
    mode: opts.mode,
    commandHint:
      opts.mode === "voice_clone"
        ? `xtts --text "${opts.prompt.slice(0, 120)}" --speaker "${opts.refAudioPath || "default.wav"}"`
        : `audiocraft --mode ${opts.mode} --prompt "${opts.prompt.slice(0, 120)}"`,
  };
}
