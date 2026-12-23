import type {
  EngineHealth,
  ImageEngine,
  ImageJob,
  ImageProgress,
  ImageResult,
  ImageRunInput,
} from "@iris/protocol";
import { isImageRefusal } from "./refusal.js";

export type ImageRegistry = {
  add(engine: ImageEngine): void;
  get(id: string): ImageEngine | undefined;
  all(): ImageEngine[];
  /** Runs fn after earlier jobs on the same local engine finish. Cloud engines run in parallel. */
  queued<T>(engine: ImageEngine, fn: () => Promise<T>): Promise<T>;
};

export function createImageRegistry(): ImageRegistry {
  const engines = new Map<string, ImageEngine>();
  const tails = new Map<string, Promise<unknown>>();
  return {
    add: (e) => void engines.set(e.id, e),
    get: (id) => engines.get(id),
    all: () => [...engines.values()],
    queued: (engine, fn) => {
      if (engine.kind !== "local") return fn();
      const run = (tails.get(engine.id) ?? Promise.resolve()).then(fn, fn);
      tails.set(
        engine.id,
        run.catch(() => undefined),
      );
      return run;
    },
  };
}

export type PoolStrategy = "first-healthy" | "cheapest" | "fastest" | "spread";
export type PoolInfoRow = { id: string; price: number | null; seconds: number | null };

const byNullsLast = (a: number | null, b: number | null): number =>
  a === null ? (b === null ? 0 : 1) : b === null ? -1 : a - b;

/** Orders a pool's engines for one run. Down engines are dropped; spread keeps the configured order. */
export function orderPool(
  strategy: PoolStrategy,
  ids: string[],
  rows: PoolInfoRow[],
  health: Record<string, EngineHealth>,
): string[] {
  const live = ids.filter((id) => health[id] !== "down");
  const row = (id: string) => rows.find((r) => r.id === id);
  if (strategy === "cheapest") {
    return [...live].sort((a, b) => byNullsLast(row(a)?.price ?? null, row(b)?.price ?? null));
  }
  if (strategy === "fastest") {
    return [...live].sort((a, b) => byNullsLast(row(a)?.seconds ?? null, row(b)?.seconds ?? null));
  }
  return live;
}

/** Splits a batch of images across engines as evenly as possible. Engines that get none are left out. */
export function splitBatch(count: number, ids: string[]): Array<{ id: string; count: number }> {
  if (ids.length === 0) return [];
  return ids
    .map((id, i) => ({
      id,
      count: Math.floor(count / ids.length) + (i < count % ids.length ? 1 : 0),
    }))
    .filter((s) => s.count > 0);
}

export type RunImageJobInput = {
  registry: ImageRegistry;
  /** Engines to try, best first. The caller has already applied the content-mode gate. */
  order: string[];
  job: ImageJob;
  /** The picture (and mask) an img2img, inpaint or upscale run works on. Never sent over the wire. */
  input?: ImageRunInput;
  /** Rewrites the job for one engine (the dialect translator). Defaults to the same job for all. */
  jobFor?: (engineId: string, job: ImageJob) => ImageJob;
  onProgress: (p: ImageProgress) => void;
  signal: AbortSignal;
  /**
   * True in Safe mode: a model's refusal is its final answer, so no other engine is asked. False in Unrestricted mode:
   * a refusal moves on, and the local model makes the picture. A technical failure always moves on.
   */
  stopOnRefusal?: boolean;
};

export type RunImageJobOutput = {
  result: ImageResult;
  tried: string[];
  skipped: Array<{ id: string; reason: string }>;
};

const reasonOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Runs the job on the first engine that works, moving down the list on a failure, as text legs do on a quota stop. */
export async function runImageJob(input: RunImageJobInput): Promise<RunImageJobOutput> {
  const skipped: Array<{ id: string; reason: string }> = [];
  const tried: string[] = [];
  for (const id of input.order) {
    if (input.signal.aborted) throw new Error("Image run stopped");
    const engine = input.registry.get(id);
    if (!engine) {
      skipped.push({ id, reason: "engine not found" });
      continue;
    }
    if ((await engine.health()) === "down") {
      skipped.push({ id, reason: "engine is down" });
      continue;
    }
    tried.push(id);
    try {
      const result = await input.registry.queued(engine, () =>
        engine.run(
          input.jobFor ? input.jobFor(id, input.job) : input.job,
          input.onProgress,
          input.signal,
          input.input,
        ),
      );
      return { result, tried, skipped };
    } catch (err) {
      if (input.signal.aborted) throw new Error("Image run stopped");
      if (input.stopOnRefusal && isImageRefusal(err)) throw err;
      skipped.push({ id, reason: reasonOf(err) });
    }
  }
  const why = skipped.map((s) => `${s.id}: ${s.reason}`).join("; ") || "no engine available";
  throw new Error(`No image engine could run this: ${why}`);
}
