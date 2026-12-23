import type { HardwareReport } from "./image-hardware.js";

export type VramTier = "unknown" | "under-6" | "6-8" | "12-16" | "24-plus";
export type Precision = "fp16" | "fp8" | "q4";

/**
 * What each model family needs, in MB of video memory, at each precision. A new model is a data change.
 * Figures are rough working-set sizes for 1024px output, not measured here: measured runs replace them.
 */
export const MODEL_NEEDS = {
  version: 1,
  families: [
    {
      match: /flux/i,
      name: "Flux",
      needsMb: { fp16: 24000, fp8: 12000, q4: 8000 },
      nativePx: 1024,
    },
    {
      match: /sdxl|xl/i,
      name: "SDXL",
      needsMb: { fp16: 8000, fp8: 6000, q4: 4500 },
      nativePx: 1024,
    },
    { match: /sd3/i, name: "SD3", needsMb: { fp16: 12000, fp8: 8000, q4: 6000 }, nativePx: 1024 },
    {
      match: /sd.?1|v1-5|1\.5/i,
      name: "SD 1.5",
      needsMb: { fp16: 4000, fp8: 3000, q4: 2500 },
      nativePx: 512,
    },
  ],
} as const;

type Family = (typeof MODEL_NEEDS.families)[number];

/** The memory the GPU can use. Unified memory counts system RAM, and free VRAM is used when known. */
export function vramBudgetMb(hw: HardwareReport): number | null {
  if (hw.unifiedMemory) return hw.ramMb === null ? null : Math.round(hw.ramMb * 0.6);
  const gpu = hw.gpu;
  if (!gpu || gpu.vramTotalMb === null) return null;
  return gpu.vramFreeMb !== null ? Math.min(gpu.vramFreeMb, gpu.vramTotalMb) : gpu.vramTotalMb;
}

export function tierOf(budgetMb: number | null): VramTier {
  if (budgetMb === null) return "unknown";
  if (budgetMb < 6000) return "under-6";
  if (budgetMb < 10000) return "6-8";
  if (budgetMb < 20000) return "12-16";
  return "24-plus";
}

export type Tuning = {
  model: string | null;
  family: string | null;
  precision: Precision | null;
  resolutionCap: number | null;
  batchSize: number;
  offload: "none" | "model" | "sequential";
  tiledDecode: boolean;
  draftSteps: number;
  fits: boolean;
  note: string;
};

/** What an out-of-memory step-down leaves for one model on this card: where the next start should begin. */
export type LearnedSettings = {
  precision: Precision | null;
  resolutionCap: number | null;
  batchSize: number;
  /** True when even the lowest settings ran out of memory, so the model is not offered on this card. */
  exhausted: boolean;
};

/** What this card has taught the host. The probe cache clears it when the card changes. */
export type TuningMemory = {
  /** Settings to start from, per model file, after an out-of-memory step-down. */
  learned: Record<string, LearnedSettings>;
  /** The highest video memory seen during a run, in MB, keyed by "model|precision". */
  measuredPeakMb: Record<string, number>;
};

export function emptyTuningMemory(): TuningMemory {
  return { learned: {}, measuredPeakMb: {} };
}

/** Highest quality first. A lower entry needs less video memory. */
const PRECISIONS: Precision[] = ["fp16", "fp8", "q4"];

/** The memory a model needs at a precision: the measurement on this card when there is one, else the prediction. */
function needMb(model: string, fam: Family, p: Precision, memory: TuningMemory): number {
  return memory.measuredPeakMb[`${model}|${p}`] ?? fam.needsMb[p];
}

/**
 * Picks the best installed model that fits, and settings that keep it inside the memory budget.
 * A measured peak replaces the prediction for its model and precision. Settings remembered after an
 * out-of-memory step-down cap the choice, and a model that ran out even at the lowest settings is left out.
 */
export function tuneFor(
  hw: HardwareReport,
  installed: string[],
  memory: TuningMemory = emptyTuningMemory(),
): Tuning {
  const budget = vramBudgetMb(hw);
  const tier = tierOf(budget);
  const none = (note: string): Tuning => ({
    model: null,
    family: null,
    precision: null,
    resolutionCap: null,
    batchSize: 1,
    offload: "none",
    tiledDecode: false,
    draftSteps: 8,
    fits: false,
    note,
  });
  if (budget === null) return none("The video memory is unknown, so no settings were chosen.");
  const fitting = installed.flatMap((model) => {
    const fam = MODEL_NEEDS.families.find((f) => f.match.test(model));
    if (!fam || memory.learned[model]?.exhausted) return [];
    const precision = PRECISIONS.find((p) => needMb(model, fam, p, memory) <= budget);
    return precision ? [{ model, fam, precision }] : [];
  });
  // Larger families first: they need the most memory, so one that fits is the best of what fits.
  const best = fitting.sort((a, b) => b.fam.needsMb.q4 - a.fam.needsMb.q4)[0];
  if (!best) return none(`No installed model fits ${budget} MB of video memory.`);
  const spare = budget - needMb(best.model, best.fam, best.precision, memory);
  const computed = {
    resolutionCap:
      spare < 1500 || tier === "under-6" ? Math.min(768, best.fam.nativePx) : best.fam.nativePx,
    batchSize: spare > 6000 ? 4 : spare > 3000 ? 2 : 1,
  };
  const learned = memory.learned[best.model];
  // A remembered precision is a ceiling: of the two, the lower-quality one wins, and it needs less memory.
  const precision =
    learned?.precision && PRECISIONS.indexOf(learned.precision) > PRECISIONS.indexOf(best.precision)
      ? learned.precision
      : best.precision;
  const resolutionCap = learned?.resolutionCap
    ? Math.min(computed.resolutionCap, learned.resolutionCap)
    : computed.resolutionCap;
  const batchSize = learned ? Math.min(computed.batchSize, learned.batchSize) : computed.batchSize;
  const applied =
    precision !== best.precision ||
    resolutionCap !== computed.resolutionCap ||
    batchSize !== computed.batchSize;
  return {
    model: best.model,
    family: best.fam.name,
    precision,
    resolutionCap,
    batchSize,
    offload: spare < 500 ? "sequential" : spare < 2000 ? "model" : "none",
    tiledDecode: spare < 2500,
    draftSteps: tier === "under-6" ? 8 : 12,
    fits: true,
    note: `${best.fam.name} at ${precision} fits in ${budget} MB.${
      applied ? " Remembered settings from an out-of-memory step-down apply." : ""
    }`,
  };
}

/** After an out-of-memory failure, step down once: batch first, then resolution, then precision. */
export function stepDown(t: Tuning): Tuning {
  if (t.batchSize > 1) return { ...t, batchSize: 1, note: "Out of memory: batch set to 1." };
  if (t.resolutionCap && t.resolutionCap > 512) {
    return { ...t, resolutionCap: t.resolutionCap - 256, note: "Out of memory: smaller images." };
  }
  const next = t.precision === "fp16" ? "fp8" : t.precision === "fp8" ? "q4" : null;
  return next
    ? { ...t, precision: next, note: `Out of memory: ${next} precision.` }
    : { ...t, fits: false, note: "Out of memory at the lowest settings." };
}

/**
 * A job's size and count, held inside what a step-down remembered for its model. The longer side is capped to the
 * remembered resolution (rounded to multiples of 64, as the engines do), and the count to the remembered batch size.
 */
export function applyLearnedCaps(
  job: { width: number; height: number; count: number },
  learned: LearnedSettings | undefined,
): { width: number; height: number; count: number } {
  if (!learned) return job;
  const cap = learned.resolutionCap;
  const top = Math.max(job.width, job.height);
  let { width, height } = job;
  if (cap && top > cap) {
    const scale = cap / top;
    const round64 = (n: number) => Math.max(64, Math.round((n * scale) / 64) * 64);
    width = round64(job.width);
    height = round64(job.height);
  }
  return { width, height, count: Math.max(1, Math.min(job.count, learned.batchSize)) };
}

/** The settings to remember after a step-down: where the next start should begin. */
export function learnedFrom(stepped: Tuning): LearnedSettings {
  return {
    precision: stepped.precision,
    resolutionCap: stepped.resolutionCap,
    batchSize: stepped.batchSize,
    exhausted: !stepped.fits,
  };
}

/** Remembers, for one model, the settings a step-down reached. */
export function rememberStepDown(
  memory: TuningMemory,
  model: string,
  stepped: Tuning,
): TuningMemory {
  return { ...memory, learned: { ...memory.learned, [model]: learnedFrom(stepped) } };
}

/** Keeps the highest video memory seen for a model at a precision. The highest is the safe number to plan with. */
export function recordPeak(
  memory: TuningMemory,
  model: string,
  precision: Precision,
  peakMb: number,
): TuningMemory {
  const key = `${model}|${precision}`;
  const previous = memory.measuredPeakMb[key];
  return {
    ...memory,
    measuredPeakMb: {
      ...memory.measuredPeakMb,
      [key]: previous === undefined ? peakMb : Math.max(previous, peakMb),
    },
  };
}

/**
 * Translates a `Tuning` recommendation into ComfyUI CLI launch flags (E-009, #126).
 */
export function comfyLaunchFlagsForTuning(
  tuning: Pick<Tuning, "precision" | "offload" | "tiledDecode">,
): string[] {
  const flags: string[] = [];
  if (tuning.offload === "sequential") flags.push("--lowvram", "--cpu-vae");
  else if (tuning.offload === "model") flags.push("--medvram");
  else flags.push("--normalvram");
  if (tuning.precision === "fp8") flags.push("--fp8_e4m3fn-unet");
  else if (tuning.precision === "fp16") flags.push("--force-fp16");
  if (tuning.tiledDecode) flags.push("--use-split-cross-attention");
  return flags;
}
