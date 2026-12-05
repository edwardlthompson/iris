import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { HardwareReport } from "./image-hardware.js";
import type { Tuning } from "./image-tuning.js";
import { createHardwareCache, refreshHardwareCache } from "./image-hardware-cache.js";

const report = (name: string, totalMb: number): HardwareReport => ({
  gpu: { vendor: "nvidia", name, vramTotalMb: totalMb, vramFreeMb: totalMb },
  ramMb: 32000,
  cpuCores: 8,
  arch: "x64",
  unifiedMemory: false,
  freeDiskMb: 100000,
  probedAt: 1,
});

const home = () => mkdtemp(path.join(tmpdir(), "iris-hw-"));
const FLUX = "flux1-dev.safetensors";
// What a step-down reached: fp8 at 512 px, one image at a time.
const stepped: Tuning = {
  model: FLUX,
  family: "Flux",
  precision: "fp8",
  resolutionCap: 512,
  batchSize: 1,
  offload: "none",
  tiledDecode: false,
  draftSteps: 12,
  fits: true,
  note: "",
};
const learned = { precision: "fp8", resolutionCap: 512, batchSize: 1, exhausted: false };

describe("the probe cache in the Iris folder", () => {
  it("keeps the last probe and reads it back", async () => {
    const dir = await home();
    await createHardwareCache(dir).refresh(report("RTX", 12000));
    expect((await createHardwareCache(dir).load()).report).toEqual(report("RTX", 12000));
  });

  it("starts empty when there is no file yet", async () => {
    const cache = createHardwareCache(await home());
    expect(await cache.load()).toEqual({
      gpuKey: null,
      report: null,
      memory: { learned: {}, measuredPeakMb: {} },
    });
  });

  it("keeps settings learned on the same card across restarts", async () => {
    const dir = await home();
    await createHardwareCache(dir).refresh(report("RTX", 12000));
    await createHardwareCache(dir).rememberStepDown(FLUX, stepped);
    // A host start refreshes the probe. The card is the same, so the settings stay.
    await createHardwareCache(dir).refresh(report("RTX", 12000));
    expect((await createHardwareCache(dir).load()).memory.learned).toEqual({ [FLUX]: learned });
  });

  it("drops settings learned on a card that is no longer there", async () => {
    const dir = await home();
    const cache = createHardwareCache(dir);
    await cache.refresh(report("RTX", 12000));
    await cache.rememberStepDown(FLUX, stepped);
    await cache.recordPeak(FLUX, "fp8", 6000);
    await cache.refresh(report("Other card", 8000));
    const { memory } = await createHardwareCache(dir).load();
    expect(memory.learned).toEqual({});
    expect(memory.measuredPeakMb).toEqual({});
  });

  it("keeps a measured peak across restarts", async () => {
    const dir = await home();
    await createHardwareCache(dir).recordPeak(FLUX, "fp8", 6000);
    expect((await createHardwareCache(dir).load()).memory.measuredPeakMb).toEqual({
      [`${FLUX}|fp8`]: 6000,
    });
  });

  it("treats a damaged file as empty instead of failing", async () => {
    const dir = await home();
    await writeFile(path.join(dir, "image-hardware.json"), "{not json", "utf8");
    expect((await createHardwareCache(dir).load()).report).toBeNull();
  });

  it("refreshes the probe at host start, and returns what it found", async () => {
    const dir = await home();
    const found = await refreshHardwareCache(dir, async () => report("RTX", 12000));
    expect(found.gpu?.vramTotalMb).toBe(12000);
    const saved = JSON.parse(await readFile(path.join(dir, "image-hardware.json"), "utf8")) as {
      report: HardwareReport;
    };
    expect(saved.report.gpu?.name).toBe("RTX");
  });
});
