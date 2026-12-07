import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { ImageBenchLog } from "@iris/ledger";
import {
  createA1111Engine,
  createComfyEngine,
  createImageRegistry,
  createOpenAiImagesEngine,
  type FetchLike,
  type ImageRegistry,
} from "@iris/pool";
import { readVeniceKey } from "./venice-key.js";
import type { ImageEngine, PresetId } from "@iris/protocol";
import { classifyImagePrompt } from "@iris/router";
import {
  defaultRunner,
  probeHardware,
  readGpuUsedMb,
  type HardwareReport,
} from "./image-hardware.js";
import { createHardwareCache, refreshHardwareCache } from "./image-hardware-cache.js";
import { measureEngines, planMeasurement } from "./image-measure.js";
import { IMAGE_NOTICE_TEXT, runImagePrompt } from "./image-runner.js";
import { MODEL_NEEDS, stepDown, tierOf, tuneFor, vramBudgetMb } from "./image-tuning.js";
import { ImageStore, type ImageReceipt } from "./image-store.js";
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
export type ImageSettings = { unrestricted: boolean; markedCloud: string[]; comfyModels?: string };
const DEFAULT_SETTINGS: ImageSettings = { unrestricted: false, markedCloud: [] };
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

/** Cloud image engines backed by configured API keys (Venice, OpenAI). */
export function defaultCloudImageEngines(stateDir?: string): ImageEngine[] {
  const engines: ImageEngine[] = [];
  if (readVeniceKey(stateDir)) {
    engines.push(
      createOpenAiImagesEngine({
        id: "venice",
        baseUrl: "https://api.venice.ai/api/v1",
        model: "venice-sd35",
        pricePerImageUsd: 0.01,
        resolveKey: async () => readVeniceKey(stateDir) || null,
        userMarkedUnrestricted: true,
      }),
    );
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
  return engines;
}

export type ImageServiceDeps = {
  dir: string;
  discover?: () => Promise<ImageEngine[]>;
  /** Cloud engines come from the pool config. */
  cloudEngines?: () => ImageEngine[];
  preset?: () => Promise<PresetId>;
  /** Reads the host hardware. Defaults to the real probe. */
  probe?: () => Promise<HardwareReport>;
  /** Video memory in use on the card now, in MB. Defaults to nvidia-smi. Used to measure a run. */
  gpuUsedMb?: () => Promise<number | null>;
  now?: () => number;
  /** The model downloader. Defaults to the real one; tests inject a fake. */
  modelInstall?: ModelInstallDeps;
};

export type ImageMessage =
  | { type: "image_state" }
  | { type: "image_settings"; unrestricted: boolean }
  | {
      type: "image_generate";
      threadId: string;
      prompt: string;
      engine?: string;
      width?: number;
      height?: number;
      steps?: number;
      count?: number;
      /** The checkpoint file to use on an engine that holds several. */
      model?: string;
      /** generate (default) or upscale from a gallery image. */
      op?: "generate" | "upscale";
      /** Gallery id when op is upscale. */
      inputImageId?: string;
      scale?: 2 | 4;
    }
  | { type: "image_list"; threadId: string }
  | { type: "image_get"; id: string }
  | { type: "image_delete"; id: string }
  | { type: "image_rate"; id: string; keep: boolean }
  | { type: "image_measure"; confirm?: boolean; capUsd?: number }
  | { type: "image_stop" }
  | { type: "image_recipe_list" }
  | { type: "image_recipe_save"; name: string; steps: unknown }
  | { type: "image_recipe_remove"; id: string }
  | { type: "image_recipe_run"; recipeId: string; threadId: string; prompt: string }
  | { type: "image_models" }
  | { type: "image_models_folder"; folder: string }
  | { type: "image_install"; id: string }
  | { type: "image_install_stop" };

type Send = (reply: Record<string, unknown>) => void;

/** Everything the phone's Images tab asks of the host. control.ts only forwards messages here. */
export function createImageService(deps: ImageServiceDeps) {
  const settingsFile = path.join(deps.dir, "image-settings.json");
  const store = new ImageStore(path.join(deps.dir, "images"));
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
      const known = info.models.filter((m) => MODEL_NEEDS.families.some((f) => f.match.test(m)));
      const judged =
        vramBudgetMb(report) !== null && known.length > 0 && known.length === info.models.length;
      fits.set(e.id, e.kind === "cloud" || !judged || tuneFor(report, known, memory).fits);
    }
    return fits;
  };

  const readSettings = async (): Promise<ImageSettings> => {
    try {
      const raw = JSON.parse(await readFile(settingsFile, "utf8")) as Partial<ImageSettings>;
      return {
        unrestricted: raw.unrestricted === true,
        markedCloud: Array.isArray(raw.markedCloud) ? raw.markedCloud.map(String) : [],
        ...(typeof raw.comfyModels === "string" && raw.comfyModels
          ? { comfyModels: raw.comfyModels }
          : {}),
      };
    } catch {
      // A fresh copy: a caller that sets a field must never change the shared defaults.
      return { ...DEFAULT_SETTINGS, markedCloud: [] };
    }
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

  /** The Models sheet: the catalogue with each file's state, the folder, and the local engines that answer. */
  const modelsView = async (folder: string | null): Promise<Record<string, unknown>> => {
    const engines: Array<{ id: string; health: string; models: string[] }> = [];
    for (const e of registry.all()) {
      if (e.kind !== "local") continue;
      engines.push({ id: e.id, health: await e.health(), models: (await e.describe()).models });
    }
    const rows = await installer.states(folder);
    return {
      type: "image_models",
      folder,
      models: rows.map((row) => ({
        ...row,
        seenByEngine: engines.some((e) => e.health !== "down" && e.models.includes(row.fileName)),
      })),
      engines,
      active: installer.active(),
    };
  };

  const state = async (): Promise<Record<string, unknown>> => {
    const settings = await readSettings();
    const engines = await Promise.all(
      registry.all().map(async (e) => {
        const info = await e.describe();
        return {
          id: e.id,
          kind: e.kind,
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
      engines,
      hardware: summary,
      notice: IMAGE_NOTICE_TEXT,
    };
  };

  return {
    async handle(msg: ImageMessage, send: Send): Promise<void> {
      if (msg.type === "image_state") {
        await refresh();
        send(await state());
        return;
      }
      if (msg.type === "image_settings") {
        await mkdir(deps.dir, { recursive: true });
        const next = { ...(await readSettings()), unrestricted: msg.unrestricted === true };
        await writeFile(settingsFile, JSON.stringify(next), "utf8");
        send(await state());
        return;
      }
      if (msg.type === "image_models") {
        await refresh();
        send(await modelsView((await readSettings()).comfyModels ?? null));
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
      if (msg.type === "image_get") {
        const r = await store.read(msg.id);
        send(
          r.ok
            ? { type: "image_data", id: msg.id, base64: Buffer.from(r.bytes).toString("base64") }
            : { type: "image_error", reason: r.reason },
        );
        return;
      }
      if (msg.type === "image_delete") {
        const ok = await store.remove(msg.id);
        send(
          ok
            ? { type: "image_deleted", id: msg.id }
            : { type: "image_error", reason: "That image is no longer on this computer." },
        );
        return;
      }
      if (msg.type === "image_rate") {
        const receipt = await store.receipt(msg.id);
        if (receipt) {
          await bench.append({
            at: (deps.now ?? Date.now)(),
            engineId: receipt.engineId,
            model: receipt.model,
            category: classifyImagePrompt(receipt.prompt),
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
        const infos = await Promise.all(registry.all().map((e) => e.describe()));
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
        running = new AbortController();
        try {
          await runSavedRecipe(msg.recipeId, msg.threadId, msg.prompt, send, running.signal);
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
      await refresh();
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
        const out = await runImagePrompt({
          registry,
          store,
          bench,
          threadId: msg.threadId,
          prompt: msg.prompt,
          engine: msg.engine ?? "auto",
          mode: settings.unrestricted ? "unrestricted" : "safe",
          preset: (await deps.preset?.()) ?? "balanced",
          ...(msg.width && msg.height ? { size: { width: msg.width, height: msg.height } } : {}),
          ...(msg.steps ? { steps: msg.steps } : {}),
          ...(msg.count ? { count: msg.count } : {}),
          ...(msg.model ? { model: msg.model } : {}),
          ...(msg.op === "upscale" ? { op: "upscale" as const } : {}),
          ...(msg.inputImageId ? { inputImageId: msg.inputImageId } : {}),
          ...(msg.scale === 2 || msg.scale === 4 ? { scale: msg.scale } : {}),
          fits: (id) => fits.get(id) ?? true,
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
        send(
          out.ok
            ? {
                type: "image_done",
                receipts: out.receipts,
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
