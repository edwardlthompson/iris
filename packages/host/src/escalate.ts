/** Escalation, step one (B-7): a tap re-runs the same prompt once on the next preset, as a new turn. */

const ORDER = ["savings", "balanced", "performance", "max"] as const;
const TITLES: Record<string, string> = {
  savings: "Savings",
  balanced: "Balanced",
  performance: "Performance",
  max: "Max",
};

/** The prompt the last turn started with, and the preset it ran on. */
export type LastRun = {
  /** What the user typed, before any command expansion or shaping. */
  text: string;
  /** The preset the route used, or "manual" for a model picked by hand. */
  preset: string | null;
  /** This turn was itself an escalation, so it is not escalated again. */
  escalated: boolean;
};

export type EscalationPlan =
  | { kind: "run"; text: string; preset: string; note: string }
  | { kind: "none"; reason: "running" | "no_prompt" | "already_escalated" | "top"; detail: string };

export function nextPreset(preset: string | null): string | null {
  const at = ORDER.indexOf(preset as (typeof ORDER)[number]);
  if (at < 0 || at === ORDER.length - 1) return null;
  return ORDER[at + 1]!;
}

/** Decides one escalation. Never sends anything: C-4 holds because the tap starts a new turn. */
export function planEscalation(last: LastRun | null, running: boolean): EscalationPlan {
  if (running) {
    return {
      kind: "none",
      reason: "running",
      detail: "A run is still going. Stop it or wait for it to end first.",
    };
  }
  if (!last) {
    return {
      kind: "none",
      reason: "no_prompt",
      detail: "There is no earlier prompt to run again.",
    };
  }
  if (last.escalated) {
    return {
      kind: "none",
      reason: "already_escalated",
      detail: "This prompt already ran on a stronger model once.",
    };
  }
  const preset = nextPreset(last.preset);
  if (!preset) {
    return {
      kind: "none",
      reason: "top",
      detail: "There is no stronger preset: it was a manual pick or already Max.",
    };
  }
  const from = TITLES[last.preset ?? ""] ?? "";
  return {
    kind: "run",
    text: last.text,
    preset,
    note: `Running again on a stronger model: ${TITLES[preset]} preset, after ${from}.`,
  };
}
