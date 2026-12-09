import { describe, expect, it } from "vitest";
import {
  VOICE_ENGINES,
  engineById,
  fileIsComplete,
  parsePythonVersion,
  pythonVersionOk,
  rankedEngines,
  speechUrl,
} from "./voice-engines.js";

describe("voice engines", () => {
  it("ranks the best engine first", () => {
    const list = [
      { ...VOICE_ENGINES[0]!, id: "kokoro" as const, rank: 3 },
      { ...VOICE_ENGINES[0]!, id: "kokoro" as const, rank: 1 },
    ];
    expect(rankedEngines(list).map((e) => e.rank)).toEqual([1, 3]);
  });

  it("finds an engine by id, and not an unknown one", () => {
    expect(engineById("kokoro")?.label).toMatch(/Kokoro/);
    expect(engineById("../etc")).toBeNull();
  });

  it("builds a loopback speech URL only", () => {
    expect(speechUrl(8880)).toBe("http://127.0.0.1:8880/v1/audio/speech");
  });

  it("only downloads model files of the expected size as complete", () => {
    const file = VOICE_ENGINES[0]!.files[1]!;
    expect(fileIsComplete(file, file.bytes)).toBe(true);
    expect(fileIsComplete(file, file.bytes - 1)).toBe(false);
    expect(fileIsComplete(file, null)).toBe(false);
  });
});

describe("python version gate", () => {
  it("reads the version the launcher prints", () => {
    expect(parsePythonVersion("Python 3.12.13\n")).toEqual({ major: 3, minor: 12 });
    expect(parsePythonVersion("")).toBeNull();
    expect(parsePythonVersion("Microsoft Store")).toBeNull();
  });

  it("accepts 3.10 to 3.13 and refuses newer or older", () => {
    expect(pythonVersionOk({ major: 3, minor: 10 })).toBe(true);
    expect(pythonVersionOk({ major: 3, minor: 13 })).toBe(true);
    expect(pythonVersionOk({ major: 3, minor: 14 })).toBe(false);
    expect(pythonVersionOk({ major: 3, minor: 9 })).toBe(false);
    expect(pythonVersionOk(null)).toBe(false);
  });
});
