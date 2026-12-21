import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

/** Transcribe a local audio file via `whisper-cli` (whisper.cpp) or optional OpenAI Whisper API (B-026). */
export async function transcribeAudioFile(
  filePath: string,
  opts?: { modelPath?: string; openaiKey?: string; fetchFn?: typeof fetch },
): Promise<{ ok: boolean; engine: string; text?: string; error?: string }> {
  if (!existsSync(filePath))
    return { ok: false, engine: "none", error: `Audio file not found: ${filePath}` };
  // 1. Try local whisper.cpp binary first (FOSS, offline).
  const modelPath = opts?.modelPath || process.env.WHISPER_MODEL_PATH || "";
  if (modelPath && existsSync(modelPath)) {
    for (const bin of ["whisper-cli", "whisper-cpp", "main"]) {
      try {
        const { stdout } = await execFileAsync(
          bin,
          ["-m", modelPath, "-f", filePath, "--no-timestamps"],
          { windowsHide: true, timeout: 60_000, maxBuffer: 4 * 1024 * 1024 },
        );
        const text = String(stdout || "").trim();
        if (text) return { ok: true, engine: bin, text };
      } catch {
        /* try next binary */
      }
    }
  }
  // 2. Optional cloud Whisper API fallback when OPENAI_API_KEY is explicitly configured.
  const apiKey = (opts?.openaiKey ?? process.env.OPENAI_API_KEY ?? "").trim();
  if (apiKey) {
    try {
      const bytes = readFileSync(filePath);
      const form = new FormData();
      form.append("model", "whisper-1");
      form.append("file", new Blob([bytes]), basename(filePath));
      const fn = opts?.fetchFn ?? fetch;
      const res = await fn("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: { authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok)
        return { ok: false, engine: "openai-whisper", error: `Whisper HTTP ${res.status}` };
      const data = (await res.json()) as { text?: string };
      return { ok: true, engine: "openai-whisper", text: String(data.text || "").trim() };
    } catch (err) {
      return {
        ok: false,
        engine: "openai-whisper",
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return {
    ok: false,
    engine: "unavailable",
    error: "No local whisper-cli/model (WHISPER_MODEL_PATH) or OPENAI_API_KEY configured.",
  };
}
