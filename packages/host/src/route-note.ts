import type { Stage1Result } from "@iris/router";

const TITLES: Record<string, string> = {
  savings: "Savings",
  balanced: "Balanced",
  expensive: "Expensive",
};

function titleOf(preset: string): string {
  return TITLES[preset] ?? preset;
}

export type RouteNoteInput = {
  mode: "manual" | "auto";
  /** The preset the phone named, or null for Auto. */
  named: string | null;
  /** The preset the ladder picks from, after the named preset's ceiling applies. */
  preset: string | null;
  stage1: Stage1Result | null;
  /** The label of the model the prompt is sent to first. */
  pickLabel: string;
  /** A model on credit hold that the route moved past, or the held model picked by hand. */
  skipped?: { label: string; minutes: number } | null;
};

/**
 * One line for the live feed that says why a prompt went to its first model. The start line that
 * follows names the model, so this line only gives the reason.
 */
export function routeNote(input: RouteNoteInput): string {
  const held = input.skipped;
  if (input.mode === "manual") {
    return held
      ? `${held.label} has no usage credits (retry in ${held.minutes} min), so another model runs.`
      : `Manual pick: ${input.pickLabel}.`;
  }
  const base = autoNote(input);
  return held ? `${base} ${held.label} has no usage credits (retry in ${held.minutes} min).` : base;
}

function autoNote(input: RouteNoteInput): string {
  if (input.named === "expensive")
    return "Expensive preset: top model first, then the next one down.";
  const title = input.named ? `${titleOf(input.named)} preset` : "Auto";
  const stage1 = input.stage1;
  if (!stage1) return `${title}.`;
  if (stage1.kind === "unsure") {
    const used = titleOf(input.preset ?? "balanced");
    return `${title}: Stage 1 was unsure (${stage1.reason}), so it uses ${used}.`;
  }
  const capped = input.preset !== null && input.preset !== stage1.preset;
  const cap = capped ? `, capped at ${titleOf(input.preset ?? "")}` : "";
  return `${title}: Stage 1 rated it ${titleOf(stage1.preset)}${cap}.`;
}

/** Formats the source-order clause for a route reason / reply footer (S90-06). */
export function sourceRouteReason(input: {
  pickedSource: string;
  skippedSources?: readonly string[] | undefined;
  allExhausted?: boolean | undefined;
}): string {
  if (input.allExhausted) return "all sources exhausted";
  const skipped = (input.skippedSources ?? []).filter(Boolean);
  if (skipped.length > 0) {
    return `${skipped.join(", ")} exhausted, next ${input.pickedSource}`;
  }
  return `source ${input.pickedSource}`;
}
