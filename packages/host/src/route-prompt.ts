import { capPreset } from "@iris/adapter-cursor";
import { classifyStage1, type Stage1Result } from "@iris/router";
import { findLadderModel, pickDownLadder, type LadderModel } from "./model-ladder.js";
import { routeNote } from "./route-note.js";

export type QuotaInput = {
  cursorLeft: number | null;
  groups: Record<string, number | null>;
  claudeOn: boolean;
  antiOn: boolean;
  /** The Grok Build command-line leg is ready. */
  grokOn?: boolean;
  poolOn?: boolean;
  poolLeft?: number | null;
  poolModel?: string | null;
  poolModels?: string[];
  /** Models on credit hold, with the minutes until each is tried again. */
  creditsOut?: Record<string, number>;
};

const OPEN: QuotaInput = {
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
};

export type PromptRoute = {
  mode: "manual" | "auto";
  preset: string | null;
  pick: LadderModel;
  stage1: Stage1Result | null;
  /** One line for the live feed: why the prompt went to this model. */
  note: string;
  /** No model this route could use has quota left, so none can take the prompt. */
  nothingFunded: boolean;
};

/**
 * Stage1 + Grok ladder for phone prompts (Manual bypasses classifier). Auto and the presets may run on any
 * leg; a Manual model pick stays on its own leg (see pinnedLeg).
 */
export function routePrompt(opts: {
  text: string;
  preset?: string | undefined;
  model?: string | undefined;
  fallbackModel?: string | undefined;
  quota?: QuotaInput | undefined;
}): PromptRoute {
  const quota = opts.quota ?? OPEN;
  const holds = quota.creditsOut ?? {};
  if (opts.preset === "manual") {
    const pick = findLadderModel(opts.model || opts.fallbackModel || "grok-4.7:medium", quota);
    const minutes = holds[pick.id];
    return {
      mode: "manual",
      preset: "manual",
      pick,
      stage1: null,
      nothingFunded: pick.remainingPct <= 0,
      note: routeNote({
        mode: "manual",
        named: null,
        preset: null,
        stage1: null,
        pickLabel: pick.label,
        skipped: minutes === undefined ? null : { label: pick.label, minutes },
      }),
    };
  }

  const named = ["savings", "balanced", "performance", "max"].includes(opts.preset ?? "")
    ? (opts.preset as string)
    : null;
  const ceiling = opts.preset === "auto" || !named ? "max" : named;
  const stage1 = classifyStage1({ prompt: opts.text });
  const suggested =
    stage1.kind === "preset" ? stage1.preset : ceiling === "max" ? "balanced" : ceiling;
  // A named Max always picks from the Max tier, so its fallbacks come from that tier too.
  const preset = named === "max" ? "max" : capPreset(suggested, ceiling);
  const pick = pickDownLadder(preset, quota);
  // The model this prompt would have gone to if nothing were on hold, so the feed can say what moved.
  const wanted = pickDownLadder(preset, { ...quota, creditsOut: {} });
  const heldMinutes = holds[wanted.id];
  const skipped =
    wanted.id !== pick.id && heldMinutes !== undefined
      ? { label: wanted.label, minutes: heldMinutes }
      : null;
  return {
    mode: "auto",
    preset,
    pick,
    stage1,
    nothingFunded: pick.remainingPct <= 0,
    note: routeNote({ mode: "auto", named, preset, stage1, pickLabel: pick.label, skipped }),
  };
}
