import { execFile } from "node:child_process";
import os from "node:os";

/** Runs a program and returns what it printed. Returns "" when it fails or times out. */
export type CommandRunner = (file: string, args: readonly string[]) => Promise<string>;

/** Runs a program directly, never through a shell. A missing program or a hang gives "" after a short wait. */
export const defaultRunner: CommandRunner = (file, args) =>
  new Promise((resolve) => {
    try {
      execFile(
        file,
        [...args],
        { timeout: 4_000, windowsHide: true, maxBuffer: 256 * 1024 },
        (_e, out) => resolve(String(out ?? "")),
      );
    } catch {
      resolve("");
    }
  });

export type GpuInfo = {
  vendor: "nvidia" | "amd" | "apple" | "unknown";
  name: string | null;
  /** Null means unknown. A value is never guessed. */
  vramTotalMb: number | null;
  vramFreeMb: number | null;
  /** Video memory held by programs other than the image engines, in MB. Null when unknown. NVIDIA only. */
  heldByOthersMb?: number | null;
};

export type HardwareReport = {
  gpu: GpuInfo | null;
  ramMb: number | null;
  cpuCores: number | null;
  arch: string | null;
  /** Apple silicon shares memory with the GPU, so system RAM counts as the budget. */
  unifiedMemory: boolean;
  freeDiskMb: number | null;
  probedAt: number;
};

const num = (s: string | undefined): number | null => {
  const n = Number((s ?? "").replace(/[^\d.]/g, ""));
  return s && Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

/** `nvidia-smi --query-gpu=name,memory.total,memory.free --format=csv,noheader,nounits`. Takes the largest card. */
export function parseNvidiaSmi(out: string): GpuInfo | null {
  const cards = out
    .split("\n")
    .map((l) => l.split(",").map((p) => p.trim()))
    .filter((p) => p.length >= 3 && num(p[1]) !== null)
    .map((p) => ({ name: p[0] ?? null, total: num(p[1]), free: num(p[2]) }));
  const best = cards.sort((a, b) => (b.total ?? 0) - (a.total ?? 0))[0];
  return best
    ? { vendor: "nvidia", name: best.name, vramTotalMb: best.total, vramFreeMb: best.free }
    : null;
}

/** `rocm-smi --showproductname --showmeminfo vram`. Memory lines are in bytes. */
export function parseRocmSmi(out: string): GpuInfo | null {
  const total = /VRAM Total Memory \(B\):\s*(\d+)/i.exec(out);
  const used = /VRAM Total Used Memory \(B\):\s*(\d+)/i.exec(out);
  if (!total) return null;
  const totalMb = Math.round(Number(total[1]) / 1048576);
  const freeMb = used ? totalMb - Math.round(Number(used[1]) / 1048576) : null;
  const name = /Card (?:series|model):\s*(.+)/i.exec(out)?.[1]?.trim() ?? null;
  return { vendor: "amd", name, vramTotalMb: totalMb, vramFreeMb: freeMb };
}

/** `sysctl -n hw.memsize` on macOS, in bytes. */
export function parseSysctlMemsize(out: string): number | null {
  const bytes = Number(out.trim());
  return Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes / 1048576) : null;
}

/** `rocm-smi --showmeminfo vram --json` parser for AMD hosts (INSP-14). */
export function parseRocmSmiJson(out: string): GpuInfo | null {
  try {
    const parsed = JSON.parse(out) as Record<string, Record<string, unknown>>;
    const first = Object.values(parsed)[0];
    if (!first) return null;
    const totalB = Number(first["VRAM Total Memory (B)"]);
    const usedB = Number(first["VRAM Total Used Memory (B)"]);
    if (!Number.isFinite(totalB) || totalB <= 0) return null;
    const totalMb = Math.round(totalB / 1048576);
    const freeMb = Number.isFinite(usedB)
      ? Math.max(0, totalMb - Math.round(usedB / 1048576))
      : null;
    const name = typeof first["Card series"] === "string" ? first["Card series"] : null;
    return { vendor: "amd", name, vramTotalMb: totalMb, vramFreeMb: freeMb };
  } catch {
    return null;
  }
}

/** `system_profiler SPDisplaysDataType -json` parser for Apple Silicon unified memory (INSP-14). */
export function parseAppleMetalInfo(out: string, systemRamMb: number | null): GpuInfo | null {
  try {
    const parsed = JSON.parse(out) as { SPDisplaysDataType?: Array<Record<string, unknown>> };
    const card = parsed.SPDisplaysDataType?.[0];
    if (!card) return null;
    const name = typeof card.sppci_model === "string" ? card.sppci_model : "Apple Silicon";
    return { vendor: "apple", name, vramTotalMb: systemRamMb, vramFreeMb: systemRamMb };
  } catch {
    return null;
  }
}

/** A program that has video memory on the card. usedMb is null when Windows hides its share. */
export type ComputeApp = { name: string; usedMb: number | null };

/** `nvidia-smi --query-compute-apps=process_name,used_memory --format=csv,noheader,nounits`. */
export function parseComputeApps(out: string): ComputeApp[] {
  return out
    .split("\n")
    .map((line) => line.split(",").map((part) => part.trim()))
    .filter((parts) => parts.length >= 2 && parts[0] !== "")
    .map((parts) => ({
      name: parts.slice(0, -1).join(","),
      usedMb: num(parts[parts.length - 1]),
    }));
}

/** `nvidia-smi --query-gpu=memory.total,memory.used --format=csv,noheader,nounits`. Takes the largest card, as parseNvidiaSmi does. */
export function parseMemoryUsed(out: string): number | null {
  const cards = out
    .split("\n")
    .map((line) => line.split(",").map((part) => part.trim()))
    .filter((parts) => parts.length >= 2 && num(parts[0]) !== null)
    .map((parts) => ({ total: num(parts[0]) ?? 0, used: num(parts[1]) }));
  const best = cards.sort((a, b) => b.total - a.total)[0];
  return best?.used ?? null;
}

/** Processes named like the Python image engines (A1111, ComfyUI). Their memory is not another program's. */
const IMAGE_ENGINE_PROCESS = /^python(3|w)?(\.exe)?$/i;

/**
 * Video memory in use by programs other than the image engines, in MB: what the card has in use, less the
 * engines' share. Null when it cannot be told apart, for example when Windows hides a process's memory.
 */
export function heldByOthersMb(
  totalMb: number | null,
  freeMb: number | null,
  apps: ComputeApp[],
): number | null {
  if (totalMb === null || freeMb === null) return null;
  if (apps.some((app) => app.usedMb === null)) return null;
  const engines = apps
    .filter((app) => IMAGE_ENGINE_PROCESS.test(app.name))
    .reduce((sum, app) => sum + (app.usedMb ?? 0), 0);
  return Math.max(0, totalMb - freeMb - engines);
}

/** The video memory in use on the card right now, for measuring a run. Null when unknown. */
export async function readGpuUsedMb(run: CommandRunner): Promise<number | null> {
  return parseMemoryUsed(
    await run("nvidia-smi", [
      "--query-gpu=memory.total,memory.used",
      "--format=csv,noheader,nounits",
    ]),
  );
}

export type ProbeDeps = {
  run: CommandRunner;
  platform?: NodeJS.Platform;
  now?: () => number;
  /** Free disk on the model drive, in MB. Supplied by the caller, which knows the path. */
  freeDiskMb?: () => Promise<number | null>;
  /** What the engine itself says it can use. It wins over the command-line tools. */
  engineVram?: () => Promise<{ totalMb: number; freeMb: number | null } | null>;
};

/** Reads the host's GPU, memory, CPU and disk. Every unknown stays null. Never blocks host start. */
export async function probeHardware(deps: ProbeDeps): Promise<HardwareReport> {
  const platform = deps.platform ?? process.platform;
  const cpus = os.cpus();
  let gpu: GpuInfo | null = null;
  let ramMb: number | null = Math.round(os.totalmem() / 1048576) || null;
  let unified = false;
  if (platform === "darwin") {
    const mem = parseSysctlMemsize(await deps.run("sysctl", ["-n", "hw.memsize"]));
    const arm = os.arch() === "arm64";
    if (mem) ramMb = mem;
    if (arm) {
      unified = true;
      gpu = { vendor: "apple", name: "Apple silicon", vramTotalMb: ramMb, vramFreeMb: null };
    }
  } else {
    gpu = parseNvidiaSmi(
      await deps.run("nvidia-smi", [
        "--query-gpu=name,memory.total,memory.free",
        "--format=csv,noheader,nounits",
      ]),
    );
    gpu ??= parseRocmSmi(
      await deps.run("rocm-smi", ["--showproductname", "--showmeminfo", "vram"]),
    );
  }
  const reported = await deps.engineVram?.().catch(() => null);
  if (reported) {
    gpu = {
      vendor: gpu?.vendor ?? "unknown",
      name: gpu?.name ?? null,
      vramTotalMb: reported.totalMb,
      vramFreeMb: reported.freeMb,
    };
  }
  // Another program's memory is what the card has in use, less the image engines' share. NVIDIA only.
  if (gpu?.vendor === "nvidia") {
    const apps = parseComputeApps(
      await deps.run("nvidia-smi", [
        "--query-compute-apps=process_name,used_memory",
        "--format=csv,noheader,nounits",
      ]),
    );
    gpu = { ...gpu, heldByOthersMb: heldByOthersMb(gpu.vramTotalMb, gpu.vramFreeMb, apps) };
  }
  return {
    gpu,
    ramMb,
    cpuCores: cpus.length || null,
    arch: os.arch() || null,
    unifiedMemory: unified,
    freeDiskMb: (await deps.freeDiskMb?.().catch(() => null)) ?? null,
    probedAt: (deps.now ?? Date.now)(),
  };
}
