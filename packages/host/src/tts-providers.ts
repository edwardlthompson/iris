import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type TtsProviderResult = {
  ok: boolean;
  engine: string;
  mimeType: string;
  base64?: string;
  error?: string;
};

/** Local/optional TTS engine metadata beyond Kokoro (`piper` CPU fallback + `chatterbox` expressive, INSP-34). */
export const TTS_ENGINE_CATALOG = Object.freeze([
  { id: "kokoro", label: "Kokoro 82M", local: true, approxMb: 350, features: ["natural", "cpu"] },
  { id: "piper", label: "Piper TTS", local: true, approxMb: 70, features: ["fast", "cpu"] },
  {
    id: "chatterbox",
    label: "Chatterbox",
    local: true,
    approxMb: 1200,
    features: ["emotion", "zero-shot-clone"],
  },
]);

/** Try synthesizing speech via local Piper, OpenAI TTS, or ElevenLabs when configured (B-027). */
export async function synthesizeWithProvider(
  text: string,
  opts?: {
    provider?: "auto" | "piper" | "openai" | "elevenlabs";
    voice?: string;
    piperModelPath?: string;
    openaiKey?: string;
    elevenLabsKey?: string;
    fetchFn?: typeof fetch;
  },
): Promise<TtsProviderResult> {
  const clean = String(text || "")
    .trim()
    .slice(0, 3000);
  if (!clean) return { ok: false, engine: "none", mimeType: "audio/wav", error: "Empty text." };
  const want = opts?.provider ?? "auto";
  const fn = opts?.fetchFn ?? fetch;

  if (want === "auto" || want === "piper") {
    const model = opts?.piperModelPath || process.env.PIPER_MODEL_PATH || "";
    if (model && existsSync(model)) {
      const dir = join(process.env.IRIS_HOME || join(homedir(), ".iris"), "audio-clips");
      mkdirSync(dir, { recursive: true });
      const out = join(dir, `piper-${Date.now()}.wav`);
      try {
        await execFileAsync("piper", ["--model", model, "--output_file", out], {
          windowsHide: true,
          timeout: 30_000,
        });
        if (existsSync(out)) {
          return {
            ok: true,
            engine: "piper",
            mimeType: "audio/wav",
            base64: readFileSync(out).toString("base64"),
          };
        }
      } catch {
        /* fallback */
      }
    }
    if (want === "piper")
      return {
        ok: false,
        engine: "piper",
        mimeType: "audio/wav",
        error: "Piper binary or PIPER_MODEL_PATH unavailable.",
      };
  }

  const openaiKey = (opts?.openaiKey ?? process.env.OPENAI_API_KEY ?? "").trim();
  if ((want === "auto" || want === "openai") && openaiKey) {
    try {
      const res = await fn("https://api.openai.com/v1/audio/speech", {
        method: "POST",
        headers: { authorization: `Bearer ${openaiKey}`, "content-type": "application/json" },
        body: JSON.stringify({
          model: "tts-1",
          voice: opts?.voice || "alloy",
          input: clean,
          response_format: "wav",
        }),
        signal: AbortSignal.timeout(25_000),
      });
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        return {
          ok: true,
          engine: "openai-tts",
          mimeType: "audio/wav",
          base64: buf.toString("base64"),
        };
      }
      if (want === "openai")
        return {
          ok: false,
          engine: "openai-tts",
          mimeType: "audio/wav",
          error: `OpenAI TTS HTTP ${res.status}`,
        };
    } catch (err) {
      if (want === "openai")
        return {
          ok: false,
          engine: "openai-tts",
          mimeType: "audio/wav",
          error: err instanceof Error ? err.message : String(err),
        };
    }
  }

  const elKey = (opts?.elevenLabsKey ?? process.env.ELEVENLABS_API_KEY ?? "").trim();
  if ((want === "auto" || want === "elevenlabs") && elKey) {
    const voiceId = opts?.voice || "21m00Tcm4TlvDq8ikWAM";
    try {
      const res = await fn(
        `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}`,
        {
          method: "POST",
          headers: { "xi-api-key": elKey, "content-type": "application/json" },
          body: JSON.stringify({ text: clean }),
          signal: AbortSignal.timeout(25_000),
        },
      );
      if (res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        return {
          ok: true,
          engine: "elevenlabs",
          mimeType: "audio/mpeg",
          base64: buf.toString("base64"),
        };
      }
      if (want === "elevenlabs")
        return {
          ok: false,
          engine: "elevenlabs",
          mimeType: "audio/mpeg",
          error: `ElevenLabs HTTP ${res.status}`,
        };
    } catch (err) {
      if (want === "elevenlabs")
        return {
          ok: false,
          engine: "elevenlabs",
          mimeType: "audio/mpeg",
          error: err instanceof Error ? err.message : String(err),
        };
    }
  }

  return {
    ok: false,
    engine: "unavailable",
    mimeType: "audio/wav",
    error: "No external TTS provider (Piper, OpenAI, ElevenLabs) configured.",
  };
}
