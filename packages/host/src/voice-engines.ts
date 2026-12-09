/**
 * The local read-aloud engines, best first. Pure data and rules (no disk, no network), so the ranking and the Python
 * version check are tested in node. voice-install.ts does the installing and starting.
 */

export interface VoiceModelFile {
  name: string;
  url: string;
  /** The size the file must have to count as complete. A short or wrong file is downloaded again. */
  bytes: number;
}

export interface VoiceEngine {
  id: "kokoro";
  label: string;
  /** 1 is the best. The phone sorts and labels the engines by this. */
  rank: number;
  blurb: string;
  /** The approximate download size, for the people choosing. */
  downloadMb: number;
  port: number;
  files: VoiceModelFile[];
  /** pip packages the engine needs, installed into Iris's own virtual environment. */
  pipPackages: string[];
}

const KOKORO_BASE =
  "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0";

export const VOICE_ENGINES: readonly VoiceEngine[] = [
  {
    id: "kokoro",
    label: "Kokoro 82M",
    rank: 1,
    blurb: "Most natural of the local voices. Runs on the CPU, about 2 seconds for a sentence.",
    downloadMb: 350,
    port: 8880,
    files: [
      { name: "kokoro-v1.0.onnx", url: `${KOKORO_BASE}/kokoro-v1.0.onnx`, bytes: 325532387 },
      { name: "voices-v1.0.bin", url: `${KOKORO_BASE}/voices-v1.0.bin`, bytes: 28214398 },
    ],
    pipPackages: ["kokoro-onnx", "soundfile"],
  },
];

export function engineById(id: string): VoiceEngine | null {
  return VOICE_ENGINES.find((e) => e.id === id) ?? null;
}

/** The engines in rank order, best first. */
export function rankedEngines(list: readonly VoiceEngine[] = VOICE_ENGINES): VoiceEngine[] {
  return [...list].sort((a, b) => a.rank - b.rank);
}

/** The address the phone speaks to. Only the loopback address, so the speech never leaves the computer. */
export function speechUrl(port: number): string {
  return `http://127.0.0.1:${port}/v1/audio/speech`;
}

/** Reads "Python 3.12.13" (from `python --version`, or the py launcher). Null when the text is not a version. */
export function parsePythonVersion(text: string): { major: number; minor: number } | null {
  const m = /Python\s+(\d+)\.(\d+)/i.exec(String(text || ""));
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]) };
}

/** The Python versions the engines' wheels exist for. Newer ones lack onnxruntime wheels, so they are skipped. */
export function pythonVersionOk(v: { major: number; minor: number } | null): boolean {
  return Boolean(v && v.major === 3 && v.minor >= 10 && v.minor <= 13);
}

/** The launcher commands to try for a supported Python, in preference order. */
export const PYTHON_CANDIDATES: readonly string[][] = [
  ["py", "-3.12"],
  ["py", "-3.11"],
  ["py", "-3.13"],
  ["python3.12"],
  ["python3.11"],
  ["python3.13"],
  ["python"],
  ["python3"],
];

/** A file is complete when it has the size the catalog expects. */
export function fileIsComplete(file: VoiceModelFile, sizeOnDisk: number | null): boolean {
  return sizeOnDisk === file.bytes;
}
