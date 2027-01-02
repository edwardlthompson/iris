import { execFile } from "node:child_process";
import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { promisify } from "node:util";
import { irisHome } from "./iris-home.js";
import { summarizeMeetingTranscript, type MeetingSummary } from "./meeting-notes.js";

const execFileAsync = promisify(execFile);

export interface DiarizedSegment {
  startSec: number;
  endSec: number;
  speaker: string;
}

export interface DiarizationPaths {
  binary: string;
  segmentationModel: string;
  embeddingModel: string;
}

/** Resolve default local paths for `sherpa-onnx` diarization (MIT pyannote + Apache-2.0 3D-Speaker). */
export function resolveDiarizationPaths(home = irisHome()): DiarizationPaths {
  return {
    binary: join(
      home,
      "stt",
      "sherpa-onnx-v2.0.4-win-x64-shared-MD-Release-no-tts",
      "bin",
      process.platform === "win32"
        ? "sherpa-onnx-offline-speaker-diarization.exe"
        : "sherpa-onnx-offline-speaker-diarization",
    ),
    segmentationModel: join(
      home,
      "models",
      "diarization",
      "sherpa-onnx-pyannote-segmentation-3-0",
      "model.onnx",
    ),
    embeddingModel: join(
      home,
      "models",
      "diarization",
      "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
    ),
  };
}

export function diarizationAvailability(home = irisHome()): {
  ready: boolean;
  missing: string[];
  paths: DiarizationPaths;
} {
  const paths = resolveDiarizationPaths(home);
  const missing: string[] = [];
  if (!existsSync(paths.binary)) missing.push(paths.binary);
  if (!existsSync(paths.segmentationModel)) missing.push(paths.segmentationModel);
  if (!existsSync(paths.embeddingModel)) missing.push(paths.embeddingModel);
  return { ready: missing.length === 0, missing, paths };
}

/** Parse `0.00 -- 2.34 speaker_00` output lines emitted by `sherpa-onnx-offline-speaker-diarization`. */
export function parseDiarizationOutput(raw: string): DiarizedSegment[] {
  const out: DiarizedSegment[] = [];
  for (const line of String(raw || "").split(/\r?\n/)) {
    const m = /^\s*(\d+(?:\.\d+)?)\s*--\s*(\d+(?:\.\d+)?)\s+(speaker[_-]?\d+|\S+)\s*$/i.exec(line);
    if (!m) continue;
    const startSec = Number(m[1]);
    const endSec = Number(m[2]);
    if (!Number.isFinite(startSec) || !Number.isFinite(endSec) || endSec < startSec) continue;
    out.push({ startSec, endSec, speaker: m[3]! });
  }
  return out;
}

/** Convert diarized segments (plus optional line transcripts) into a `MeetingSummary`. */
export function buildDiarizedNotes(
  title: string,
  segments: DiarizedSegment[],
  texts?: string[],
): MeetingSummary {
  const formatted = segments
    .map((seg, i) => {
      const label = seg.speaker.replace(/^speaker[_-]?/i, "Speaker ").trim();
      const cap = label ? label[0]!.toUpperCase() + label.slice(1) : "Speaker";
      const body =
        texts?.[i]?.trim() || `[${seg.startSec.toFixed(1)}s–${seg.endSec.toFixed(1)}s speech]`;
      return `${cap}: ${body}`;
    })
    .join("\n");
  return summarizeMeetingTranscript(title, formatted);
}

/**
 * Run local offline speaker diarization on a 16 kHz mono WAV file.
 * Enforces GAP-08 privacy: refuses unless `consentGranted` is true, and deletes raw audio afterwards
 * unless `keepAudio` is explicitly true.
 */
export async function diarizeWavFile(
  wavPath: string,
  opts: {
    consentGranted: boolean;
    keepAudio?: boolean;
    numClusters?: number;
    clusterThreshold?: number;
    title?: string;
    home?: string;
    runBinary?: (exe: string, args: string[]) => Promise<{ stdout: string; stderr: string }>;
  },
): Promise<{
  ok: boolean;
  segments?: DiarizedSegment[];
  notes?: MeetingSummary;
  audioDeleted?: boolean;
  error?: string;
}> {
  if (!opts.consentGranted) {
    return { ok: false, error: "Meeting audio consent is required before diarization (GAP-08)." };
  }
  const avail = diarizationAvailability(opts.home);
  if (!avail.ready) {
    return { ok: false, error: `Missing diarization asset(s): ${avail.missing.join(", ")}` };
  }
  const args = [
    `--segmentation.pyannote-model=${avail.paths.segmentationModel}`,
    `--embedding.model=${avail.paths.embeddingModel}`,
    ...(opts.numClusters && opts.numClusters > 0
      ? [`--clustering.num-clusters=${opts.numClusters}`]
      : [`--clustering.cluster-threshold=${opts.clusterThreshold ?? 0.9}`]),
    wavPath,
  ];
  const exec =
    opts.runBinary ??
    (async (exe: string, a: string[]) => {
      const res = await execFileAsync(exe, a, { windowsHide: true, timeout: 180_000 });
      return { stdout: String(res.stdout || ""), stderr: String(res.stderr || "") };
    });
  let audioDeleted = false;
  try {
    const res = await exec(avail.paths.binary, args);
    const segments = parseDiarizationOutput(`${res.stdout}\n${res.stderr}`);
    const notes = buildDiarizedNotes(opts.title || "Meeting Notes", segments);
    return { ok: true, segments, notes, audioDeleted };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    if (!opts.keepAudio && existsSync(wavPath)) {
      try {
        unlinkSync(wavPath);
        audioDeleted = true;
      } catch {
        /* ignore */
      }
    }
  }
}
