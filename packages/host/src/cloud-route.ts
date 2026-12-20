/**
 * Cloud mode routing (BUILD_PLAN #29 and #31). In Cloud mode a prompt goes to a cloud path: a pool model served by an
 * API that is not a local runtime. CLI legs run on this PC, so they are never cloud paths.
 *
 * A chat's first prompt picks its path with chooseCloudPath (AA score, capability, remaining budget). The chat then
 * stays on that path until the mode changes, and no other cloud path is swapped in by itself (acceptance criterion 5).
 * A locked path that cannot take a prompt stops that prompt and says why. The route is locked too: one model, no
 * rungs, no failover. Everything here is pure except CloudChatPaths, which is kept in memory.
 */
import type { AaRoutingCategory } from "./benchmark-ladder.js";
import { filterLocalModels } from "./bot-multimodel.js";
import type { AaScores } from "./aa-order.js";
import { aaPriceOf } from "./aa-tier.js";
import {
  chooseCloudPath,
  cloudCapsOf,
  type CloudCandidate,
  type CloudCapability,
} from "./cloud-rank.js";
import type { LadderModel } from "./model-ladder.js";
import { familyOf } from "./prompt-shape/family.js";
import { shapePrompt } from "./prompt-shape/shape.js";
import type { PromptRoute } from "./route-prompt.js";

const CODING_CATEGORIES: ReadonlySet<AaRoutingCategory> = new Set<AaRoutingCategory>([
  "aa_coding_agent",
  "aa_terminal_bench",
  "aa_frontiercode",
]);

/** True for the code categories. A prompt in one of them needs a coding path (cloud coding runs it on a repo). */
export function isCodingCategory(category: AaRoutingCategory | undefined): boolean {
  return category !== undefined && CODING_CATEGORIES.has(category);
}

/** The capability a prompt needs from its cloud path: coding for the code categories, chat for the rest. */
export function cloudNeedFor(category: AaRoutingCategory | undefined): CloudCapability {
  return isCodingCategory(category) ? "coding" : "chat";
}

/** A cloud path is a pool model whose API is not a local runtime (Ollama, LM Studio). CLI legs are not. */
export function isCloudPath(m: LadderModel): boolean {
  return m.leg === "pool" && filterLocalModels([m.id]).length === 0;
}

export type CloudRouteInput = {
  /** The inventory of models, with each model's funded quota and tier. */
  models: readonly LadderModel[];
  category: AaRoutingCategory | undefined;
  /** The AA ladder for the prompt's category. Undefined when there is none. */
  scores: AaScores | undefined;
  /** Dollars left for cloud spend today, or null when no cap is set. */
  remainingUsd: number | null;
  /** A model the user picked by hand. Honoured only when it is a cloud path. */
  manualId?: string | undefined;
  /** The cloud path this chat is locked to, if it has one (see CloudChatPaths). */
  lockedId?: string | undefined;
  /** Output price in USD per million tokens. Defaults to the AA price table. */
  priceOf?: (m: LadderModel) => number | undefined;
};

export type CloudPick = { model: LadderModel; reason: string };

/** What happens to one prompt: it runs on a cloud path, or it stops with the reason no path can take it. */
export type CloudChoice = { ok: true; pick: CloudPick } | { ok: false; note: string };

const NONE_NOTE =
  "Cloud mode: no cloud path can take this prompt. None is funded, or today's cloud cap is spent.";
const CAP_NOTE = "Cloud mode: today's cloud cap is spent, so no cloud path can take this prompt.";

/** The cloud path for one prompt, or null when none can run. A spent budget gives none, so no cloud call starts. */
export function pickCloudPath(input: CloudRouteInput): CloudPick | null {
  if (input.remainingUsd !== null && input.remainingUsd <= 0) return null;
  const paths = new Map<string, LadderModel>();
  for (const m of input.models) if (isCloudPath(m) && m.remainingPct > 0) paths.set(m.id, m);
  const hand = input.manualId ? paths.get(input.manualId) : undefined;
  if (hand) return { model: hand, reason: `Picked by hand (${hand.label})` };
  const priceOf = input.priceOf ?? aaPriceOf;
  const candidates: CloudCandidate[] = [...paths.values()].map((m) => ({
    id: m.id,
    label: m.label,
    caps: cloudCapsOf(m),
    costOutPerM: priceOf(m) ?? null,
  }));
  const choice = chooseCloudPath({
    candidates,
    need: cloudNeedFor(input.category),
    scores: input.scores,
    remainingUsd: input.remainingUsd,
  });
  const model = choice ? paths.get(choice.candidate.id) : undefined;
  return model && choice ? { model, reason: choice.reason } : null;
}

/** Why a locked path cannot take this prompt, or null when it can. */
function refusalFor(model: LadderModel, input: CloudRouteInput): string | null {
  if (model.remainingPct <= 0) return "it has no quota left";
  const need = cloudNeedFor(input.category);
  if (!cloudCapsOf(model).includes(need)) return `it cannot do ${need} work`;
  const price = (input.priceOf ?? aaPriceOf)(model);
  if (input.remainingUsd !== null && typeof price === "number" && price > input.remainingUsd) {
    return "it costs more than today's cloud budget left";
  }
  return null;
}

/**
 * The choice for one prompt. A spent budget gives no path. A hand-picked cloud model is used, and the chat moves to
 * it. A chat with a locked path stays on it, and stops with the reason when that path cannot take the prompt: no other
 * path is swapped in. A chat with no lock, or whose locked model is no longer a cloud path, takes the best ranked path.
 */
export function chooseCloudForPrompt(input: CloudRouteInput): CloudChoice {
  if (input.remainingUsd !== null && input.remainingUsd <= 0) return { ok: false, note: CAP_NOTE };
  const handPicked =
    Boolean(input.manualId) &&
    input.models.some((m) => m.id === input.manualId && isCloudPath(m) && m.remainingPct > 0);
  const locked =
    handPicked || !input.lockedId
      ? undefined
      : input.models.find((m) => m.id === input.lockedId && isCloudPath(m));
  if (locked) {
    const why = refusalFor(locked, input);
    if (why) {
      return {
        ok: false,
        note: `Cloud mode: this chat is locked to ${locked.label}, and ${why}. Start a new chat to choose a path again, or switch to Local.`,
      };
    }
    return {
      ok: true,
      pick: { model: locked, reason: `Locked to this chat's path (${locked.label})` },
    };
  }
  const pick = pickCloudPath(input);
  return pick ? { ok: true, pick } : { ok: false, note: NONE_NOTE };
}

/**
 * Locks a route to its cloud path. The route keeps the normal route's notes and the prompt's category, but it has
 * one model, no rungs and so no failover. The prompt text is shaped for the cloud model's family. With no cloud
 * path, the route is nothing-funded and locked, so the run stops and never falls back to a PC leg.
 */
export function lockCloudRoute(
  base: PromptRoute,
  input: CloudRouteInput & { text: string; verifyCommands?: string[] },
): PromptRoute {
  // A copy of the normal route with its ladder removed, so a locked route has no rungs to fall back on.
  const route: PromptRoute = { ...base, mode: "auto", locked: true };
  delete route.rungs;
  delete route.rungIndex;
  const choice = chooseCloudForPrompt(input);
  if (!choice.ok) {
    route.nothingFunded = true;
    route.note = choice.note;
    return route;
  }
  const { model, reason } = choice.pick;
  const shaped = shapePrompt(
    input.text,
    familyOf(model.id, model.label),
    input.verifyCommands ?? [],
  );
  route.preset = model.level;
  route.pick = model;
  // A path was found, so the route is funded: clear any nothing-funded flag the normal route carried.
  route.nothingFunded = false;
  route.sentText = shaped.text;
  route.shape = shaped.record;
  route.note = `Cloud mode · ${reason} · locked for this prompt`;
  return route;
}

/**
 * The cloud path each chat is locked to, kept in memory on the host. The most recently set chats are kept, so the map
 * stays small. A restart releases every lock, the same as a mode change.
 */
export class CloudChatPaths {
  private readonly paths = new Map<string, string>();
  private readonly max: number;

  constructor(max = 200) {
    this.max = max;
  }

  get(chatId: string): string | undefined {
    return this.paths.get(chatId);
  }

  set(chatId: string, modelId: string): void {
    this.paths.delete(chatId);
    this.paths.set(chatId, modelId);
    while (this.paths.size > this.max) {
      const oldest = this.paths.keys().next();
      if (oldest.done) break;
      this.paths.delete(oldest.value);
    }
  }

  /** Releases one chat's lock. Called when a scheduled job's Run on cloud is switched off, so its next run picks afresh. */
  release(chatId: string): void {
    this.paths.delete(chatId);
  }

  /** Releases every lock. Called when a prompt is sent outside Cloud mode, so the next Cloud prompt picks afresh. */
  reset(): void {
    this.paths.clear();
  }
}
