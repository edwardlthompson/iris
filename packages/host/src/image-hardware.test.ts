import { describe, expect, it } from "vitest";
import {
  parseNvidiaSmi,
  parseRocmSmi,
  parseSysctlMemsize,
  probeHardware,
  type CommandRunner,
} from "./image-hardware.js";
import { stepDown, tierOf, tuneFor, vramBudgetMb } from "./image-tuning.js";
import type { HardwareReport } from "./image-hardware.js";

const NVIDIA = "NVIDIA GeForce RTX 4070, 12282, 10100\nNVIDIA GeForce GT 710, 2048, 2000\n";
const ROCM = [
  "Card series:          Radeon RX 7900 XT",
  "VRAM Total Memory (B): 21474836480",
  "VRAM Total Used Memory (B): 2147483648",
].join("\n");

const hw = (over: Partial<HardwareReport> = {}): HardwareReport => ({
  gpu: { vendor: "nvidia", name: "x", vramTotalMb: 12000, vramFreeMb: 12000 },
  ramMb: 32000,
  cpuCores: 8,
  arch: "x64",
  unifiedMemory: false,
  freeDiskMb: 100000,
  probedAt: 0,
  ...over,
});

describe("parsers", () => {
  it("reads the largest NVIDIA card from nvidia-smi output", () => {
    expect(parseNvidiaSmi(NVIDIA)).toEqual({
      vendor: "nvidia",
      name: "NVIDIA GeForce RTX 4070",
      vramTotalMb: 12282,
      vramFreeMb: 10100,
    });
  });
  it("reads an AMD card from rocm-smi output", () => {
    expect(parseRocmSmi(ROCM)).toEqual({
      vendor: "amd",
      name: "Radeon RX 7900 XT",
      vramTotalMb: 20480,
      vramFreeMb: 18432,
    });
  });
  it("returns null for empty or unrelated output", () => {
    expect(parseNvidiaSmi("")).toBeNull();
    expect(parseNvidiaSmi("command not found")).toBeNull();
    expect(parseRocmSmi("nothing here")).toBeNull();
    expect(parseSysctlMemsize("")).toBeNull();
  });
  it("converts sysctl bytes to MB", () => {
    expect(parseSysctlMemsize("17179869184\n")).toBe(16384);
  });
});

describe("probeHardware", () => {
  it("reads an NVIDIA card through the injected runner", async () => {
    const run: CommandRunner = async (file) => (file === "nvidia-smi" ? NVIDIA : "");
    const report = await probeHardware({ run, platform: "linux", now: () => 7 });
    expect(report.gpu?.vramTotalMb).toBe(12282);
    expect(report.probedAt).toBe(7);
  });

  it("falls back to rocm-smi when nvidia-smi gives nothing", async () => {
    const run: CommandRunner = async (file) => (file === "rocm-smi" ? ROCM : "");
    const report = await probeHardware({ run, platform: "linux" });
    expect(report.gpu?.vendor).toBe("amd");
  });

  it("reports the GPU as unknown, never guessed, when every command fails", async () => {
    const report = await probeHardware({ run: async () => "", platform: "linux" });
    expect(report.gpu).toBeNull();
    expect(report.freeDiskMb).toBeNull();
    expect(vramBudgetMb(report)).toBeNull();
    expect(tierOf(vramBudgetMb(report))).toBe("unknown");
  });

  it("lets the engine's own report win over the command-line tools", async () => {
    const run: CommandRunner = async () => NVIDIA;
    const report = await probeHardware({
      run,
      platform: "linux",
      engineVram: async () => ({ totalMb: 8000, freeMb: 5000 }),
    });
    expect(report.gpu?.vramTotalMb).toBe(8000);
    expect(report.gpu?.vramFreeMb).toBe(5000);
    expect(report.gpu?.name).toBe("NVIDIA GeForce RTX 4070");
  });

  it("survives a runner or engine report that throws", async () => {
    const report = await probeHardware({
      run: async () => "",
      platform: "linux",
      engineVram: async () => {
        throw new Error("engine down");
      },
      freeDiskMb: async () => {
        throw new Error("no disk");
      },
    });
    expect(report.gpu).toBeNull();
  });
});

describe("tiers and tuning", () => {
  it.each([
    [null, "unknown"],
    [4000, "under-6"],
    [7000, "6-8"],
    [14000, "12-16"],
    [24000, "24-plus"],
  ])("budget %s -> %s", (mb, tier) => {
    expect(tierOf(mb)).toBe(tier);
  });

  it("counts unified memory as the budget on Apple silicon", () => {
    const budget = vramBudgetMb(
      hw({
        unifiedMemory: true,
        ramMb: 32000,
        gpu: { vendor: "apple", name: null, vramTotalMb: 32000, vramFreeMb: null },
      }),
    );
    expect(budget).toBe(19200);
  });

  it("uses free VRAM when it is known", () => {
    expect(
      vramBudgetMb(
        hw({ gpu: { vendor: "nvidia", name: null, vramTotalMb: 12000, vramFreeMb: 3000 } }),
      ),
    ).toBe(3000);
  });

  it("names the best installed model that fits and picks lower precision when needed", () => {
    const t = tuneFor(
      hw({ gpu: { vendor: "nvidia", name: null, vramTotalMb: 12000, vramFreeMb: 12000 } }),
      ["sd15.safetensors", "flux1-dev.safetensors", "sdxl-base.safetensors"],
    );
    expect(t.fits).toBe(true);
    expect(t.family).toBe("Flux");
    expect(t.precision).toBe("fp8");
  });

  it("says when no installed model fits", () => {
    const t = tuneFor(
      hw({ gpu: { vendor: "nvidia", name: null, vramTotalMb: 2000, vramFreeMb: 2000 } }),
      ["flux1-dev.safetensors"],
    );
    expect(t.fits).toBe(false);
    expect(t.model).toBeNull();
    expect(t.note).toMatch(/No installed model fits/);
  });

  it("chooses no settings when VRAM is unknown", () => {
    const t = tuneFor(hw({ gpu: null }), ["sdxl.safetensors"]);
    expect(t.fits).toBe(false);
    expect(t.note).toMatch(/unknown/);
  });

  it("steps down batch, then resolution, then precision after out-of-memory", () => {
    const start = {
      ...tuneFor(
        hw({ gpu: { vendor: "nvidia", name: null, vramTotalMb: 24000, vramFreeMb: 24000 } }),
        ["flux1.safetensors"],
      ),
    };
    const a = stepDown({ ...start, batchSize: 4 });
    expect(a.batchSize).toBe(1);
    const b = stepDown({ ...a, resolutionCap: 1024 });
    expect(b.resolutionCap).toBe(768);
    const c = stepDown({ ...b, resolutionCap: 512, precision: "fp16" });
    expect(c.precision).toBe("fp8");
    const d = stepDown({ ...c, precision: "q4", resolutionCap: 512 });
    expect(d.fits).toBe(false);
  });
});
