/**
 * Local media generation workflow presets (`Wan2.2`, `LTX-Video`, quantized `FLUX.2-dev`)
 * and optional local generative audio endpoint helper (INSP-35).
 */

export const MEDIA_WORKFLOW_TEMPLATES = Object.freeze([
  {
    id: "wan2.2-t2v-14b",
    label: "Wan2.2 Text-to-Video (MoE)",
    kind: "video" as const,
    minVramGb: 16,
    engine: "comfyui" as const,
    repo: "Wan-Video/Wan2.2",
  },
  {
    id: "ltx-video-fast",
    label: "LTX-Video Fast (DiT)",
    kind: "video" as const,
    minVramGb: 12,
    engine: "comfyui" as const,
    repo: "Lightricks/LTX-Video",
  },
  {
    id: "flux2-dev-quant",
    label: "FLUX.2-dev Quantized (24 GB profile)",
    kind: "image" as const,
    minVramGb: 22,
    engine: "comfyui" as const,
    repo: "black-forest-labs/flux",
  },
]);

/** Posts music/SFX prompt to an optional local audio-gen endpoint (`IRIS_AUDIO_GEN_URL`). */
export async function tryLocalGenerativeAudio(
  mode: "music" | "sfx",
  prompt: string,
  opts?: { endpoint?: string; fetchFn?: typeof fetch },
): Promise<{ ok: boolean; mimeType?: string; base64?: string }> {
  const endpoint = (opts?.endpoint ?? process.env.IRIS_AUDIO_GEN_URL ?? "").trim();
  if (!endpoint) return { ok: false };
  const fetchFn = opts?.fetchFn ?? globalThis.fetch;
  try {
    const res = await fetchFn(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode, prompt }),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) return { ok: false };
    const buf = Buffer.from(await res.arrayBuffer());
    return {
      ok: buf.length > 0,
      mimeType: res.headers.get("content-type") || "audio/wav",
      base64: buf.toString("base64"),
    };
  } catch {
    return { ok: false };
  }
}
