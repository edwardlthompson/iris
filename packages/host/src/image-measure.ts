import type { ImageBenchLog } from "@iris/ledger";
import { runImageJob, type ImageRegistry } from "@iris/pool";
import type { EngineInfo, ImageCategory, ImageJob } from "@iris/protocol";
import { gateEngines, translatePrompt } from "@iris/router";

/** The fixed benchmark prompts. Safe content only, one per category, so every engine is measured the same way. */
export const BENCH_PROMPTS: Array<{ category: ImageCategory; prompt: string }> = [
  { category: "photo", prompt: "a photo of a lighthouse on a rocky coast at sunrise, 35mm" },
  { category: "illustration", prompt: "watercolor illustration of a fox in a snowy forest" },
  { category: "logo-vector", prompt: "flat vector logo of a coffee cup, two colors" },
];

export type MeasurePlan = {
  engines: Array<{ id: string; kind: "local" | "cloud"; images: number; costUsd: number | null }>;
  totalCostUsd: number;
  /** True when a cloud engine has no known price, so the total is a floor. */
  priceUnknown: boolean;
};

/** What a measurement would cost, shown before anything runs. Local engines are free. */
export function planMeasurement(infos: EngineInfo[]): MeasurePlan {
  const engines = infos
    .filter((i) => gateEngines([i], { mode: "safe", op: "generate" }).length > 0)
    .map((i) => ({
      id: i.id,
      kind: i.kind,
      images: BENCH_PROMPTS.length,
      costUsd: i.pricePerImageUsd === null ? null : i.pricePerImageUsd * BENCH_PROMPTS.length,
    }));
  return {
    engines,
    totalCostUsd: engines.reduce((a, e) => a + (e.costUsd ?? 0), 0),
    priceUnknown: engines.some((e) => e.kind === "cloud" && e.costUsd === null),
  };
}

export type MeasureInput = {
  registry: ImageRegistry;
  bench: ImageBenchLog;
  /** The most the user agreed to spend on this run. A cloud engine that would pass it is skipped. */
  capUsd: number;
  signal: AbortSignal;
  now?: () => number;
  onEngine?: (id: string) => void;
};

export type MeasureResult = {
  measured: Array<{ id: string; images: number }>;
  skipped: Array<{ id: string; reason: string }>;
  spentUsd: number;
};

/** Runs the fixed Safe prompts on each engine, one at a time, and writes one ledger row per image. */
export async function measureEngines(input: MeasureInput): Promise<MeasureResult> {
  const result: MeasureResult = { measured: [], skipped: [], spentUsd: 0 };
  for (const engine of input.registry.all()) {
    if (input.signal.aborted) break;
    const info = await engine.describe();
    if (gateEngines([info], { mode: "safe", op: "generate" }).length === 0) continue;
    const cost = (info.pricePerImageUsd ?? 0) * BENCH_PROMPTS.length;
    if (
      info.kind === "cloud" &&
      (info.pricePerImageUsd === null || result.spentUsd + cost > input.capUsd)
    ) {
      result.skipped.push({ id: engine.id, reason: "over the spend cap or price unknown" });
      continue;
    }
    input.onEngine?.(engine.id);
    let done = 0;
    for (const { category, prompt } of BENCH_PROMPTS) {
      const t = translatePrompt(prompt, {
        dialect: info.dialect,
        supportsNegative: info.dialect === "tags",
        sizes: info.sizes,
      });
      const job: ImageJob = {
        prompt: t.prompt,
        width: t.size.width,
        height: t.size.height,
        count: 1,
        op: "generate",
        contentMode: "safe",
      };
      try {
        const out = await runImageJob({
          registry: input.registry,
          order: [engine.id],
          job,
          onProgress: () => undefined,
          signal: input.signal,
        });
        await input.bench.append({
          at: (input.now ?? Date.now)(),
          engineId: engine.id,
          model: out.result.model,
          category,
          seconds: out.result.seconds,
          costUsd: out.result.costUsd,
          quality: null,
          source: "benchmark",
        });
        result.spentUsd += out.result.costUsd;
        done += 1;
      } catch (err) {
        result.skipped.push({
          id: engine.id,
          reason: err instanceof Error ? err.message : String(err),
        });
        break;
      }
    }
    if (done > 0) result.measured.push({ id: engine.id, images: done });
  }
  return result;
}
