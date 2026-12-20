import { describe, expect, it } from "vitest";
import type { HardwareReport } from "./image-hardware.js";
import {
  applyLearnedCaps,
  emptyTuningMemory,
  recordPeak,
  rememberStepDown,
  stepDown,
  tuneFor,
  type LearnedSettings,
  type Tuning,
  type TuningMemory,
} from "./image-tuning.js";

const card = (totalMb: number): HardwareReport => ({
  gpu: { vendor: "nvidia", name: "test card", vramTotalMb: totalMb, vramFreeMb: totalMb },
  ramMb: 32000,
  cpuCores: 8,
  arch: "x64",
  unifiedMemory: false,
  freeDiskMb: 100000,
  probedAt: 0,
});

const FLUX = "flux1-dev.safetensors";

describe("settings learned on this machine", () => {
  it("uses a measured peak in place of the prediction, when it is lower", () => {
    // Predicted: Flux needs 12000 MB at fp8, so a 10000 MB budget falls back to q4.
    expect(tuneFor(card(10000), [FLUX]).precision).toBe("q4");
    const measured: TuningMemory = {
      ...emptyTuningMemory(),
      measuredPeakMb: { [`${FLUX}|fp8`]: 9500 },
    };
    expect(tuneFor(card(10000), [FLUX], measured).precision).toBe("fp8");
  });

  it("uses a measured peak in place of the prediction, when it is higher", () => {
    // A 12000 MB budget fits Flux at fp8 by prediction, but the measured 13000 MB does not.
    expect(tuneFor(card(12000), [FLUX]).precision).toBe("fp8");
    const measured: TuningMemory = {
      ...emptyTuningMemory(),
      measuredPeakMb: { [`${FLUX}|fp8`]: 13000 },
    };
    expect(tuneFor(card(12000), [FLUX], measured).precision).toBe("q4");
  });

  it("starts from the settings remembered after an out-of-memory step-down", () => {
    const remembered: TuningMemory = {
      ...emptyTuningMemory(),
      learned: { [FLUX]: { precision: "q4", resolutionCap: 512, batchSize: 1, exhausted: false } },
    };
    const t = tuneFor(card(24000), [FLUX], remembered);
    expect(t).toMatchObject({ precision: "q4", resolutionCap: 512, batchSize: 1, fits: true });
    expect(t.note).toMatch(/Remembered/);
  });

  it("drops a model that ran out of memory even at the lowest settings", () => {
    const failed: TuningMemory = {
      ...emptyTuningMemory(),
      learned: { [FLUX]: { precision: "q4", resolutionCap: 512, batchSize: 1, exhausted: true } },
    };
    expect(tuneFor(card(24000), [FLUX, "sd15.safetensors"], failed).model).toBe("sd15.safetensors");
  });

  it("writes the stepped-down settings for the model, so the next start uses them", () => {
    const start = tuneFor(card(24000), [FLUX]);
    const memory = rememberStepDown(emptyTuningMemory(), FLUX, stepDown(start));
    expect(memory.learned[FLUX]).toEqual({
      precision: "fp16",
      resolutionCap: 512,
      batchSize: 1,
      exhausted: false,
    });
  });

  it("marks a model exhausted when even the lowest settings ran out of memory", () => {
    const lowest: Tuning = {
      model: FLUX,
      family: "Flux",
      precision: "q4",
      resolutionCap: 512,
      batchSize: 1,
      offload: "sequential",
      tiledDecode: true,
      draftSteps: 8,
      fits: true,
      note: "",
    };
    const memory = rememberStepDown(emptyTuningMemory(), FLUX, stepDown(lowest));
    expect(memory.learned[FLUX]?.exhausted).toBe(true);
  });

  it("keeps the highest video memory measured for a model and precision", () => {
    const once = recordPeak(emptyTuningMemory(), FLUX, "fp8", 5000);
    const twice = recordPeak(once, FLUX, "fp8", 4000);
    expect(twice.measuredPeakMb[`${FLUX}|fp8`]).toBe(5000);
  });

  it("holds a job inside the resolution and batch a step-down remembered", () => {
    const learned: LearnedSettings = {
      precision: "fp16",
      resolutionCap: 512,
      batchSize: 1,
      exhausted: false,
    };
    expect(applyLearnedCaps({ width: 1024, height: 1024, count: 3 }, learned)).toEqual({
      width: 512,
      height: 512,
      count: 1,
    });
    // A portrait job keeps its shape: the longer side is capped and the shorter side scales with it.
    expect(applyLearnedCaps({ width: 768, height: 1024, count: 1 }, learned)).toEqual({
      width: 384,
      height: 512,
      count: 1,
    });
  });

  it("leaves a job alone when nothing was remembered or it is already small enough", () => {
    const job = { width: 512, height: 512, count: 2 };
    expect(applyLearnedCaps(job, undefined)).toBe(job);
    const learned: LearnedSettings = {
      precision: null,
      resolutionCap: 768,
      batchSize: 4,
      exhausted: false,
    };
    expect(applyLearnedCaps(job, learned)).toEqual(job);
  });

  it("gives every caller its own empty memory", () => {
    const mine = emptyTuningMemory();
    mine.learned[FLUX] = { precision: "q4", resolutionCap: 512, batchSize: 1, exhausted: false };
    expect(emptyTuningMemory().learned).toEqual({});
  });
});
