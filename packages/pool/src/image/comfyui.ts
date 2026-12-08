import type { EngineInfo, ImageEngine, ImageJob, ImageProgress, ImageResult } from "@iris/protocol";
import { getJson, pingHealth, type FetchLike } from "./http.js";

export type ComfyOptions = {
  id: string;
  baseUrl: string;
  /** Checkpoint file to load. When absent the first one the engine lists is used. */
  checkpoint?: string;
  pollMs?: number;
  fetch?: FetchLike;
};

type HistoryEntry = {
  outputs?: Record<
    string,
    { images?: Array<{ filename: string; subfolder: string; type: string }> }
  >;
  /** ComfyUI's run status. Its messages carry an execution_error when the run failed. */
  status?: { status_str?: string; messages?: unknown[] };
};

/** The details of a run's execution_error message, as ComfyUI sends them. */
type ExecutionError = {
  node_id?: string | number;
  node_type?: string;
  exception_type?: string;
  exception_message?: string;
};

/** The longest reason kept in an error, so one long message cannot fill a phone screen. */
const REASON_CHARS = 300;

/**
 * The reason a run stopped, from ComfyUI's execution_error message: the node, the exception type and its message, on one
 * line. Null when ComfyUI sent no such message or it has no text.
 */
function executionErrorReason(entry: HistoryEntry): string | null {
  const found = (entry.status?.messages ?? []).find(
    (m): m is ["execution_error", unknown] => Array.isArray(m) && m[0] === "execution_error",
  );
  const detail = found?.[1];
  if (typeof detail !== "object" || detail === null) return null;
  const e = detail as ExecutionError;
  const message = String(e.exception_message ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!message) return null;
  const nodeId = e.node_id !== undefined ? `node ${e.node_id}` : "";
  const node = [e.node_type ?? "", nodeId ? `(${nodeId})` : ""].filter(Boolean).join(" ");
  const kind = e.exception_type ? `${e.exception_type}: ` : "";
  const text = `${node ? `${node}: ` : ""}${kind}${message}`;
  return text.length > REASON_CHARS ? `${text.slice(0, REASON_CHARS)}...` : text;
}

/**
 * Preferred default local checkpoints in benchmark quality order.
 * Avoids ComfyUI's alphabetical `[0]` pick when multiple checkpoints are installed.
 */
export const LOCAL_CHECKPOINT_PRIORITY: readonly string[] = [
  "flux2_dev_fp8mixed.safetensors",
  "flux1-krea-dev_fp8_scaled.safetensors",
  "CyberRealistic_Flux_V2.1_AIO.safetensors",
  "flux1-dev-fp8.safetensors",
  "flux1-schnell-fp8.safetensors",
  "sd3.5_large_fp8_scaled.safetensors",
  "RealVisXL_V5.0_fp16.safetensors",
  "Juggernaut-XL_v9_RunDiffusionPhoto_v2.safetensors",
  "DreamShaperXL_Turbo_v2_1.safetensors",
  "sd_xl_base_1.0.safetensors",
  "sd_xl_turbo_1.0_fp16.safetensors",
  "v1-5-pruned-emaonly.safetensors",
  "sd_turbo.safetensors",
];

/** The sampler settings a checkpoint wants. Flux/Turbo/SD3.5 each use their own optimal recipe. */
export function samplerPresetFor(checkpoint: string): {
  steps: number;
  cfg: number;
  sampler: string;
  scheduler: string;
} {
  if (/flux.*schnell/i.test(checkpoint)) {
    return { steps: 4, cfg: 1, sampler: "euler", scheduler: "simple" };
  }
  if (/flux/i.test(checkpoint)) {
    return { steps: 20, cfg: 1, sampler: "euler", scheduler: "simple" };
  }
  if (/sd3/i.test(checkpoint)) {
    return { steps: 28, cfg: 4.5, sampler: "euler", scheduler: "sgm_uniform" };
  }
  return /turbo/i.test(checkpoint)
    ? { steps: 4, cfg: 1, sampler: "euler_ancestral", scheduler: "normal" }
    : { steps: 20, cfg: 7, sampler: "euler", scheduler: "normal" };
}

/**
 * Maximum native dimension for a checkpoint. SD 1.5, SD-Turbo, and SDXL-Turbo were trained at 512x512;
 * running them at 1024x1024 causes duplicated heads and limbs.
 */
export function nativeMaxDimFor(checkpoint: string): number {
  return /(?:v1-5|sd15|sd_turbo|sd_xl_turbo|sdxl-turbo)/i.test(checkpoint) ? 512 : 1024;
}

/** Scales requested dimensions down to the checkpoint's native max dimension, rounded to multiples of 64. */
export function clampJobSize(
  width: number,
  height: number,
  checkpoint: string,
): { width: number; height: number } {
  const maxDim = nativeMaxDimFor(checkpoint);
  const top = Math.max(width, height);
  if (top <= maxDim) return { width, height };
  const scale = maxDim / top;
  const round64 = (n: number) => Math.max(64, Math.round((n * scale) / 64) * 64);
  return { width: round64(width), height: round64(height) };
}

/** True when a Flux checkpoint file is a split diffusion UNet without baked-in CLIP/VAE weights. */
export function isSplitFluxCheckpoint(checkpoint: string): boolean {
  return /(?:krea|flux2)/i.test(checkpoint) && !/aio/i.test(checkpoint);
}

/** A plain text-to-image graph, or DualCLIPLoader + VAELoader for split Flux UNet weights. */
export function txt2imgGraph(job: ImageJob, checkpoint: string): Record<string, unknown> {
  const seed = job.seed ?? Math.floor(Math.random() * 2 ** 32);
  const preset = samplerPresetFor(checkpoint);
  const size = clampJobSize(job.width, job.height, checkpoint);
  const splitFlux = isSplitFluxCheckpoint(checkpoint);
  const clipSource: [string, number] = splitFlux ? ["8", 0] : ["1", 1];
  const vaeSource: [string, number] = splitFlux ? ["9", 0] : ["1", 2];
  const graph: Record<string, unknown> = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: checkpoint } },
    "2": { class_type: "CLIPTextEncode", inputs: { text: job.prompt, clip: clipSource } },
    "3": {
      class_type: "CLIPTextEncode",
      inputs: { text: job.negativePrompt ?? "", clip: clipSource },
    },
    "4": {
      class_type: "EmptyLatentImage",
      inputs: { width: size.width, height: size.height, batch_size: job.count },
    },
    "5": {
      class_type: "KSampler",
      inputs: {
        model: ["1", 0],
        positive: ["2", 0],
        negative: ["3", 0],
        latent_image: ["4", 0],
        seed,
        steps: job.steps ?? preset.steps,
        cfg: preset.cfg,
        sampler_name: preset.sampler,
        scheduler: preset.scheduler,
        denoise: 1,
      },
    },
    "6": { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: vaeSource } },
    "7": { class_type: "SaveImage", inputs: { images: ["6", 0], filename_prefix: "iris" } },
  };
  if (splitFlux) {
    graph["8"] = {
      class_type: "DualCLIPLoader",
      inputs: {
        clip_name1: "clip_l.safetensors",
        clip_name2: "t5xxl_fp8_e4m3fn.safetensors",
        type: "flux",
      },
    };
    graph["9"] = {
      class_type: "VAELoader",
      inputs: { vae_name: "ae.safetensors" },
    };
  }
  return graph;
}

export function createComfyEngine(opts: ComfyOptions): ImageEngine {
  const f = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, "");
  const checkpoints = async (): Promise<string[]> => {
    const info = await getJson<{
      CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: [string[]] } } };
    }>(f, opts.id, `${base}/object_info/CheckpointLoaderSimple`).catch(() => ({}));
    return (
      (info as { CheckpointLoaderSimple?: { input?: { required?: { ckpt_name?: [string[]] } } } })
        .CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] ?? []
    );
  };
  /** The checkpoint the job names, or the highest-ranked installed checkpoint when absent. */
  const pickCheckpoint = async (job: ImageJob): Promise<string | undefined> => {
    const installed = await checkpoints();
    if (!job.model) {
      if (opts.checkpoint) return opts.checkpoint;
      return LOCAL_CHECKPOINT_PRIORITY.find((c) => installed.includes(c)) ?? installed[0];
    }
    if (!installed.includes(job.model)) {
      throw new Error(
        `${opts.id} does not have ${job.model}. Check that it is in ComfyUI's checkpoints folder, then try again.`,
      );
    }
    return job.model;
  };
  return {
    id: opts.id,
    kind: "local",
    async describe(): Promise<EngineInfo> {
      return {
        id: opts.id,
        kind: "local",
        models: await checkpoints(),
        ops: ["generate"],
        contentModes: ["safe", "unrestricted"],
        dialect: "tags",
        sizes: [
          { width: 512, height: 512 },
          { width: 768, height: 768 },
          { width: 1024, height: 1024 },
        ],
        pricePerImageUsd: 0,
        userMarkedUnrestricted: false,
      };
    },
    health: () => pingHealth(f, `${base}/system_stats`),
    async run(
      job: ImageJob,
      onProgress: (p: ImageProgress) => void,
      signal: AbortSignal,
    ): Promise<ImageResult> {
      const started = Date.now();
      const checkpoint = await pickCheckpoint(job);
      if (!checkpoint) throw new Error(`${opts.id} has no checkpoint installed`);
      const steps = job.steps ?? samplerPresetFor(checkpoint).steps;
      const queued = await getJson<{ prompt_id: string }>(f, opts.id, `${base}/prompt`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal,
        body: JSON.stringify({ prompt: txt2imgGraph(job, checkpoint) }),
      });
      onProgress({ step: 0, of: steps });
      const releasePromptMemory = async () => {
        await Promise.allSettled([
          f(`${base}/history`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ delete: [queued.prompt_id] }),
          }),
          f(`${base}/free`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ unload_models: false, free_memory: true }),
          }),
        ]).catch(() => undefined);
      };
      let entry: HistoryEntry | undefined;
      let images: Array<{ id: string; bytes: Uint8Array }>;
      try {
        while (!entry) {
          if (signal.aborted) {
            await f(`${base}/interrupt`, { method: "POST" }).catch(() => undefined);
            throw new Error("Image run stopped");
          }
          const history = await getJson<Record<string, HistoryEntry>>(
            f,
            opts.id,
            `${base}/history/${queued.prompt_id}`,
          );
          entry = history[queued.prompt_id];
          if (!entry) await new Promise((r) => setTimeout(r, opts.pollMs ?? 500));
        }
        const files = Object.values(entry.outputs ?? {}).flatMap((o) => o.images ?? []);
        if (files.length === 0) {
          const reason = executionErrorReason(entry);
          throw new Error(
            `${opts.id} returned no image${reason ? `. ComfyUI said: ${reason}` : ""}`,
          );
        }
        images = await Promise.all(
          files.map(async (file, i) => {
            const q = new URLSearchParams({
              filename: file.filename,
              subfolder: file.subfolder,
              type: file.type,
            });
            const res = await f(`${base}/view?${q.toString()}`, { signal });
            if (!res.ok) throw new Error(`${opts.id} answered ${res.status} for an image`);
            return {
              id: `${opts.id}-${started}-${i}`,
              bytes: new Uint8Array(await res.arrayBuffer()),
            };
          }),
        );
      } finally {
        await releasePromptMemory();
      }
      onProgress({ step: steps, of: steps });
      const size = clampJobSize(job.width, job.height, checkpoint);
      return {
        engineId: opts.id,
        model: checkpoint,
        seed: job.seed ?? null,
        width: size.width,
        height: size.height,
        steps,
        seconds: (Date.now() - started) / 1000,
        costUsd: 0,
        sentPrompt: job.prompt,
        images,
      };
    },
  };
}
