import { randomUUID } from "node:crypto";
import type {
  EngineInfo,
  ImageEngine,
  ImageJob,
  ImageProgress,
  ImageResult,
  ImageRunInput,
} from "@iris/protocol";
import { getJson, pingHealth, type FetchLike } from "./http.js";

/** The live feed a run reads from ComfyUI. Node's global WebSocket has this shape; tests pass a fake. */
export type ComfySocket = {
  binaryType: string;
  onopen: ((ev?: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
  onclose: ((ev?: unknown) => void) | null;
  close(): void;
};

/** Opens a live feed at a URL. */
export type ComfySocketFactory = (url: string) => ComfySocket;

export type ComfyOptions = {
  id: string;
  baseUrl: string;
  /** Checkpoint file to load. When absent the first one the engine lists is used. */
  checkpoint?: string;
  fetch?: FetchLike;
  /** Opens the live feed a run reads its pictures from. Defaults to Node's WebSocket. */
  webSocket?: ComfySocketFactory;
};

/**
 * The node that delivers each picture. SaveImageWebsocket, a custom node in ComfyUI's custom_nodes folder, sends the
 * full-size PNG over the run's live feed and writes nothing to ComfyUI's output or temp folder. SaveImage and
 * PreviewImage both write the picture to disk first, so no graph may end in either.
 */
export const OUTPUT_NODE = "7";

/** ComfyUI's binary event for a preview image, which is how it sends a picture (event 1). */
const PICTURE_EVENT = 1;
/** The format code ComfyUI writes before a PNG picture. */
const FORMAT_PNG = 2;
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const STOPPED = "Image run stopped";

type HistoryEntry = {
  outputs?: Record<
    string,
    { images?: Array<{ filename: string; subfolder: string; type: string }> }
  >;
  /** ComfyUI's run status. Its messages carry an execution_error when the run failed. */
  status?: { status_str?: string; messages?: unknown[] };
};

/** The details of an execution_error message, as ComfyUI sends them. */
type ExecutionError = {
  node_id?: string | number;
  node_type?: string;
  exception_type?: string;
  exception_message?: string;
};

/** The longest reason kept in an error, so one long message cannot fill a phone screen. */
const REASON_CHARS = 300;

/**
 * The reason a run stopped, from ComfyUI's execution_error details: the node, the exception type and its message, on one
 * line. Null when the details carry no message.
 */
function formatExecutionError(detail: unknown): string | null {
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

/** The reason a history entry records for a failed run. Null when ComfyUI sent no such message. */
function executionErrorReason(entry: HistoryEntry): string | null {
  const found = (entry.status?.messages ?? []).find(
    (m): m is ["execution_error", unknown] => Array.isArray(m) && m[0] === "execution_error",
  );
  return formatExecutionError(found?.[1]);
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
  let modelRef: [string, number] = ["1", 0];
  let clipRef: [string, number] = clipSource;
  const graph: Record<string, unknown> = {
    "1": { class_type: "CheckpointLoaderSimple", inputs: { ckpt_name: checkpoint } },
  };
  // Chain real ComfyUI LoraLoader nodes when job.loras are supplied (E-024).
  if (Array.isArray(job.loras) && job.loras.length) {
    job.loras.slice(0, 8).forEach((lora, idx) => {
      const nodeId = `20${idx}`;
      graph[nodeId] = {
        class_type: "LoraLoader",
        inputs: {
          model: modelRef,
          clip: clipRef,
          lora_name: lora.name,
          strength_model: lora.weight,
          strength_clip: lora.weight,
        },
      };
      modelRef = [nodeId, 0];
      clipRef = [nodeId, 1];
    });
  }
  // Insert seamless circular-padding node when requested (E-013).
  if (job.seamlessTile) {
    graph["210"] = {
      class_type: "SeamlessTile",
      inputs: { model: modelRef, tiling: "enable", copy_model: "Make a copy" },
    };
    modelRef = ["210", 0];
  }
  graph["2"] = { class_type: "CLIPTextEncode", inputs: { text: job.prompt, clip: clipRef } };
  graph["3"] = {
    class_type: "CLIPTextEncode",
    inputs: { text: job.negativePrompt ?? "", clip: clipRef },
  };
  graph["4"] = {
    class_type: "EmptyLatentImage",
    inputs: { width: size.width, height: size.height, batch_size: job.count },
  };
  graph["5"] = {
    class_type: "KSampler",
    inputs: {
      model: modelRef,
      positive: ["2", 0],
      negative: ["3", 0],
      latent_image: ["4", 0],
      seed,
      steps: job.steps ?? preset.steps,
      cfg: job.cfg ?? preset.cfg,
      sampler_name: job.sampler ?? preset.sampler,
      scheduler: job.scheduler ?? preset.scheduler,
      denoise: 1,
    },
  };
  graph["6"] = { class_type: "VAEDecode", inputs: { samples: ["5", 0], vae: vaeSource } };
  // SaveImageWebsocket sends the picture over the run's live feed and writes nothing to ComfyUI's output or temp folder,
  // so a finished picture is never a plain file there (media is kept sealed, see media-seal.ts).
  graph[OUTPUT_NODE] = { class_type: "SaveImageWebsocket", inputs: { images: ["6", 0] } };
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

/** The denoise strength an img2img run uses when the job names none. Matches the A1111 default. */
export const IMG2IMG_DEFAULT_STRENGTH = 0.6;

/**
 * The txt2img graph with its empty latent replaced by the reference picture: LoadImage (the file the adapter
 * uploaded), ImageScale to the asked size, VAEEncode into the latent, and KSampler denoising by the strength.
 */
export function img2imgGraph(
  job: ImageJob,
  checkpoint: string,
  pictureName: string,
): Record<string, unknown> {
  const graph = txt2imgGraph(job, checkpoint) as Record<
    string,
    { class_type: string; inputs: Record<string, unknown> }
  >;
  const size = clampJobSize(job.width, job.height, checkpoint);
  const vae = graph["6"]?.inputs.vae;
  graph["4"] = { class_type: "LoadImage", inputs: { image: pictureName } };
  graph["10"] = {
    class_type: "ImageScale",
    inputs: {
      image: ["4", 0],
      upscale_method: "lanczos",
      width: size.width,
      height: size.height,
      crop: "disabled",
    },
  };
  graph["11"] = { class_type: "VAEEncode", inputs: { pixels: ["10", 0], vae } };
  graph["5"]!.inputs.latent_image = ["11", 0];
  graph["5"]!.inputs.denoise = job.strength ?? IMG2IMG_DEFAULT_STRENGTH;
  return graph;
}

/** The style-reference files the Flux pass needs, under the names the Flux Redux model ships with. Both must be installed. */
export const FLUX_STYLE_MODEL = "flux1-redux-dev.safetensors";
export const FLUX_CLIP_VISION = "sigclip_vision_patch14_384.safetensors";

/** The style-reference files an engine found in ComfyUI's folders, by name. */
export type StyleFiles = { styleModel: string; clipVision: string };

/** The shape ComfyUI's object_info gives a loader node: its inputs, and the file names listed for each. */
type NodeListing = { input?: { required?: Record<string, [string[]] | undefined> } };

/** True for a Flux checkpoint: the family the Flux style-reference model is trained for. */
export function isFluxCheckpoint(checkpoint: string): boolean {
  return /flux/i.test(checkpoint);
}

/** The best installed Flux checkpoint, in the order the other checkpoints are ranked. Undefined when none is Flux. */
export function bestFluxCheckpoint(installed: readonly string[]): string | undefined {
  return (
    LOCAL_CHECKPOINT_PRIORITY.find((c) => installed.includes(c) && isFluxCheckpoint(c)) ??
    installed.find(isFluxCheckpoint)
  );
}

/**
 * The txt2img graph with a style reference in its positive prompt: LoadImage of the picture, CLIP-vision encode of it,
 * and StyleModelApply, which passes the picture's look on to KSampler. The prompt still sets the content and the latent
 * is still empty, so the picture steers the look rather than replacing the image as img2img does.
 */
export function styleGraph(
  job: ImageJob,
  checkpoint: string,
  pictureName: string,
  files: StyleFiles,
): Record<string, unknown> {
  const graph = txt2imgGraph(job, checkpoint) as Record<
    string,
    { class_type: string; inputs: Record<string, unknown> }
  >;
  graph["12"] = { class_type: "LoadImage", inputs: { image: pictureName } };
  graph["13"] = { class_type: "CLIPVisionLoader", inputs: { clip_name: files.clipVision } };
  graph["14"] = {
    class_type: "CLIPVisionEncode",
    inputs: { clip_vision: ["13", 0], image: ["12", 0], crop: "none" },
  };
  graph["15"] = {
    class_type: "StyleModelLoader",
    inputs: { style_model_name: files.styleModel },
  };
  graph["16"] = {
    class_type: "StyleModelApply",
    inputs: {
      conditioning: ["2", 0],
      style_model: ["15", 0],
      clip_vision_output: ["14", 0],
      strength: 1,
      strength_type: "multiply",
    },
  };
  graph["5"]!.inputs.positive = ["16", 0];
  return graph;
}

/** The bytes of a binary frame, or null when the data is not binary. */
function frameBytes(data: unknown): Uint8Array | null {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data))
    return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  return null;
}

/**
 * The picture in one binary frame of ComfyUI's live feed, or null when the frame is some other message. A picture frame
 * is a 4-byte event (1: a preview image), a 4-byte format code (1 for JPEG, 2 for PNG), then the picture's bytes.
 */
export function pictureFromFrame(data: unknown): { format: number; bytes: Uint8Array } | null {
  const bytes = frameBytes(data);
  if (!bytes || bytes.byteLength < 8) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== PICTURE_EVENT) return null;
  return { format: view.getUint32(4), bytes: bytes.subarray(8) };
}

/** True when the bytes start with the PNG signature. */
function hasPngSignature(bytes: Uint8Array): boolean {
  return bytes.length >= PNG_SIGNATURE.length && PNG_SIGNATURE.every((b, i) => bytes[i] === b);
}

/** Node's own WebSocket client, which a live feed uses unless a run is given another. */
const nodeSocket: ComfySocketFactory = (url) => {
  const Client = (globalThis as unknown as { WebSocket?: new (url: string) => ComfySocket })
    .WebSocket;
  if (!Client)
    throw new Error("This Node has no WebSocket client, so Iris cannot read ComfyUI's live feed.");
  return new Client(url);
};

const noStep = (): void => undefined;

/**
 * One run's live feed. It is opened before the prompt is queued, so no message is missed, and it reads only what ComfyUI
 * sends to this run's client id: the sampler's progress, which node is running, and the pictures the output node sends.
 * It settles once: when the prompt finishes, when ComfyUI reports an error, or when the run is stopped or the feed drops.
 */
class LiveFeed {
  /** The pictures the output node has sent, in order. */
  readonly pictures: Uint8Array[] = [];
  /** Resolves when the prompt finishes; rejects with the reason it did not. */
  readonly finished: Promise<void>;
  private resolveFinished!: () => void;
  private rejectFinished!: (error: Error) => void;
  private settled = false;
  private node: string | null = null;
  private readonly socket: ComfySocket;
  private readonly engineId: string;
  private readonly onStep: (step: number, of: number) => void;

  constructor(socket: ComfySocket, engineId: string, onStep: (step: number, of: number) => void) {
    this.socket = socket;
    this.engineId = engineId;
    this.onStep = onStep;
    this.finished = new Promise<void>((resolve, reject) => {
      this.resolveFinished = resolve;
      this.rejectFinished = reject;
    });
    // A run that fails before anyone waits on it must not raise an unhandled rejection.
    this.finished.catch(() => undefined);
    socket.onmessage = (ev) => this.receive(ev.data);
    socket.onerror = () => this.fail(new Error(`${engineId} lost its live feed.`));
    socket.onclose = () =>
      this.fail(new Error(`${engineId} closed its live feed before the run finished.`));
  }

  /** The run was stopped by the caller. */
  stop(): void {
    this.fail(new Error(STOPPED));
  }

  /** Closes the socket. Its close event does nothing once the run has settled. */
  close(): void {
    try {
      this.socket.close();
    } catch {
      // A socket that is already gone needs no closing.
    }
  }

  private complete(): void {
    if (this.settled) return;
    this.settled = true;
    this.resolveFinished();
  }

  private fail(error: Error): void {
    if (this.settled) return;
    this.settled = true;
    this.rejectFinished(error);
  }

  private receive(data: unknown): void {
    if (this.settled) return;
    if (typeof data === "string") this.receiveMessage(data);
    else this.receiveFrame(data);
  }

  private receiveMessage(text: string): void {
    let message: { type?: string; data?: Record<string, unknown> };
    try {
      message = JSON.parse(text) as typeof message;
    } catch {
      return;
    }
    const data = message.data ?? {};
    switch (message.type) {
      case "progress":
        // The output node's own progress is not a sampler step, so it is not reported.
        if (
          this.node !== OUTPUT_NODE &&
          typeof data.value === "number" &&
          typeof data.max === "number"
        ) {
          this.onStep(data.value, data.max);
        }
        return;
      case "executing":
        // A null node means the whole prompt has finished.
        if (data.node === null) this.complete();
        else if (typeof data.node === "string") this.node = data.node;
        return;
      case "execution_success":
        this.complete();
        return;
      case "execution_error": {
        const reason = formatExecutionError(data);
        this.fail(
          new Error(
            `${this.engineId} returned no image${reason ? `. ComfyUI said: ${reason}` : ""}`,
          ),
        );
        return;
      }
      case "execution_interrupted":
        this.fail(new Error(`${this.engineId} stopped the run before it finished.`));
        return;
      default:
        return;
    }
  }

  private receiveFrame(data: unknown): void {
    // Only the output node's frames are pictures. Sampler previews, if ComfyUI is set to send them, arrive while another node runs.
    if (this.node !== OUTPUT_NODE) return;
    const picture = pictureFromFrame(data);
    if (!picture) return;
    if (picture.format !== FORMAT_PNG || !hasPngSignature(picture.bytes)) {
      this.fail(new Error(`${this.engineId} sent a picture in a format Iris does not take.`));
      return;
    }
    this.pictures.push(new Uint8Array(picture.bytes));
  }
}

/** Opens a run's live feed. Resolves once ComfyUI accepts the connection; rejects if it never does. */
function openLiveFeed(
  factory: ComfySocketFactory,
  url: string,
  engineId: string,
  onStep: (step: number, of: number) => void,
): Promise<LiveFeed> {
  return new Promise<LiveFeed>((resolve, reject) => {
    let socket: ComfySocket;
    try {
      socket = factory(url);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    const ws: ComfySocket = socket;
    const refused = () => reject(new Error(`Could not open ${engineId}'s live feed.`));
    ws.binaryType = "arraybuffer";
    ws.onopen = () => resolve(new LiveFeed(ws, engineId, onStep));
    ws.onerror = refused;
    ws.onclose = refused;
  });
}

/** ComfyUI's live feed for one client: its websocket, addressed by the client id the prompt names. */
function liveFeedUrl(base: string, clientId: string): string {
  return `${base.replace(/^http/, "ws")}/ws?clientId=${encodeURIComponent(clientId)}`;
}

/** The reason a finished run without pictures records, from its history entry. Null when there is none. */
async function historyReason(
  f: FetchLike,
  engineId: string,
  base: string,
  promptId: string,
): Promise<string | null> {
  const history = await getJson<Record<string, HistoryEntry>>(
    f,
    engineId,
    `${base}/history/${promptId}`,
  ).catch((): Record<string, HistoryEntry> => ({}));
  const entry = history[promptId];
  return entry ? executionErrorReason(entry) : null;
}

/** Deletes the prompt's history entry and frees ComfyUI's memory after a run. Failures are ignored. */
async function releasePromptMemory(f: FetchLike, base: string, promptId: string): Promise<void> {
  await Promise.allSettled([
    f(`${base}/history`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ delete: [promptId] }),
    }),
    f(`${base}/free`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unload_models: false, free_memory: true }),
    }),
  ]);
}

export type QueueOptions = {
  /** The engine's name, which the error messages use. */
  id: string;
  baseUrl: string;
  /** The graph to queue, keyed by node id. Its output node must be OUTPUT_NODE. */
  graph: Record<string, unknown>;
  fetch?: FetchLike;
  /** Opens the live feed. Defaults to Node's WebSocket. */
  webSocket?: ComfySocketFactory | undefined;
  /** Reports each sampler step reached, and the steps in all. */
  onStep?: (step: number, of: number) => void;
  /** Stops the run: ComfyUI is told to interrupt the prompt and the call rejects. */
  signal?: AbortSignal;
};

/**
 * Queues a graph on ComfyUI and returns the pictures its output node sends. The live feed opens before the prompt is
 * queued, so no message is missed, and the pictures come over that feed, never from ComfyUI's folders. The prompt's
 * history entry and ComfyUI's memory are released afterwards.
 */
export async function queueGraphPictures(opts: QueueOptions): Promise<Uint8Array[]> {
  const f = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, "");
  const signal = opts.signal ?? new AbortController().signal;
  const clientId = randomUUID();
  let promptId: string | undefined;
  let feed: LiveFeed | undefined;
  const interrupt = () => f(`${base}/interrupt`, { method: "POST" }).catch(() => undefined);
  const onAbort = () => {
    if (promptId !== undefined) void interrupt();
    feed?.stop();
  };
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    if (signal.aborted) throw new Error(STOPPED);
    feed = await openLiveFeed(
      opts.webSocket ?? nodeSocket,
      liveFeedUrl(base, clientId),
      opts.id,
      opts.onStep ?? noStep,
    );
    if (signal.aborted) throw new Error(STOPPED);
    const queued = await getJson<{ prompt_id: string }>(f, opts.id, `${base}/prompt`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal,
      body: JSON.stringify({ prompt: opts.graph, client_id: clientId }),
    });
    promptId = queued.prompt_id;
    if (signal.aborted) {
      // The stop arrived while the prompt was being queued, so ComfyUI is told to stop it here.
      await interrupt();
      throw new Error(STOPPED);
    }
    await feed.finished;
    if (feed.pictures.length > 0) return feed.pictures;
    const reason = await historyReason(f, opts.id, base, promptId);
    throw new Error(`${opts.id} returned no image${reason ? `. ComfyUI said: ${reason}` : ""}`);
  } finally {
    signal.removeEventListener("abort", onAbort);
    feed?.close();
    if (promptId !== undefined) await releasePromptMemory(f, base, promptId);
  }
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
  /** Puts the reference picture in ComfyUI's input folder and returns the name LoadImage needs. */
  const uploadPicture = async (
    bytes: Uint8Array,
    signal: AbortSignal,
    started: number,
  ): Promise<string> => {
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array(bytes)]), `iris-ref-${started}.png`);
    form.append("overwrite", "true");
    const res = await f(`${base}/upload/image`, { method: "POST", body: form, signal });
    if (!res.ok)
      throw new Error(`${opts.id} would not take the reference picture (${res.status}).`);
    const body = (await res.json()) as { name?: string };
    if (!body.name) throw new Error(`${opts.id} did not name the reference picture.`);
    return body.name;
  };
  /** The file names a loader node lists for one input. None when ComfyUI does not answer for that node. */
  const listedFiles = async (node: string, input: string): Promise<string[]> => {
    const info = await getJson<Record<string, NodeListing | undefined>>(
      f,
      opts.id,
      `${base}/object_info/${node}`,
    ).catch((): Record<string, NodeListing | undefined> => ({}));
    return info[node]?.input?.required?.[input]?.[0] ?? [];
  };
  /** The style-reference model and CLIP-vision file the Flux style pass needs, or null when either is missing. */
  const styleFiles = async (): Promise<StyleFiles | null> => {
    const [styles, clips] = await Promise.all([
      listedFiles("StyleModelLoader", "style_model_name"),
      listedFiles("CLIPVisionLoader", "clip_name"),
    ]);
    return styles.includes(FLUX_STYLE_MODEL) && clips.includes(FLUX_CLIP_VISION)
      ? { styleModel: FLUX_STYLE_MODEL, clipVision: FLUX_CLIP_VISION }
      : null;
  };
  /**
   * The checkpoint the job names, or the highest-ranked installed checkpoint when absent. A style pass takes a
   * Flux checkpoint only, because the style model is trained for Flux.
   */
  const pickCheckpoint = async (job: ImageJob): Promise<string | undefined> => {
    const installed = await checkpoints();
    if (!job.model) {
      if (job.op === "style") {
        const flux =
          opts.checkpoint && isFluxCheckpoint(opts.checkpoint)
            ? opts.checkpoint
            : bestFluxCheckpoint(installed);
        if (!flux) {
          throw new Error(
            `${opts.id} has no Flux checkpoint installed, which style reference needs.`,
          );
        }
        return flux;
      }
      if (opts.checkpoint) return opts.checkpoint;
      return LOCAL_CHECKPOINT_PRIORITY.find((c) => installed.includes(c)) ?? installed[0];
    }
    if (!installed.includes(job.model)) {
      throw new Error(
        `${opts.id} does not have ${job.model}. Check that it is in ComfyUI's checkpoints folder, then try again.`,
      );
    }
    if (job.op === "style" && !isFluxCheckpoint(job.model)) {
      throw new Error(
        `${opts.id} needs a Flux checkpoint for style reference. ${job.model} is not one.`,
      );
    }
    return job.model;
  };
  /** Refuses before anything is uploaded or queued when ComfyUI lacks the node that keeps pictures off the disk. */
  const requireOutputNode = async (): Promise<void> => {
    const res = await f(`${base}/object_info/SaveImageWebsocket`);
    const listing = res.ok ? ((await res.json()) as Record<string, unknown>) : {};
    if (!("SaveImageWebsocket" in listing)) {
      throw new Error(
        `${opts.id} has no SaveImageWebsocket node, so Iris will not run a picture through a node that writes it to disk. Install websocket_image_save.py in ComfyUI's custom_nodes folder, restart ComfyUI, then try again.`,
      );
    }
  };
  return {
    id: opts.id,
    kind: "local",
    async describe(): Promise<EngineInfo> {
      const installed = await checkpoints();
      const styleReady = installed.some(isFluxCheckpoint) && (await styleFiles()) !== null;
      return {
        id: opts.id,
        kind: "local",
        models: installed,
        ops: ["generate", "img2img", ...(styleReady ? (["style"] as const) : [])],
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
      input?: ImageRunInput,
    ): Promise<ImageResult> {
      const started = Date.now();
      if (job.op === "img2img" && !input?.image) {
        throw new Error(`${opts.id} needs an input image for img2img.`);
      }
      if (job.op === "style" && !input?.image) {
        throw new Error(`${opts.id} needs an input image for style.`);
      }
      const checkpoint = await pickCheckpoint(job);
      if (!checkpoint) throw new Error(`${opts.id} has no checkpoint installed`);
      await requireOutputNode();
      const usedSeed = job.seed ?? Math.floor(Math.random() * 2 ** 32);
      const seededJob: ImageJob = { ...job, seed: usedSeed };
      const steps = seededJob.steps ?? samplerPresetFor(checkpoint).steps;
      let graph: Record<string, unknown>;
      if (seededJob.op === "img2img" && input?.image) {
        graph = img2imgGraph(
          seededJob,
          checkpoint,
          await uploadPicture(input.image, signal, started),
        );
      } else if (seededJob.op === "style" && input?.image) {
        // Check the style files before uploading the picture, so a refusal leaves nothing behind in ComfyUI.
        const files = await styleFiles();
        if (!files) {
          throw new Error(
            `${opts.id} has no style model for style reference. Put ${FLUX_STYLE_MODEL} and ${FLUX_CLIP_VISION} in ComfyUI's style_models and clip_vision folders, then try again.`,
          );
        }
        graph = styleGraph(
          seededJob,
          checkpoint,
          await uploadPicture(input.image, signal, started),
          files,
        );
      } else {
        graph = txt2imgGraph(seededJob, checkpoint);
      }
      onProgress({ step: 0, of: steps });
      const pictures = await queueGraphPictures({
        id: opts.id,
        baseUrl: base,
        graph,
        fetch: f,
        webSocket: opts.webSocket,
        onStep: (step, of) => onProgress({ step, of }),
        signal,
      });
      onProgress({ step: steps, of: steps });
      const size = clampJobSize(job.width, job.height, checkpoint);
      return {
        engineId: opts.id,
        model: checkpoint,
        seed: usedSeed,
        width: size.width,
        height: size.height,
        steps,
        seconds: (Date.now() - started) / 1000,
        costUsd: 0,
        sentPrompt: job.prompt,
        images: pictures.map((bytes, i) => ({ id: `${opts.id}-${started}-${i}`, bytes })),
      };
    },
  };
}
