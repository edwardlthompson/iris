import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { HardwareReport } from "./image-hardware.js";
import {
  emptyTuningMemory,
  recordPeak,
  rememberStepDown,
  type Precision,
  type Tuning,
  type TuningMemory,
} from "./image-tuning.js";

/** The last probe, the card it describes, and what this card has taught the host. */
export type HardwareCache = {
  gpuKey: string | null;
  report: HardwareReport | null;
  memory: TuningMemory;
};

/** Names the card. When its name or size changes, the settings learned on the old card are dropped. */
export function gpuKeyOf(report: HardwareReport): string | null {
  const gpu = report.gpu;
  return gpu && gpu.vramTotalMb !== null
    ? `${gpu.vendor}|${gpu.name ?? ""}|${gpu.vramTotalMb}`
    : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

/** Reads the learned settings and peaks, keeping only entries of the right shape. A damaged entry is dropped. */
function readMemory(raw: unknown): TuningMemory {
  const memory = emptyTuningMemory();
  if (!isRecord(raw)) return memory;
  if (isRecord(raw.learned)) {
    for (const [model, v] of Object.entries(raw.learned)) {
      if (!isRecord(v)) continue;
      const p = v.precision;
      memory.learned[model] = {
        precision: p === "fp16" || p === "fp8" || p === "q4" ? p : null,
        resolutionCap: typeof v.resolutionCap === "number" ? v.resolutionCap : null,
        batchSize: typeof v.batchSize === "number" && v.batchSize >= 1 ? v.batchSize : 1,
        exhausted: v.exhausted === true,
      };
    }
  }
  if (isRecord(raw.measuredPeakMb)) {
    for (const [key, v] of Object.entries(raw.measuredPeakMb)) {
      if (typeof v === "number" && v > 0) memory.measuredPeakMb[key] = v;
    }
  }
  return memory;
}

const empty = (): HardwareCache => ({ gpuKey: null, report: null, memory: emptyTuningMemory() });

/**
 * The probe cache in the image folder, as one small JSON file. Writes go to a temporary file first, so a crash
 * cannot leave half a file. A damaged or missing file reads as empty; it never stops the host.
 */
export function createHardwareCache(dir: string) {
  const file = path.join(dir, "image-hardware.json");

  const load = async (): Promise<HardwareCache> => {
    try {
      const raw = JSON.parse(await readFile(file, "utf8")) as unknown;
      if (!isRecord(raw)) return empty();
      return {
        gpuKey: typeof raw.gpuKey === "string" ? raw.gpuKey : null,
        report:
          isRecord(raw.report) && "probedAt" in raw.report
            ? (raw.report as unknown as HardwareReport)
            : null,
        memory: readMemory(raw.memory),
      };
    } catch {
      return empty();
    }
  };

  /** A cache that cannot be written only makes the next start slower, so a failed write never stops a run. */
  const save = async (cache: HardwareCache): Promise<void> => {
    try {
      await mkdir(dir, { recursive: true });
      const tmp = `${file}.${randomUUID()}.tmp`;
      await writeFile(tmp, JSON.stringify(cache), "utf8");
      await rename(tmp, file);
    } catch {
      // Written again at the next probe, run or step-down.
    }
  };

  return {
    load,

    /** Stores a fresh probe. Settings learned on a different card are dropped, and the same card keeps them. */
    async refresh(report: HardwareReport): Promise<HardwareCache> {
      const previous = await load();
      const gpuKey = gpuKeyOf(report);
      const next: HardwareCache = {
        gpuKey,
        report,
        memory: gpuKey === previous.gpuKey ? previous.memory : emptyTuningMemory(),
      };
      await save(next);
      return next;
    },

    /** Remembers the settings a step-down reached for a model, so the next start begins there. */
    async rememberStepDown(model: string, stepped: Tuning): Promise<void> {
      const current = await load();
      await save({ ...current, memory: rememberStepDown(current.memory, model, stepped) });
    },

    /** Remembers the video memory a run used for a model at a precision. */
    async recordPeak(model: string, precision: Precision, peakMb: number): Promise<void> {
      const current = await load();
      await save({ ...current, memory: recordPeak(current.memory, model, precision, peakMb) });
    },
  };
}

/**
 * Runs the probe and stores the result. The host calls this at start-up, in the background, so start-up
 * never waits on it. The image service reads the stored result when the Images tab asks.
 */
export async function refreshHardwareCache(
  dir: string,
  probe: () => Promise<HardwareReport>,
): Promise<HardwareReport> {
  const report = await probe();
  await createHardwareCache(dir).refresh(report);
  return report;
}
