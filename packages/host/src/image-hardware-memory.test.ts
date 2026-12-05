import { describe, expect, it } from "vitest";
import {
  heldByOthersMb,
  parseComputeApps,
  parseMemoryUsed,
  probeHardware,
  readGpuUsedMb,
  type CommandRunner,
} from "./image-hardware.js";

describe("video memory held by other programs", () => {
  it("reads each compute process's name and memory in MB", () => {
    expect(parseComputeApps("python.exe, 4096\nchrome.exe, 512\n")).toEqual([
      { name: "python.exe", usedMb: 4096 },
      { name: "chrome.exe", usedMb: 512 },
    ]);
  });

  it("keeps a process whose memory Windows hides, as unknown", () => {
    expect(parseComputeApps("python.exe, [N/A]\n")).toEqual([{ name: "python.exe", usedMb: null }]);
  });

  it("ignores the line nvidia-smi prints when nothing is running", () => {
    expect(parseComputeApps("No running processes found\n")).toEqual([]);
  });

  it("reads the memory in use on the largest card", () => {
    expect(parseMemoryUsed("2048, 500\n12282, 3000\n")).toBe(3000);
    expect(parseMemoryUsed("")).toBeNull();
    expect(parseMemoryUsed("command not found")).toBeNull();
  });

  it("counts the memory of programs other than the image engines", () => {
    // 8000 MB is in use of 12000. 6000 belongs to the Python image engine, so 2000 is other programs.
    expect(
      heldByOthersMb(12000, 4000, [
        { name: "python.exe", usedMb: 6000 },
        { name: "other.exe", usedMb: 1000 },
      ]),
    ).toBe(2000);
  });

  it("reports unknown, never a guess, when a process's memory is hidden", () => {
    expect(heldByOthersMb(12000, 4000, [{ name: "python.exe", usedMb: null }])).toBeNull();
  });

  it("reports unknown when free memory is unknown", () => {
    expect(heldByOthersMb(12000, null, [])).toBeNull();
  });

  it("never reports a negative amount when the numbers disagree", () => {
    expect(heldByOthersMb(12000, 4000, [{ name: "python.exe", usedMb: 9000 }])).toBe(0);
  });

  it("probeHardware reports other programs' memory on an NVIDIA card", async () => {
    const run: CommandRunner = async (file, args) => {
      if (file !== "nvidia-smi") return "";
      if (args.some((a) => a.startsWith("--query-compute-apps"))) return "chrome.exe, 3000\n";
      return "NVIDIA GeForce RTX 4070, 12000, 5000\n";
    };
    const report = await probeHardware({ run, platform: "linux" });
    expect(report.gpu?.heldByOthersMb).toBe(7000);
  });

  it("reads the video memory in use, for measuring a run", async () => {
    const run: CommandRunner = async (file, args) =>
      file === "nvidia-smi" && args.some((a) => a.startsWith("--query-gpu=memory.total"))
        ? "12000, 3000\n"
        : "";
    expect(await readGpuUsedMb(run)).toBe(3000);
  });
});
