import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { extname, join } from "node:path";
import { promisify } from "node:util";
import { transcribeAudioFile } from "./stt-transcribe.js";

const execFileAsync = promisify(execFile);

const AUDIO_EXTS = new Set([".wav", ".mp3", ".m4a", ".ogg", ".flac", ".opus"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".mkv", ".webm", ".avi"]);

/** Ingest audio/video attachments by transcribing audio and sampling keyframes via ffmpeg when available (B-028). */
export async function ingestMediaAttachment(
  filePath: string,
  opts?: { maxFrames?: number; everySec?: number },
): Promise<{
  ok: boolean;
  kind: "audio" | "video" | "unknown";
  transcript?: string;
  transcriptEngine?: string;
  frames: Array<{ name: string; mimeType: string; base64: string }>;
  note?: string;
}> {
  if (!existsSync(filePath))
    return { ok: false, kind: "unknown", frames: [], note: `File not found: ${filePath}` };
  const ext = extname(filePath).toLowerCase();
  if (AUDIO_EXTS.has(ext)) {
    const tr = await transcribeAudioFile(filePath);
    return {
      ok: tr.ok,
      kind: "audio",
      ...(tr.text ? { transcript: tr.text } : {}),
      transcriptEngine: tr.engine,
      frames: [],
      ...(tr.error ? { note: tr.error } : {}),
    };
  }
  if (VIDEO_EXTS.has(ext)) {
    const maxFrames = Math.max(1, Math.min(8, opts?.maxFrames ?? 4));
    const everySec = Math.max(1, opts?.everySec ?? 10);
    const outDir = join(
      process.env.IRIS_HOME || join(homedir(), ".iris"),
      "media-frames",
      `v-${Date.now()}`,
    );
    mkdirSync(outDir, { recursive: true });
    let frames: Array<{ name: string; mimeType: string; base64: string }> = [];
    let note = "";
    try {
      await execFileAsync(
        "ffmpeg",
        [
          "-y",
          "-i",
          filePath,
          "-vf",
          `fps=1/${everySec},scale=640:-1`,
          "-frames:v",
          String(maxFrames),
          join(outDir, "frame-%02d.jpg"),
        ],
        { windowsHide: true, timeout: 30_000 },
      );
      frames = readdirSync(outDir)
        .filter((f) => f.endsWith(".jpg"))
        .sort()
        .slice(0, maxFrames)
        .map((name) => ({
          name,
          mimeType: "image/jpeg",
          base64: readFileSync(join(outDir, name)).toString("base64"),
        }));
    } catch {
      note = "ffmpeg unavailable for video keyframe extraction.";
    }
    const audioOut = join(outDir, "audio.wav");
    let tr: { ok: boolean; engine: string; text?: string; error?: string } | null = null;
    if (frames.length > 0 || !note) {
      try {
        await execFileAsync(
          "ffmpeg",
          ["-y", "-i", filePath, "-vn", "-ac", "1", "-ar", "16000", audioOut],
          {
            windowsHide: true,
            timeout: 30_000,
          },
        );
        tr = await transcribeAudioFile(audioOut);
      } catch {
        /* video may have no audio track */
      }
    }
    return {
      ok: frames.length > 0 || Boolean(tr?.ok),
      kind: "video",
      ...(tr?.text ? { transcript: tr.text } : {}),
      ...(tr?.engine ? { transcriptEngine: tr.engine } : {}),
      frames,
      ...(note ? { note } : {}),
    };
  }
  return { ok: false, kind: "unknown", frames: [], note: `Unsupported media extension: ${ext}` };
}
