import { spawn } from "node:child_process";
import { emitProducerEvent } from "./feed/feed-producers.js";
import { existsSync } from "node:fs";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import { cloudRemainingUsd } from "./pool-spend-day.js";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { ImageBenchLog } from "@iris/ledger";
import {
  createA1111Engine,
  createComfyEngine,
  createImageRegistry,
  createOpenAiImagesEngine,
  createVeniceImagesEngine,
  createHostedImageEngine,
  HOSTED_IMAGE_SPECS,
  samplerPresetFor,
  type FetchLike,
  type ImageRegistry,
} from "@iris/pool";
import { IMAGE_LADDER_MODELS, localCheckpointScore } from "./image-ladder.js";
import { FREE_IMAGE_MODELS } from "./image-models.js";
import { readVeniceKey } from "./venice-key.js";
import { recordCostEntry } from "./cost-ledger.js";
import {
  IMAGE_QUALITIES,
  type ImageEngine,
  type ImageQuality,
  type PresetId,
} from "@iris/protocol";
import { classifyImagePrompt, engineAllowsMode, resolveImageMode } from "@iris/router";
import {
  defaultRunner,
  probeHardware,
  readGpuUsedMb,
  type HardwareReport,
} from "./image-hardware.js";
import { createHardwareCache, refreshHardwareCache } from "./image-hardware-cache.js";
import { measureEngines, planMeasurement } from "./image-measure.js";
import { IMAGE_NOTICE_TEXT, runImagePrompt } from "./image-runner.js";
import { referenceFromPhone } from "./image-reference.js";
import { listMediaRecipients } from "./media-recipients.js";
import type { MediaRecipient } from "./media-seal.js";
import { sizeFromPhone } from "./image-size.js";
import { MODEL_NEEDS, stepDown, tierOf, tuneFor, vramBudgetMb } from "./image-tuning.js";
import { ImageStore, NO_RECIPIENT_TEXT, type ImageReceipt } from "./image-store.js";
import { createRecipeStore, parseSteps, runRecipe } from "./image-pipeline.js";
import { createModelInstaller, type ModelInstallDeps } from "./image-model-install.js";

/** True when the path names a folder on this computer. */
async function isFolder(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

/** `comfyModels` is the folder ComfyUI reads its checkpoints from, which the Models sheet installs into. */
export type ImageSettings = {
  unrestricted: boolean;
  markedCloud: string[];
  comfyModels?: string;
  /** Local checkpoint filenames deactivated by the user so auto-routing skips them. */
  disabledModels?: string[];
  /** The render quality the Media tab chose, for an engine that takes one. Absent means the engine's own default. */
  quality?: ImageQuality;
};
const DEFAULT_SETTINGS: ImageSettings = { unrestricted: false, markedCloud: [] };

/** A quality the host knows, or undefined. Used for the saved setting and for what the phone sends. */
function qualityOrUndefined(value: unknown): ImageQuality | undefined {
  return IMAGE_QUALITIES.find((q) => q === value);
}

/** The quality after a change: absent keeps it, null returns to the engine's default, and an unknown value keeps it. */
function nextQuality(current: ImageQuality | undefined, asked: unknown): ImageQuality | undefined {
  if (asked === undefined) return current;
  if (asked === null) return undefined;
  return qualityOrUndefined(asked) ?? current;
}
/** A card with less than this in use before a run is nearly idle, so the memory it reaches is mostly the run's own. */
const IDLE_CARD_MB = 2048;

/** Where the usual local engines listen. The user can add an address by hand later. */
export const LOCAL_ENGINE_PORTS = [
  { id: "a1111", port: 7860, kind: "a1111" },
  { id: "comfyui", port: 8188, kind: "comfy" },
] as const;

/** Lists the local engines that answer. Nothing is installed or started for the user. */
export async function discoverLocalEngines(f: FetchLike = fetch): Promise<ImageEngine[]> {
  const found: ImageEngine[] = [];
  for (const spec of LOCAL_ENGINE_PORTS) {
    const baseUrl = `http://127.0.0.1:${spec.port}`;
    const engine =
      spec.kind === "a1111"
        ? createA1111Engine({ id: spec.id, baseUrl, fetch: f })
        : createComfyEngine({ id: spec.id, baseUrl, fetch: f });
    if ((await engine.health()) !== "down") found.push(engine);
  }
  return found;
}

/** Cloud image engines backed by configured API keys (Venice restricted/unrestricted ladder, OpenAI). */
export function defaultCloudImageEngines(stateDir?: string): ImageEngine[] {
  const engines: ImageEngine[] = [];
  if (readVeniceKey(stateDir)) {
    const resolveKey = async () => readVeniceKey(stateDir) || null;
    for (const entry of IMAGE_LADDER_MODELS) {
      engines.push(
        createVeniceImagesEngine({
          id: entry.id,
          model: entry.model,
          pricePerImageUsd: entry.priceUsd,
          resolveKey,
          unrestricted: entry.tier === "unrestricted",
          ...(entry.qualityPricesUsd ? { qualityPricesUsd: entry.qualityPricesUsd } : {}),
        }),
      );
    }
  }
  if (process.env.OPENAI_API_KEY?.trim()) {
    engines.push(
      createOpenAiImagesEngine({
        id: "openai",
        baseUrl: "https://api.openai.com/v1",
        model: "gpt-image-1",
        pricePerImageUsd: 0.04,
        resolveKey: async () => process.env.OPENAI_API_KEY?.trim() || null,
      }),
    );
  }
  for (const spec of HOSTED_IMAGE_SPECS) {
    if (process.env[spec.envKey]?.trim()) {
      engines.push(createHostedImageEngine(spec));
    }
  }
  return engines;
}

export type ImageServiceDeps = {
  dir: string;
  discover?: () => Promise<ImageEngine[]>;
  /** Cloud engines come from the pool config. */
  cloudEngines?: () => ImageEngine[];
  /** Cloud pictures are paid spend: today's cloud total for the cap, and where each picture's cost goes. */
  cloudSpend?: {
    spentTodayUsd: () => number;
    record: (spend: { usd: number; model: string }) => void;
  };
  preset?: () => Promise<PresetId>;
  /** Reads the host hardware. Defaults to the real probe. */
  probe?: () => Promise<HardwareReport>;
  /** Video memory in use on the card now, in MB. Defaults to nvidia-smi. Used to measure a run. */
  gpuUsedMb?: () => Promise<number | null>;
  /** Unloads warm local Ollama models before a local GPU image run to avoid VRAM collisions. */
  unloadOllama?: () => Promise<void>;
  /** Releases cached ComfyUI model weights after an out-of-memory error. */
  freeComfy?: () => Promise<void>;
  /** The device keys pictures are sealed to. Defaults to the keys the phones sent (media-recipients.ts). */
  mediaRecipients?: () => Promise<MediaRecipient[]>;
  now?: () => number;
  /** The model downloader. Defaults to the real one; tests inject a fake. */
  modelInstall?: ModelInstallDeps;
};

export type ImageMessage =
  | { type: "image_state" }
  | { type: "image_settings"; unrestricted?: boolean; quality?: ImageQuality | null }
  | {
      type: "image_generate";
      threadId: string;
      prompt: string;
      engine?: string;
      /** Cloud mode (BUILD_PLAN #28): the picture runs on a cloud engine only. */
      cloudMode?: string;
      /** Today's daily cloud cap in dollars, when one is set on the phone. */
      cloudDailyCapUsd?: number;
      width?: number;
      height?: number;
      steps?: number;
      count?: number;
      /** A seed the user set. Absent keeps an inline --seed or a random seed. */
      seed?: number;
      /** What the user does not want in the image. */
      negativePrompt?: string;
      /** The checkpoint file to use on an engine that holds several. */
      model?: string;
      /** A typography picture's text engine (image-studio-pro.ts). It is used when it is set up; otherwise the usual pick applies. */
      preferEngine?: string;
      /** generate (default), img2img or style from a reference picture, or upscale from a gallery image. */
      op?: "generate" | "img2img" | "style" | "upscale" | "inpaint";
      /** Gallery id when op is img2img, style or upscale. Only a label: a kept picture is sealed, so see inputData. */
      inputImageId?: string;
      /** The picture itself, base64 PNG or JPEG, for img2img, style or upscale. The phone sends it from its own copy. */
      inputData?: string;
      /** img2img: how far the picture may change, 0 to 1. */
      strength?: number;
      scale?: 2 | 4;
    }
  /** A reference picture the user picked on the phone. data is base64 PNG or JPEG. */
  | { type: "image_reference"; threadId: string; name: string; data: string }
  | { type: "image_list"; threadId: string }
  | { type: "image_get"; id: string }
  | { type: "image_delete"; id: string }
  | { type: "image_rate"; id: string; keep: boolean }
  | { type: "image_measure"; confirm?: boolean; capUsd?: number }
  | { type: "image_stop" }
  | { type: "image_recipe_list" }
  | { type: "image_recipe_save"; name: string; steps: unknown }
  | { type: "image_recipe_remove"; id: string }
  | {
      type: "image_recipe_run";
      recipeId: string;
      threadId: string;
      prompt: string;
      /** The masks an inpaint step needs, by mask image id, as base64 PNG or JPEG. The phone sends them from its own copy. */
      masks?: Record<string, string>;
    }
  | { type: "image_models"; compatibleOnly?: boolean }
  | { type: "image_models_folder"; folder: string }
  | { type: "image_install"; id: string }
  | { type: "image_install_stop" }
  | { type: "image_model_toggle"; id: string; active: boolean }
  | { type: "image_model_delete"; id: string }
  | { type: "image_setup_local" }
  | { type: "image_comfy_reconnect" };

type Send = (reply: Record<string, unknown>) => void;

function detectComfyRoot(comfyModels?: string): string | null {
  const candidates = [
    comfyModels ? path.resolve(comfyModels, "..", "..") : "",
    "D:\\ComfyUI",
    "C:\\ComfyUI",
    path.join(homedir(), "ComfyUI"),
  ].filter(Boolean);
  return candidates.find((d) => existsSync(path.join(d, "main.py"))) ?? null;
}

function detectComfyModelsFolder(): string | null {
  const candidates = [
    "D:\\ComfyUI\\models\\checkpoints",
    "C:\\ComfyUI\\models\\checkpoints",
    path.join(homedir(), "ComfyUI", "models", "checkpoints"),
  ];
  return candidates.find((d) => existsSync(d)) ?? null;
}

function runStreamed(
  cmd: string,
  args: string[],
  cwd: string,
  onLine: (line: string) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    const push = (chunk: Buffer) => {
      for (const l of chunk.toString("utf8").split(/\r?\n/)) {
        const t = l.trim();
        if (t) onLine(t.slice(0, 140));
      }
    };
    child.stdout?.on("data", push);
    child.stderr?.on("data", push);
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited with code ${code}`)),
    );
  });
}

function ollamaBaseUrl(): string {
  const raw = (process.env.OLLAMA_HOST || "http://127.0.0.1:11434").trim().replace(/\/$/, "");
  return /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
}

/** Asks Ollama to unload any resident models so local image generators get full VRAM. Fail-soft. */
async function defaultUnloadOllama(): Promise<void> {
  const base = ollamaBaseUrl();
  try {
    const ps = await fetch(`${base}/api/ps`, { signal: AbortSignal.timeout(2500) });
    if (!ps.ok) return;
    const body = (await ps.json()) as { models?: Array<{ name?: string; model?: string }> };
    const names = (body.models ?? [])
      .map((m) => (typeof m.name === "string" && m.name ? m.name : m.model))
      .filter((n): n is string => typeof n === "string" && n.length > 0);
    await Promise.allSettled(
      names.map((model) =>
        fetch(`${base}/api/generate`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ model, prompt: "", keep_alive: 0 }),
          signal: AbortSignal.timeout(4000),
        }),
      ),
    );
  } catch {
    // Ollama may not be running; never block image generation.
  }
}

/** Unloads cached ComfyUI weights after an OOM failure so the next stepped-down run starts clean. */
async function defaultFreeComfy(): Promise<void> {
  const comfyUrl = (process.env.COMFYUI_URL || "http://127.0.0.1:8188").replace(/\/$/, "");
  try {
    await fetch(`${comfyUrl}/free`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unload_models: true, free_memory: true }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Best-effort VRAM flush only.
  }
}

let comfyBooting: Promise<boolean> | null = null;

/** Starts local ComfyUI in low-VRAM mode if installed and not yet listening on :8188. */
async function ensureLocalComfyRunning(
  comfyModels?: string,
  onProgress?: (msg: string) => void,
): Promise<boolean> {
  const probe = async () => {
    try {
      const r = await fetch("http://127.0.0.1:8188/system_stats", {
        signal: AbortSignal.timeout(1500),
      });
      return r.ok;
    } catch {
      return false;
    }
  };
  if (await probe()) return true;
  if (comfyBooting) return comfyBooting;
  comfyBooting = (async () => {
    const root = detectComfyRoot(comfyModels);
    if (!root) return false;
    onProgress?.(`Starting ComfyUI in ${root}…`);
    const basePy =
      [
        path.join(root, ".venv", "Scripts", "python.exe"),
        path.join(root, "venv", "Scripts", "python.exe"),
      ].find((p) => existsSync(p)) || "python";
    const pyw = basePy.replace(/python\.exe$/i, "pythonw.exe");
    const py = process.platform === "win32" && pyw !== basePy && existsSync(pyw) ? pyw : basePy;
    const child = spawn(
      py,
      [
        path.join(root, "main.py"),
        "--listen",
        "127.0.0.1",
        "--port",
        "8188",
        "--disable-auto-launch",
        "--disable-pinned-memory",
        "--disable-mmap",
        "--lowvram",
      ],
      { cwd: root, detached: process.platform !== "win32", windowsHide: true, stdio: "ignore" },
    );
    child.unref();
    for (let i = 0; i < 24; i += 1) {
      await new Promise((r) => setTimeout(r, 1500));
      if (await probe()) return true;
      onProgress?.(`Waiting for ComfyUI on :8188… (${Math.round((i + 1) * 1.5)}s)`);
    }
    return false;
  })().finally(() => {
    comfyBooting = null;
  });
  return comfyBooting;
}

/** Everything the phone's Images tab asks of the host. control.ts only forwards messages here. */
/**
 * The receipt a phone may see before it opens a picture: everything but the prompt, the sent prompt and the seed. The phone
 * gets the prompt only from the sealed picture, when the user opens it.
 */
export function redactReceipt(r: ImageReceipt): ImageReceipt {
  return { ...r, prompt: "", sentPrompt: "", seed: null };
}

export function createImageService(deps: ImageServiceDeps) {
  const settingsFile = path.join(deps.dir, "image-settings.json");
  const mediaRecipients = deps.mediaRecipients ?? (() => listMediaRecipients());
  const store = new ImageStore(path.join(deps.dir, "images"), { recipients: mediaRecipients });
  /** True when no paired device has a key, so a picture could not be kept. Checked before any engine is run. */
  const noDeviceToKeepFor = async (): Promise<boolean> => (await mediaRecipients()).length === 0;
  const recipes = createRecipeStore(deps.dir);
  const bench = new ImageBenchLog(deps.dir);
  const installer = createModelInstaller(deps.modelInstall);
  let registry: ImageRegistry = createImageRegistry();
  let running: AbortController | null = null;
  const cache = createHardwareCache(deps.dir);
  let hardware: HardwareReport | null = null;
  /** Video memory in use now. A failed read is unknown, and never stops a run. */
  const readUsedMb = async (): Promise<number | null> => {
    try {
      return await (deps.gpuUsedMb?.() ?? readGpuUsedMb(defaultRunner));
    } catch {
      return null;
    }
  };

  /** The probe kept in the Iris folder. A card is probed only when nothing is kept yet, and the result is kept. */
  const hw = async (): Promise<HardwareReport> => {
    hardware ??=
      (await cache.load()).report ??
      (await refreshHardwareCache(
        deps.dir,
        () => deps.probe?.() ?? probeHardware({ run: defaultRunner }),
      ));
    return hardware;
  };

  /** A local engine fits when its best model fits the video memory. Unknown memory never blocks a run. */
  const fitMap = async (): Promise<Map<string, boolean>> => {
    const report = await hw();
    const memory = (await cache.load()).memory;
    const fits = new Map<string, boolean>();
    for (const e of registry.all()) {
      const info = await e.describe();
      // Only models the tuning table knows can be ruled out. An unrecognised one is never blocked.
      const known = info.models.filter((m: string) =>
        MODEL_NEEDS.families.some((f) => f.match.test(m)),
      );
      const judged =
        vramBudgetMb(report) !== null && known.length > 0 && known.length === info.models.length;
      // ComfyUI unloads its own cached weights when a run needs the room, so its fit counts the whole card.
      const engineReport =
        e.id === "comfyui" && report.gpu
          ? { ...report, gpu: { ...report.gpu, vramFreeMb: report.gpu.vramTotalMb } }
          : report;
      fits.set(e.id, e.kind === "cloud" || !judged || tuneFor(engineReport, known, memory).fits);
    }
    return fits;
  };

  const readSettings = async (): Promise<ImageSettings> => {
    try {
      const raw = JSON.parse(await readFile(settingsFile, "utf8")) as Partial<ImageSettings>;
      const quality = qualityOrUndefined(raw.quality);
      return {
        unrestricted: raw.unrestricted === true,
        markedCloud: Array.isArray(raw.markedCloud) ? raw.markedCloud.map(String) : [],
        ...(typeof raw.comfyModels === "string" && raw.comfyModels
          ? { comfyModels: raw.comfyModels }
          : {}),
        ...(Array.isArray(raw.disabledModels)
          ? { disabledModels: raw.disabledModels.map(String) }
          : {}),
        ...(quality ? { quality } : {}),
      };
    } catch {
      // A fresh copy: a caller that sets a field must never change the shared defaults.
      return { ...DEFAULT_SETTINGS, markedCloud: [] };
    }
  };

  /**
   * Cloud mode (BUILD_PLAN #28): the cloud engine a picture runs on, or the reason none can. A named local engine is
   * refused rather than swapped, so a local picture is never shown as a cloud one.
   */
  const cloudEngineFor = (requested: string | undefined): { id: string } | { error: string } => {
    const clouds = registry
      .all()
      .filter((e: import("@iris/protocol").ImageEngine) => e.kind === "cloud");
    const first = clouds[0];
    if (!first) {
      return {
        error:
          "Cloud mode needs a cloud image engine: add a Venice or OpenAI key on this computer, or switch to Local.",
      };
    }
    if (requested === undefined || requested === "auto") return { id: first.id };
    if (clouds.some((e: import("@iris/protocol").ImageEngine) => e.id === requested))
      return { id: requested };
    return {
      error: "Cloud mode uses cloud engines only. Pick a cloud engine, or switch to Local.",
    };
  };

  const refresh = async (): Promise<void> => {
    registry = createImageRegistry();
    for (const e of [
      ...((await (deps.discover ?? discoverLocalEngines)()) ?? []),
      ...(deps.cloudEngines?.() ?? []),
    ]) {
      registry.add(e);
    }
  };

  /** The known model files on the local engines: the ones the tuning table can judge for this card. */
  const installedModels = async (): Promise<string[]> => {
    const names = new Set<string>();
    for (const e of registry.all()) {
      if (e.kind !== "local") continue;
      for (const m of (await e.describe()).models) {
        if (MODEL_NEEDS.families.some((f) => f.match.test(m))) names.add(m);
      }
    }
    return [...names];
  };

  /**
   * After an out-of-memory failure: remembers the next step down for the model this card would run, so the
   * next start begins there, and adds that step to the reason. Any other failure comes back unchanged.
   */
  const noteOom = async (
    reason: string,
    report: HardwareReport,
    installed: string[],
  ): Promise<string> => {
    if (!/out of memory/i.test(reason)) return reason;
    if (deps.freeComfy) await deps.freeComfy();
    else if (!deps.discover) await defaultFreeComfy();
    const current = tuneFor(report, installed, (await cache.load()).memory);
    if (!current.model) return reason;
    const next = stepDown(current);
    await cache.rememberStepDown(current.model, next);
    return `${reason} ${next.note}`;
  };

  /** Runs one saved recipe on a prompt and sends the receipts. The caller holds the single-run guard. */
  const runSavedRecipe = async (
    recipeId: string,
    threadId: string,
    prompt: string,
    send: Send,
    signal: AbortSignal,
    masks: ReadonlyMap<string, Uint8Array> = new Map(),
  ): Promise<void> => {
    const recipe = (await recipes.list()).find((r) => r.id === recipeId);
    if (!recipe) {
      send({
        type: "image_error",
        kind: "recipe",
        reason: "That recipe is gone. Refresh the list.",
      });
      return;
    }
    const settings = await readSettings();
    await refresh();
    const out = await runRecipe({
      recipe,
      prompt,
      mode: settings.unrestricted ? "unrestricted" : "safe",
      threadId,
      registry,
      store,
      signal,
      masks,
      ...(deps.now ? { now: deps.now } : {}),
      onStep: (index, engineId) =>
        send({ type: "image_recipe_step", index, of: recipe.steps.length, engine: engineId }),
    });
    if (!out.ok) {
      // A blocked prompt stops before any engine runs; the phone words it as "Not made".
      send({
        type: "image_error",
        kind: out.failedStep === null ? "blocked" : "recipe",
        reason: await noteOom(out.reason, await hw(), await installedModels()),
      });
      return;
    }
    const receipts = (await Promise.all(out.receiptIds.map((id) => store.receipt(id)))).filter(
      (r): r is ImageReceipt => r !== null,
    );
    send({ type: "image_recipe_done", receipts, notice: IMAGE_NOTICE_TEXT });
  };

  let compatibleOnly = true;

  /** The Models sheet: the catalogue optionally filtered to the user's GPU VRAM, sorted best-to-worst by benchmark score. */
  const modelsView = async (
    folder: string | null,
    settings?: ImageSettings,
  ): Promise<Record<string, unknown>> => {
    const activeSettings = settings ?? (await readSettings());
    const disabled = new Set(activeSettings.disabledModels ?? []);
    const engines: Array<{ id: string; health: string; models: string[] }> = [];
    for (const e of registry.all()) {
      if (e.kind !== "local") continue;
      engines.push({ id: e.id, health: await e.health(), models: (await e.describe()).models });
    }
    const report = await hw();
    const budget = vramBudgetMb(report);
    const totalVram = report.gpu?.vramTotalMb ?? null;
    const hwCapMb =
      totalVram !== null && budget !== null ? Math.max(totalVram, budget) : (totalVram ?? budget);
    const rows = await installer.states(folder);
    const ranked = rows
      .map((row) => {
        const score = row.score ?? localCheckpointScore(row.fileName);
        const compatible = hwCapMb === null || !row.minVramMb ? true : row.minVramMb <= hwCapMb;
        const compatReason = compatible
          ? null
          : `Needs ~${Math.round((row.minVramMb ?? 0) / 1024)} GB VRAM (your GPU: ${Math.round((hwCapMb ?? 0) / 1024)} GB)`;
        return {
          ...row,
          score,
          compatible,
          compatReason,
          preset: samplerPresetFor(row.fileName),
          disabled: disabled.has(row.fileName),
          seenByEngine: engines.some((e) => e.health !== "down" && e.models.includes(row.fileName)),
        };
      })
      .filter((row) => !compatibleOnly || row.compatible || row.state === "installed")
      .sort((a, b) => b.score - a.score)
      .map((row, idx) => ({ ...row, rank: idx + 1 }));
    const gpuName = report.gpu?.name || "Detected GPU";
    const hardwareNote =
      hwCapMb !== null
        ? `${gpuName} (${Math.round(hwCapMb / 1024)} GB VRAM) · ${compatibleOnly ? "showing compatible models" : "showing all models"} sorted best to worst.`
        : "Sorted best to worst by benchmark score.";
    return {
      type: "image_models",
      folder,
      compatibleOnly,
      hardwareNote,
      models: ranked,
      engines,
      active: installer.active(),
    };
  };

  const state = async (): Promise<Record<string, unknown>> => {
    const settings = await readSettings();
    const engines = await Promise.all(
      registry.all().map(async (e: import("@iris/protocol").ImageEngine) => {
        const info = await e.describe();
        return {
          id: e.id,
          kind: e.kind,
          ops: info.ops,
          health: await e.health(),
          priceUsd: info.pricePerImageUsd,
          unrestricted: info.contentModes.includes("unrestricted"),
        };
      }),
    );
    const report = await hw();
    const budget = vramBudgetMb(report);
    // One line for the phone. The details stay on the host. Another program's share is named only when large.
    const held = report.gpu?.heldByOthersMb ?? null;
    const heldNote =
      held !== null && held >= 1024
        ? ` · ${Math.round(held / 1024)} GB used by other programs`
        : "";
    const summary =
      budget === null
        ? "Video memory unknown"
        : `${Math.round(budget / 1024)} GB video memory (${tierOf(budget)})${heldNote}`;
    return {
      type: "image_state",
      unrestricted: settings.unrestricted,
      quality: settings.quality ?? null,
      engines,
      hardware: summary,
      notice: IMAGE_NOTICE_TEXT,
      censored: true,
      uncensored: settings.unrestricted,
    };
  };

  let watchdogTimer: ReturnType<typeof setInterval> | null = null;
  let lastComfyConnected: boolean | null = null;

  const probeComfyPort = async (): Promise<boolean> => {
    try {
      const comfyUrl = (process.env.COMFYUI_URL || "http://127.0.0.1:8188").replace(/\/$/, "");
      const r = await fetch(`${comfyUrl}/system_stats`, {
        signal: AbortSignal.timeout(1500),
      });
      return r.ok;
    } catch {
      return false;
    }
  };

  return {
    /** Moves pictures the earlier store kept into the sealed store. Runs once a phone has sent its device key. */
    migrateLegacy: () => store.migrateLegacy(),
    /** Auto-connects local ComfyUI on host start and runs a watchdog to reconnect if it drops. */
    startComfyWatchdog(
      onState?: (payload: Record<string, unknown>) => void,
      intervalMs = 15_000,
    ): () => void {
      if (watchdogTimer) return () => {};
      const checkAndReconnect = async () => {
        const settings = await readSettings();
        if (!detectComfyRoot(settings.comfyModels)) return;
        let up = await probeComfyPort();
        if (!up) {
          up = await ensureLocalComfyRunning(settings.comfyModels);
        }
        if (lastComfyConnected !== up) {
          lastComfyConnected = up;
          await refresh();
          if (onState) onState(await state());
        }
      };
      void checkAndReconnect();
      watchdogTimer = setInterval(() => {
        void checkAndReconnect();
      }, intervalMs);
      watchdogTimer.unref?.();
      return () => {
        if (watchdogTimer) {
          clearInterval(watchdogTimer);
          watchdogTimer = null;
        }
      };
    },
    async handle(msg: ImageMessage, send: Send): Promise<void> {
      if (msg.type === "image_comfy_reconnect") {
        const settings = await readSettings();
        await ensureLocalComfyRunning(settings.comfyModels);
        await refresh();
        lastComfyConnected = await probeComfyPort();
        send(await state());
        return;
      }
      if (msg.type === "image_state") {
        await refresh();
        send(await state());
        return;
      }
      if (msg.type === "image_settings") {
        await mkdir(deps.dir, { recursive: true });
        const current = await readSettings();
        const next: ImageSettings = {
          ...current,
          // A change carries only what it changes: a quality change keeps Unrestricted, and the reverse.
          unrestricted:
            msg.unrestricted === undefined ? current.unrestricted : msg.unrestricted === true,
        };
        const quality = nextQuality(current.quality, msg.quality);
        if (quality) next.quality = quality;
        else delete next.quality;
        await writeFile(settingsFile, JSON.stringify(next), "utf8");
        send(await state());
        return;
      }
      if (msg.type === "image_models") {
        if (typeof msg.compatibleOnly === "boolean") compatibleOnly = msg.compatibleOnly;
        await refresh();
        const current = await readSettings();
        if (!deps.discover && !current.comfyModels) {
          const detected = detectComfyModelsFolder();
          if (detected) {
            current.comfyModels = detected;
            await mkdir(deps.dir, { recursive: true });
            await writeFile(settingsFile, JSON.stringify(current), "utf8");
          }
        }
        send(await modelsView(current.comfyModels ?? null, current));
        return;
      }
      if (msg.type === "image_model_toggle") {
        const entry = FREE_IMAGE_MODELS.find((m) => m.id === msg.id);
        if (!entry) {
          send({ type: "image_error", kind: "install", reason: `Unknown model ${msg.id}.` });
          return;
        }
        const current = await readSettings();
        const set = new Set(current.disabledModels ?? []);
        if (msg.active) set.delete(entry.fileName);
        else set.add(entry.fileName);
        const next: ImageSettings = { ...current, disabledModels: [...set] };
        await mkdir(deps.dir, { recursive: true });
        await writeFile(settingsFile, JSON.stringify(next), "utf8");
        send(await modelsView(next.comfyModels ?? null, next));
        return;
      }
      if (msg.type === "image_model_delete") {
        const entry = FREE_IMAGE_MODELS.find((m) => m.id === msg.id);
        if (!entry) {
          send({ type: "image_error", kind: "install", reason: `Unknown model ${msg.id}.` });
          return;
        }
        const current = await readSettings();
        const folder = current.comfyModels ?? detectComfyModelsFolder();
        if (!folder) {
          send({
            type: "image_error",
            kind: "install",
            reason: "Set the ComfyUI models folder before deleting a checkpoint.",
          });
          return;
        }
        const target = path.join(folder, entry.fileName);
        for (const p of [target, `${target}.part`]) {
          await unlink(p).catch((err: NodeJS.ErrnoException) => {
            if (err.code !== "ENOENT") throw err;
          });
        }
        const disabledModels = (current.disabledModels ?? []).filter((f) => f !== entry.fileName);
        const next: ImageSettings = { ...current, disabledModels };
        await mkdir(deps.dir, { recursive: true });
        await writeFile(settingsFile, JSON.stringify(next), "utf8");
        await refresh();
        send(await modelsView(next.comfyModels ?? folder, next));
        return;
      }
      if (msg.type === "image_setup_local") {
        const emit = (step: string, pct: number, extra: Record<string, unknown> = {}) =>
          send({ type: "image_setup_progress", step, pct, ...extra });
        try {
          emit("Checking local ComfyUI installation…", 10);
          const current = await readSettings();
          let root = detectComfyRoot(current.comfyModels);
          if (!root) {
            const targetRoot = existsSync("D:\\") ? "D:\\ComfyUI" : path.join(homedir(), "ComfyUI");
            emit(`Installing ComfyUI into ${targetRoot}…`, 20);
            await runStreamed(
              "git",
              [
                "clone",
                "--depth",
                "1",
                "https://github.com/comfyanonymous/ComfyUI.git",
                targetRoot,
              ],
              path.dirname(targetRoot),
              (line) => emit(`git: ${line}`, 30, { log: line }),
            );
            emit("Creating Python virtual environment…", 45);
            await runStreamed("python", ["-m", "venv", ".venv"], targetRoot, (line) =>
              emit(line, 50, { log: line }),
            );
            const pyExe = path.join(targetRoot, ".venv", "Scripts", "python.exe");
            emit("Installing ComfyUI Python packages (this may take a few minutes)…", 60);
            await runStreamed(
              pyExe,
              ["-m", "pip", "install", "-r", "requirements.txt"],
              targetRoot,
              (line) => emit(`pip: ${line}`, 65, { log: line }),
            );
            root = targetRoot;
          } else {
            emit(`Found ComfyUI at ${root}`, 40, { log: `Found ${root}` });
          }
          const modelsDir = path.join(root, "models", "checkpoints");
          await mkdir(modelsDir, { recursive: true });
          current.comfyModels = modelsDir;
          await mkdir(deps.dir, { recursive: true });
          await writeFile(settingsFile, JSON.stringify(current), "utf8");
          emit(`Models folder ready: ${modelsDir}`, 55, { log: `Models folder: ${modelsDir}` });

          const up = await ensureLocalComfyRunning(modelsDir, (line) =>
            emit(line, 75, { log: line }),
          );
          if (!up) {
            emit("ComfyUI did not respond on 127.0.0.1:8188 in time.", 100, {
              done: true,
              ok: false,
            });
            return;
          }
          emit("Refreshing engines & checkpoints…", 95);
          await refresh();
          send(await state());
          send(await modelsView(modelsDir));
          emit("Local ComfyUI engine connected and ready!", 100, { done: true, ok: true });
        } catch (err) {
          emit(err instanceof Error ? err.message : String(err), 100, { done: true, ok: false });
        }
        return;
      }
      if (msg.type === "image_models_folder") {
        const folder = String(msg.folder ?? "").trim();
        if (folder && (!path.isAbsolute(folder) || !(await isFolder(folder)))) {
          send({
            type: "image_error",
            kind: "models",
            reason: `Give the full path of a folder on this computer, such as D:\\ComfyUI\\models\\checkpoints. Not found: ${folder}`,
          });
          return;
        }
        await mkdir(deps.dir, { recursive: true });
        const next = await readSettings();
        if (folder) next.comfyModels = folder;
        else delete next.comfyModels;
        await writeFile(settingsFile, JSON.stringify(next), "utf8");
        send(await modelsView(next.comfyModels ?? null));
        return;
      }
      if (msg.type === "image_install") {
        const folder = (await readSettings()).comfyModels ?? null;
        const started = await installer.start(String(msg.id ?? ""), folder, send);
        if (!started.ok) send({ type: "image_error", kind: "models", reason: started.reason });
        return;
      }
      if (msg.type === "image_install_stop") {
        installer.stop();
        return;
      }
      if (msg.type === "image_list") {
        send({
          type: "image_list",
          threadId: msg.threadId,
          receipts: await store.list(msg.threadId),
        });
        return;
      }
      if (msg.type === "image_reference") {
        // The picture is checked and stored like any gallery image, so the run can read it back by id.
        const checked = referenceFromPhone(msg.data);
        if (!checked.ok) {
          send({ type: "image_error", kind: "reference", reason: checked.reason });
          return;
        }
        if (await noDeviceToKeepFor()) {
          send({ type: "image_error", kind: "pairing", reason: NO_RECIPIENT_TEXT });
          return;
        }
        const { bytes, width, height } = checked.reference;
        const id = `img-${randomUUID().slice(0, 12)}`;
        const name = String(msg.name || "Reference picture").slice(0, 120);
        await store.save(bytes, {
          id,
          threadId: msg.threadId,
          engineId: "upload",
          model: null,
          seed: null,
          width,
          height,
          steps: null,
          seconds: 0,
          costUsd: 0,
          prompt: name,
          sentPrompt: name,
          contentMode: "safe",
          createdAt: (deps.now ?? Date.now)(),
        });
        send({ type: "image_reference_saved", id, name, width, height });
        return;
      }
      if (msg.type === "image_get") {
        // The host sends the sealed picture as it is. The phone opens it with its own key; the host cannot.
        const r = await store.readSealed(String(msg.id ?? ""));
        send(
          r.ok
            ? { type: "image_sealed", id: msg.id, envelope: r.envelope }
            : { type: "image_error", id: msg.id, reason: r.reason },
        );
        return;
      }
      if (msg.type === "image_delete") {
        try {
          const ok = await store.remove(msg.id);
          send(
            ok
              ? { type: "image_deleted", id: msg.id }
              : { type: "image_error", reason: "That image is no longer on this computer." },
          );
        } catch {
          // Overwriting failed, so the files are still there: the picture stays listed and the user can try again.
          send({
            type: "image_error",
            reason: "Could not delete that picture securely, so it is still kept. Try again.",
          });
        }
        return;
      }
      if (msg.type === "image_rate") {
        const receipt = await store.receipt(msg.id);
        if (receipt) {
          await bench.append({
            at: (deps.now ?? Date.now)(),
            engineId: receipt.engineId,
            model: receipt.model,
            category: (await store.category(msg.id)) ?? classifyImagePrompt(""),
            seconds: receipt.seconds,
            costUsd: receipt.costUsd,
            quality: msg.keep ? 1 : 0,
            source: "use",
          });
        }
        send({ type: "image_rated", id: msg.id });
        return;
      }
      if (msg.type === "image_measure") {
        await refresh();
        const infos = await Promise.all(
          registry.all().map((e: import("@iris/protocol").ImageEngine) => e.describe()),
        );
        const plan = planMeasurement(infos);
        if (!msg.confirm) {
          send({ type: "image_measure_plan", plan });
          return;
        }
        if (running) {
          send({ type: "image_error", reason: "An image is already being made. Stop it first." });
          return;
        }
        running = new AbortController();
        try {
          const out = await measureEngines({
            registry,
            bench,
            capUsd: Math.max(0, msg.capUsd ?? 0),
            signal: running.signal,
            ...(deps.now ? { now: deps.now } : {}),
            onEngine: (id) => send({ type: "image_measure_progress", engine: id }),
          });
          send({ type: "image_measure_done", ...out });
        } finally {
          running = null;
        }
        return;
      }
      if (msg.type === "image_stop") {
        running?.abort();
        return;
      }
      if (msg.type === "image_recipe_list") {
        send({ type: "image_recipe_list", recipes: await recipes.list() });
        return;
      }
      if (msg.type === "image_recipe_save") {
        const parsed = parseSteps(msg.steps);
        if (!parsed.ok) {
          send({ type: "image_error", kind: "recipe", reason: parsed.reason });
          return;
        }
        try {
          send({
            type: "image_recipe_saved",
            recipe: await recipes.save(String(msg.name ?? ""), parsed.steps),
          });
        } catch (err) {
          send({
            type: "image_error",
            kind: "recipe",
            reason: err instanceof Error ? err.message : String(err),
          });
        }
        return;
      }
      if (msg.type === "image_recipe_remove") {
        await recipes.remove(msg.id);
        send({ type: "image_recipe_removed", id: msg.id });
        return;
      }
      if (msg.type === "image_recipe_run") {
        // Checked and set before any await, so a second tap cannot start a second run.
        if (running) {
          send({ type: "image_error", reason: "An image is already being made. Stop it first." });
          return;
        }
        // The flag is taken before the first await below, so a second tap is refused while this one checks its input.
        running = new AbortController();
        const signal = running.signal;
        try {
          if (await noDeviceToKeepFor()) {
            send({ type: "image_error", kind: "pairing", reason: NO_RECIPIENT_TEXT });
            return;
          }
          const masks = new Map<string, Uint8Array>();
          for (const [maskId, data] of Object.entries(msg.masks ?? {})) {
            const checked = referenceFromPhone(data);
            if (!checked.ok) {
              send({ type: "image_error", kind: "reference", reason: checked.reason });
              return;
            }
            masks.set(maskId, checked.reference.bytes);
          }
          await runSavedRecipe(msg.recipeId, msg.threadId, msg.prompt, send, signal, masks);
        } finally {
          running = null;
        }
        return;
      }
      if (running) {
        send({ type: "image_error", reason: "An image is already being made. Stop it first." });
        return;
      }
      const settings = await readSettings();
      const mayUseLocal =
        msg.cloudMode !== "cloud" &&
        (msg.engine === "auto" ||
          !msg.engine ||
          msg.engine === "comfyui" ||
          msg.engine === "a1111");
      if (
        !deps.discover &&
        msg.cloudMode !== "cloud" &&
        (msg.engine === "auto" || !msg.engine || msg.engine === "comfyui")
      ) {
        await ensureLocalComfyRunning(settings.comfyModels);
      }
      if (mayUseLocal) {
        if (deps.unloadOllama) await deps.unloadOllama();
        else if (!deps.discover) await defaultUnloadOllama();
      }
      await refresh();
      // A typography picture (image-studio-pro.ts) asks for its text engine. That engine is used only when it is set up.
      // "auto" counts as no engine asked for, so the default service call from the agent tool can still prefer it.
      const typography = msg.preferEngine;
      const askedEngine = msg.engine === "auto" ? undefined : msg.engine;
      // The text engine is used only when it is set up. In Unrestricted mode it is used only when it is uncensored too;
      // otherwise the uncensored-first order decides.
      const typographyInfo =
        typography && !askedEngine ? await registry.get(typography)?.describe() : undefined;
      const preferred =
        typographyInfo &&
        (!settings.unrestricted || engineAllowsMode(typographyInfo, "unrestricted"))
          ? typography
          : undefined;
      const wanted = askedEngine ?? preferred;
      // Cloud mode (BUILD_PLAN #28): a picture made in Cloud mode runs on a cloud engine, or the phone is told why not.
      const pick = msg.cloudMode === "cloud" ? cloudEngineFor(wanted) : { id: wanted ?? "auto" };
      if ("error" in pick) {
        send({ type: "image_error", reason: pick.error });
        return;
      }
      // Cloud mode (BUILD_PLAN #30): once today's cloud spend has used up the cap, a cloud picture stops.
      const capLeft =
        msg.cloudMode === "cloud" && deps.cloudSpend
          ? cloudRemainingUsd(
              typeof msg.cloudDailyCapUsd === "number" ? msg.cloudDailyCapUsd : null,
              deps.cloudSpend.spentTodayUsd(),
            )
          : null;
      if (capLeft !== null && capLeft <= 0) {
        send({
          type: "image_error",
          reason:
            "Today's cloud cap is spent. Cloud pictures stop until the day resets at midnight, or switch to Local.",
        });
        return;
      }
      // Nothing is generated when the picture could not be kept: no engine runs and no money is spent.
      if (await noDeviceToKeepFor()) {
        send({ type: "image_error", kind: "pairing", reason: NO_RECIPIENT_TEXT });
        return;
      }
      // A picture the phone holds in clear, for vary, upscale and style. It is checked like a reference picture first.
      let inputBytes: Uint8Array | undefined;
      if (typeof msg.inputData === "string" && msg.inputData !== "") {
        const checked = referenceFromPhone(msg.inputData);
        if (!checked.ok) {
          send({ type: "image_error", kind: "reference", reason: checked.reason });
          return;
        }
        inputBytes = checked.reference.bytes;
      }
      running = new AbortController();
      try {
        const fits = await fitMap();
        const report = await hw();
        const installed = await installedModels();
        // The settings this card would start a run with, and the card's memory before the run.
        const tuned = tuneFor(report, installed, (await cache.load()).memory);
        const measure = report.gpu?.vendor === "nvidia";
        const baseline = measure ? await readUsedMb() : null;
        const sample = {
          pending: null as Promise<void> | null,
          peakMb: null as number | null,
          last: 0,
        };
        // Reads the card's memory during the run, at most every two seconds. It never holds up the run.
        const sampleNow = (): void => {
          const at = (deps.now ?? Date.now)();
          if (!measure || sample.pending || at - sample.last < 2000) return;
          sample.last = at;
          sample.pending = readUsedMb()
            .then((used) => {
              if (used !== null) sample.peakMb = Math.max(sample.peakMb ?? 0, used);
            })
            .finally(() => {
              sample.pending = null;
            });
        };
        const phoneSize = sizeFromPhone(msg.width, msg.height);
        const out = await runImagePrompt({
          registry,
          store,
          bench,
          threadId: msg.threadId,
          prompt: msg.prompt,
          engine: pick.id,
          // The Unrestricted switch picks the mode for every picture. Iris does not read the prompt to choose it.
          mode: resolveImageMode({ unrestrictedOn: settings.unrestricted }),
          preset: (await deps.preset?.()) ?? "balanced",
          ...(phoneSize ? { size: phoneSize } : {}),
          ...(msg.steps ? { steps: msg.steps } : {}),
          ...(settings.quality ? { quality: settings.quality } : {}),
          ...(msg.count ? { count: msg.count } : {}),
          ...(msg.seed !== undefined ? { seed: msg.seed } : {}),
          ...(msg.negativePrompt ? { negativePrompt: msg.negativePrompt } : {}),
          ...(msg.model ? { model: msg.model } : {}),
          ...(msg.op === "upscale" ||
          msg.op === "img2img" ||
          msg.op === "style" ||
          msg.op === "inpaint"
            ? { op: msg.op }
            : {}),
          ...(msg.inputImageId ? { inputImageId: msg.inputImageId } : {}),
          ...(inputBytes ? { inputBytes } : {}),
          ...(msg.op === "img2img" &&
          typeof msg.strength === "number" &&
          Number.isFinite(msg.strength)
            ? { strength: Math.min(1, Math.max(0, msg.strength)) }
            : {}),
          ...(msg.scale === 2 || msg.scale === 4 ? { scale: msg.scale } : {}),
          fits: (id) => fits.get(id) ?? true,
          disabledLocalModels: settings.disabledModels ?? [],
          learned: (await cache.load()).memory.learned,
          signal: running.signal,
          onProgress: (p) => {
            send({ type: "image_progress", step: p.step, of: p.of });
            sampleNow();
          },
          ...(deps.now ? { now: deps.now } : {}),
        });
        if (sample.pending) await sample.pending;
        // A run is measured only on a card that was nearly idle before it, so the peak is the run's own.
        if (measure && out.ok && baseline !== null && baseline < IDLE_CARD_MB) {
          const used = await readUsedMb();
          if (used !== null) sample.peakMb = Math.max(sample.peakMb ?? 0, used);
          if (sample.peakMb !== null && tuned.model && tuned.precision) {
            await cache.recordPeak(tuned.model, tuned.precision, sample.peakMb);
          }
        }
        if (out.ok) {
          // Cloud pictures are paid spend: each one counts in Cloud today and the monthly total (BUILD_PLAN #28, #30).
          if (deps.cloudSpend) {
            const cloudIds = new Set(
              registry
                .all()
                .filter((e: import("@iris/protocol").ImageEngine) => e.kind === "cloud")
                .map((e: import("@iris/protocol").ImageEngine) => e.id),
            );
            for (const r of out.receipts) {
              if (cloudIds.has(r.engineId) && r.costUsd > 0) {
                deps.cloudSpend.record({ usd: r.costUsd, model: r.engineId });
              }
            }
          }
          for (const r of out.receipts) {
            const eng = String(r.engineId || msg.engine || "image");
            const mdl = String(r.model || msg.model || "default");
            recordCostEntry({
              ts: Date.now(),
              kind: "image",
              targetId: `${eng}:${mdl}`,
              targetLabel: `${eng} · ${mdl}`,
              model: mdl,
              costUsd: Number(r.costUsd || 0),
              turns: 1,
            });
          }
        }
        if (out.ok) {
          emitProducerEvent("media.image_done", {
            actor: "image-service",
            summary: `Generated ${out.receipts.length} image(s)`,
          });
        }
        send(
          out.ok
            ? {
                type: "image_done",
                receipts: out.receipts.map(redactReceipt),
                why: out.why,
                notes: out.notes,
                notice: IMAGE_NOTICE_TEXT,
              }
            : {
                type: "image_error",
                kind: out.kind,
                reason: await noteOom(out.reason, report, installed),
              },
        );
      } finally {
        running = null;
      }
    },
  };
}
