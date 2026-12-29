import { randomUUID } from "node:crypto";
import type { ImageBenchLog } from "@iris/ledger";
import { summarizeImageBench } from "@iris/ledger";
import type { ImageRegistry } from "@iris/pool";
import { runImageJob } from "@iris/pool";
import type {
  EngineInfo,
  ImageContentMode,
  ImageJob,
  ImageProgress,
  ImageQuality,
  PresetId,
} from "@iris/protocol";
import {
  checkImagePrompt,
  classifyImagePrompt,
  gateEngines,
  rankImageEngines,
  translatePrompt,
} from "@iris/router";
import { imageLadderScore, pickBestLocalCheckpoint } from "./image-ladder.js";
import type { ImageReceipt, ImageStore } from "./image-store.js";
import { applyLearnedCaps, type LearnedSettings } from "./image-tuning.js";

/** The only text a notification or the lock screen may show for an image, in every mode. */
export const IMAGE_NOTICE_TEXT = "Image ready";

/** Said when a run needs a kept picture: the host holds none in clear, so the phone sends the picture with the request. */
export const NEEDS_PHONE_PICTURE =
  "A kept picture is sealed to your phone. Open it there and send it from there.";

export type ImageRunInput = {
  registry: ImageRegistry;
  store: ImageStore;
  bench: ImageBenchLog;
  threadId: string;
  prompt: string;
  /** "auto" or one engine id. */
  engine: string;
  mode: ImageContentMode;
  preset: PresetId;
  size?: { width: number; height: number };
  steps?: number;
  count?: number;
  /** A seed the user set. Absent means an inline --seed in the prompt, or a random seed. */
  seed?: number;
  /** What the user does not want in the image. Only tag-dialect engines take it. */
  negativePrompt?: string;
  /** A checkpoint name for an engine that holds several. Absent means the engine's own default. */
  model?: string;
  /** Render quality for an engine that takes one. Absent means the engine's own default. */
  quality?: ImageQuality;
  /** generate (default), img2img or style from a reference picture, or upscale from a stored image. */
  op?: "generate" | "img2img" | "style" | "upscale" | "inpaint";
  /** The id of the picture the request starts from. A label only: the bytes come in inputBytes. */
  inputImageId?: string;
  /**
   * The picture itself, in memory, for img2img, style and upscale. The phone sends it: a kept picture is sealed to the
   * phone, so the host has no bytes to read from its store.
   */
  inputBytes?: Uint8Array;
  /** img2img only: how far the picture may change, from 0 (keep it) to 1 (replace it). Adapters default to 0.6. */
  strength?: number;
  /** Upscale factor; adapters default to 2. */
  scale?: 2 | 4;
  signal: AbortSignal;
  onProgress: (p: ImageProgress & { engineId?: string }) => void;
  /** Spend cap and quota check per engine. Defaults to allowed. */
  quotaOk?: (engineId: string, info: EngineInfo) => boolean;
  /** Hardware fit for a local engine. Defaults to fits. */
  fits?: (engineId: string) => boolean;
  /** Local checkpoint filenames disabled by the user in Image models. */
  disabledLocalModels?: string[];
  /** Settings an out-of-memory step-down remembered, per model file. A job for that model stays inside them. */
  learned?: Record<string, LearnedSettings>;
  now?: () => number;
};

export type ImageRunOutput =
  | { ok: false; kind: "blocked"; reason: string }
  | { ok: false; kind: "no-engine"; reason: string }
  | { ok: false; kind: "failed"; reason: string }
  | {
      ok: true;
      receipts: ImageReceipt[];
      why: string;
      notes: string[];
      skipped: Array<{ id: string; reason: string }>;
    };

const sizeOf = (j: { size?: { width: number; height: number } }) =>
  j.size ?? { width: 1024, height: 1024 };

/** One prompt, start to finish. The hard-block and mode checks run here, before any engine is called. */
export async function runImagePrompt(input: ImageRunInput): Promise<ImageRunOutput> {
  const check = checkImagePrompt(input.prompt);
  if (check.blocked) return { ok: false, kind: "blocked", reason: check.reason };

  const infos = new Map<string, EngineInfo>();
  const health = new Map<string, "healthy" | "degraded" | "down">();
  for (const e of input.registry.all()) {
    infos.set(e.id, await e.describe());
    health.set(e.id, await e.health());
  }
  const op =
    input.op === "upscale" ||
    input.op === "img2img" ||
    input.op === "style" ||
    input.op === "inpaint"
      ? input.op
      : "generate";
  if ((op === "upscale" || op === "img2img" || op === "style") && !input.inputBytes) {
    return { ok: false, kind: "failed", reason: NEEDS_PHONE_PICTURE };
  }
  const allowed = gateEngines([...infos.values()], {
    mode: input.mode,
    op,
    ...(op !== "generate" ? { inputMode: input.mode } : {}),
  });
  // Unrestricted: a named engine is tried even when it lists only Safe, because the model decides what it makes.
  // The local engines behind it are the fallback. Safe keeps the gate, so a named engine that is not allowed is refused.
  const named = input.engine === "auto" ? undefined : infos.get(input.engine);
  const namedUnrestricted =
    input.mode === "unrestricted" && named && named.ops.includes(op) ? named : undefined;
  const wanted =
    input.engine === "auto"
      ? allowed
      : namedUnrestricted
        ? [
            namedUnrestricted,
            ...allowed.filter((e) => e.kind === "local" && e.id !== namedUnrestricted.id),
          ]
        : allowed.filter((e) => e.id === input.engine);
  if (wanted.length === 0) {
    const named = input.engine === "auto" ? "Any engine" : `Engine ${input.engine}`;
    return {
      ok: false,
      kind: "no-engine",
      reason:
        input.engine !== "auto" && infos.has(input.engine)
          ? `${named} is not available${op === "generate" ? "" : ` for ${op}`} in ${input.mode} mode.`
          : `${named} is not available. Start an image engine on this computer or add a cloud key.`,
    };
  }

  const disabledLocal = input.disabledLocalModels ?? [];
  const allLocalDisabled = (info: EngineInfo): boolean =>
    info.kind === "local" &&
    !input.model &&
    info.models.length > 0 &&
    !pickBestLocalCheckpoint(info.models, disabledLocal);
  const category = classifyImagePrompt(input.prompt);
  const rows = summarizeImageBench(await input.bench.read());
  const ranked = rankImageEngines({
    category,
    preset: input.preset,
    summaries: rows,
    candidates: wanted.map((e) => ({
      id: e.id,
      health: health.get(e.id) ?? "down",
      quotaOk: input.quotaOk?.(e.id, e) ?? true,
      fitsHardware: e.kind === "cloud" || ((input.fits?.(e.id) ?? true) && !allLocalDisabled(e)),
      priceUsd: e.pricePerImageUsd,
    })),
  });
  const order = ranked.order.map((o: { id: string }) => o.id);
  if (input.engine === "auto" && order.length > 1) {
    const measuredIds = new Set(
      rows.filter((r) => r.n > 0 || r.qualityN > 0).map((r) => r.engineId),
    );
    const rankPos = new Map(order.map((id, i) => [id, i]));
    order.sort((a: string, b: string) => {
      if (input.mode === "unrestricted") {
        const aLocal = infos.get(a)?.kind === "local" ? 1 : 0;
        const bLocal = infos.get(b)?.kind === "local" ? 1 : 0;
        // Uncensored cloud engines first; the local model last, as the fallback when they refuse or fail.
        if (aLocal !== bLocal) return aLocal - bLocal;
      }
      // Preserve measured benchmark / user rating rank when either engine has real data (E-006).
      if (measuredIds.has(a) || measuredIds.has(b)) {
        return (rankPos.get(a) ?? 0) - (rankPos.get(b) ?? 0);
      }
      return imageLadderScore(b) - imageLadderScore(a);
    });
  }
  // A named engine in Unrestricted mode is tried first; the local engines follow in ranked order.
  if (namedUnrestricted && order.includes(namedUnrestricted.id)) {
    order.splice(order.indexOf(namedUnrestricted.id), 1);
    order.unshift(namedUnrestricted.id);
  }
  if (order.length === 0) {
    const why = ranked.skipped
      .map((s: { id: string; reason: string }) => `${s.id} ${s.reason}`)
      .join("; ");
    return { ok: false, kind: "no-engine", reason: `No engine can run this now: ${why}.` };
  }

  let picture: { image: Uint8Array } | undefined;
  if (op !== "generate") {
    if (!input.inputBytes) return { ok: false, kind: "failed", reason: NEEDS_PHONE_PICTURE };
    picture = { image: input.inputBytes };
  }

  const notes = new Map<string, string[]>();
  const job: ImageJob = {
    prompt: input.prompt,
    ...sizeOf(input),
    ...(input.steps ? { steps: input.steps } : {}),
    ...(input.model ? { model: input.model } : {}),
    ...(input.quality ? { quality: input.quality } : {}),
    count: input.count ?? 1,
    op,
    contentMode: input.mode,
    ...(input.inputImageId ? { inputImageId: input.inputImageId } : {}),
    ...(input.scale ? { scale: input.scale } : {}),
    ...(op === "img2img" && input.strength !== undefined ? { strength: input.strength } : {}),
  };
  const jobFor = (id: string, j: ImageJob): ImageJob => {
    const info = infos.get(id)!;
    const t = translatePrompt(input.prompt, {
      dialect: info.dialect,
      supportsNegative: info.dialect === "tags",
      sizes: info.sizes,
      requested: { width: j.width, height: j.height },
    });
    const wantedNegative = input.negativePrompt?.trim() || undefined;
    const negativeOk = info.dialect === "tags";
    const negative = wantedNegative && negativeOk ? wantedNegative : t.negativePrompt;
    const seed = input.seed ?? t.seed;
    notes.set(id, [
      ...t.notes,
      ...(wantedNegative && !negativeOk ? ["Negative prompt is not used by this engine."] : []),
    ]);
    const chosenModel =
      !j.model && info.kind === "local" && info.models.length > 0
        ? pickBestLocalCheckpoint(info.models, disabledLocal)
        : j.model;
    const capped = applyLearnedCaps(
      { width: t.size.width, height: t.size.height, count: j.count },
      chosenModel ? input.learned?.[chosenModel] : undefined,
    );
    return {
      ...j,
      ...(chosenModel ? { model: chosenModel } : {}),
      prompt: t.prompt,
      ...(negative ? { negativePrompt: negative } : {}),
      ...capped,
      ...(seed !== undefined ? { seed } : {}),
    };
  };

  let out;
  try {
    out = await runImageJob({
      registry: input.registry,
      order,
      job,
      jobFor,
      ...(picture ? { input: picture } : {}),
      signal: input.signal,
      // Safe: a model's refusal is its answer and final. Unrestricted: a refusal moves on to the local model.
      stopOnRefusal: input.mode === "safe",
      onProgress: (p: import("@iris/protocol").ImageProgress) => input.onProgress(p),
    });
  } catch (err) {
    return { ok: false, kind: "failed", reason: err instanceof Error ? err.message : String(err) };
  }

  const now = (input.now ?? Date.now)();
  const receipts: ImageReceipt[] = [];
  for (const img of out.result.images) {
    const receipt: ImageReceipt = {
      id: `img-${randomUUID().slice(0, 12)}`,
      threadId: input.threadId,
      engineId: out.result.engineId,
      model: out.result.model,
      seed: out.result.seed,
      width: out.result.width,
      height: out.result.height,
      steps: out.result.steps,
      seconds: out.result.seconds,
      costUsd: out.result.costUsd,
      prompt: input.prompt,
      sentPrompt: out.result.sentPrompt,
      contentMode: input.mode,
      createdAt: now,
    };
    await input.store.save(img.bytes, receipt);
    receipts.push(receipt);
  }
  // Unrestricted images are not logged with their prompt anywhere; the ledger row carries timing and cost only.
  const perImage = out.result.images.length || 1;
  await input.bench.append({
    at: now,
    engineId: out.result.engineId,
    model: out.result.model,
    category,
    seconds: out.result.seconds / perImage,
    costUsd: out.result.costUsd / perImage,
    quality: null,
    source: "use",
    preset: input.preset,
  });
  const pick = ranked.order.find((o: { id: string }) => o.id === out.result.engineId);
  return {
    ok: true,
    receipts,
    why:
      input.engine === "auto"
        ? (pick?.why ?? `${out.result.engineId} ran this.`)
        : `You chose ${out.result.engineId}.`,
    notes: notes.get(out.result.engineId) ?? [],
    skipped: out.skipped,
  };
}
