import { mkdtempSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDiarizedNotes,
  diarizationAvailability,
  diarizeWavFile,
  parseDiarizationOutput,
} from "./meeting-diarize.js";

const tmpDirs: string[] = [];
afterEach(() => {
  while (tmpDirs.length) rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});

describe("meeting-diarize (STR-02 / GAP-08)", () => {
  it("parses sherpa-onnx speaker diarization output lines", () => {
    const segs = parseDiarizationOutput(
      "0.12 -- 2.50 speaker_00\n2.80 -- 5.10 speaker_01\nnot-a-segment",
    );
    expect(segs).toEqual([
      { startSec: 0.12, endSec: 2.5, speaker: "speaker_00" },
      { startSec: 2.8, endSec: 5.1, speaker: "speaker_01" },
    ]);
    const notes = buildDiarizedNotes("Standup", segs, [
      "I will review the PR today.",
      "Sounds good.",
    ]);
    expect(notes.speakers).toEqual(["Speaker 00", "Speaker 01"]);
    expect(notes.actionItems).toHaveLength(1);
  });

  it("refuses without consent and deletes raw WAV after completion unless keepAudio is true", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-diar-"));
    tmpDirs.push(dir);
    const binDir = join(dir, "stt", "sherpa-onnx-v2.0.4-win-x64-shared-MD-Release-no-tts", "bin");
    const segDir = join(dir, "models", "diarization", "sherpa-onnx-pyannote-segmentation-3-0");
    const embPath = join(
      dir,
      "models",
      "diarization",
      "3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",
    );
    const exeName =
      process.platform === "win32"
        ? "sherpa-onnx-offline-speaker-diarization.exe"
        : "sherpa-onnx-offline-speaker-diarization";
    const { mkdirSync } = await import("node:fs");
    mkdirSync(binDir, { recursive: true });
    mkdirSync(segDir, { recursive: true });
    writeFileSync(join(binDir, exeName), "");
    writeFileSync(join(segDir, "model.onnx"), "");
    writeFileSync(embPath, "");
    const wav = join(dir, "meeting.wav");
    writeFileSync(wav, "RIFF");

    const denied = await diarizeWavFile(wav, { consentGranted: false, home: dir });
    expect(denied.ok).toBe(false);
    expect(existsSync(wav)).toBe(true);

    expect(diarizationAvailability(dir).ready).toBe(true);
    const runBinary = vi.fn().mockResolvedValue({ stdout: "0.00 -- 1.50 speaker_00", stderr: "" });
    const ok = await diarizeWavFile(wav, {
      consentGranted: true,
      home: dir,
      title: "Sync",
      runBinary,
    });
    expect(ok.ok).toBe(true);
    expect(ok.segments).toHaveLength(1);
    expect(existsSync(wav)).toBe(false);
  });
});
