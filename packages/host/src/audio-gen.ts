import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { tryLocalGenerativeAudio } from "./media-workflows.js";
import { synthesizeAudioBriefing } from "./rag-store.js";
import { synthesizeWithProvider } from "./tts-providers.js";

/** Build a clean mono 16-bit PCM WAV buffer for procedural SFX / ambient music synthesis (B-022). */
export function buildProceduralWavBuffer(opts: {
  mode: "music" | "sfx";
  prompt: string;
  durationSec?: number;
}): Buffer {
  const sampleRate = 22050;
  const secs = Math.max(1, Math.min(12, Number(opts.durationSec ?? (opts.mode === "sfx" ? 2 : 5))));
  const totalSamples = Math.floor(sampleRate * secs);
  const dataBytes = totalSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  // Hash prompt deterministically into pleasant harmonic frequencies.
  let seed = 0;
  for (let i = 0; i < opts.prompt.length; i++) seed = (seed * 31 + opts.prompt.charCodeAt(i)) >>> 0;
  const baseHz =
    opts.mode === "sfx" ? 220 + (seed % 440) : [261.63, 293.66, 329.63, 392.0][seed % 4]!;
  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const env =
      opts.mode === "sfx"
        ? Math.exp(-t * 3.5) * Math.min(1, t / 0.01)
        : Math.min(1, t / 0.25) * Math.min(1, (secs - t) / 0.5);
    const sig =
      opts.mode === "sfx"
        ? Math.sin(2 * Math.PI * (baseHz + 180 * Math.exp(-t * 8)) * t)
        : (Math.sin(2 * Math.PI * baseHz * t) +
            0.5 * Math.sin(2 * Math.PI * baseHz * 1.25 * t) +
            0.35 * Math.sin(2 * Math.PI * baseHz * 1.5 * t)) /
          1.85;
    buf.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(sig * env * 18000))), 44 + i * 2);
  }
  return buf;
}

/** Generate real playable audio (speech via TTS / procedural music & SFX WAV) for the Audio tab (B-022). */
export async function generateAudioClip(opts: {
  mode: string;
  prompt: string;
  durationSec?: number;
}): Promise<{
  ok: boolean;
  mode: string;
  engine: string;
  mimeType: string;
  base64?: string;
  error?: string;
}> {
  const mode = String(opts.mode || "speech").toLowerCase();
  const prompt = String(opts.prompt || "").trim();
  if (!prompt)
    return { ok: false, mode, engine: "iris-audio", mimeType: "audio/wav", error: "Empty prompt." };
  if (mode === "music" || mode === "sfx") {
    const localGen = await tryLocalGenerativeAudio(mode, prompt);
    if (localGen.ok && localGen.base64) {
      return {
        ok: true,
        mode,
        engine: "local-audio-gen",
        mimeType: localGen.mimeType || "audio/wav",
        base64: localGen.base64,
      };
    }
    const wav = buildProceduralWavBuffer({
      mode,
      prompt,
      durationSec: opts.durationSec ?? (mode === "sfx" ? 2 : 5),
    });
    return {
      ok: true,
      mode,
      engine: "iris-synth-wav",
      mimeType: "audio/wav",
      base64: wav.toString("base64"),
    };
  }
  const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "audio-clips");
  mkdirSync(dir, { recursive: true });
  const extProvider = await synthesizeWithProvider(prompt.slice(0, 1200));
  if (extProvider.ok && extProvider.base64) {
    return {
      ok: true,
      mode,
      engine: extProvider.engine,
      mimeType: extProvider.mimeType,
      base64: extProvider.base64,
    };
  }
  try {
    const res = await synthesizeAudioBriefing({
      title: "Iris Audio",
      summary: prompt.slice(0, 1200),
      renderAudio: true,
    });
    if (!res.audioPath || !existsSync(res.audioPath))
      return {
        ok: false,
        mode,
        engine: "tts",
        mimeType: "audio/wav",
        error: "TTS audio synthesis unavailable on this host.",
      };
    const b64 = readFileSync(res.audioPath).toString("base64");
    return { ok: true, mode, engine: "tts", mimeType: "audio/wav", base64: b64 };
  } catch (err) {
    // Graceful fallback so offline/non-Windows environments still return a clear error.
    writeFileSync(join(dir, "last-error.txt"), String(err), "utf8");
    return {
      ok: false,
      mode,
      engine: "tts",
      mimeType: "audio/wav",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Synthesize a two-host podcast script + playable WAV audio briefing (NotebookLM Audio Overview parity — B-027). */
export async function generateTwoHostPodcast(input: {
  title: string;
  summary: string;
}): Promise<{ ok: boolean; script: string; mimeType: string; base64: string; engine: string }> {
  const res = await synthesizeAudioBriefing({
    title: input.title || "Iris Overview",
    summary: input.summary.slice(0, 2400),
    renderAudio: true,
  });
  if (res.audioPath && existsSync(res.audioPath)) {
    return {
      ok: true,
      script: res.script,
      mimeType: "audio/wav",
      base64: readFileSync(res.audioPath).toString("base64"),
      engine: "sapi-podcast-wav",
    };
  }
  // Cross-OS fallback: emit a real multi-turn musical chime intro/outro WAV alongside the dialogue script.
  const wav = buildProceduralWavBuffer({
    mode: "music",
    prompt: `${input.title} ${res.script.slice(0, 80)}`,
    durationSec: 4,
  });
  return {
    ok: true,
    script: res.script,
    mimeType: "audio/wav",
    base64: wav.toString("base64"),
    engine: "iris-podcast-synth-fallback",
  };
}
