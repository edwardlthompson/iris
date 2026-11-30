/** One leg as the status snapshot reports it. */
export type LegFact = {
  id: string;
  label: string;
  enabled: boolean;
  disabledReason?: string | null | undefined;
};

const REASONS: Record<string, string> = {
  cli_not_ready:
    "not ready. Open Setup to check that it is installed, not shadowed, and signed in.",
  login_required: "not signed in. Open Setup and sign in.",
  not_configured: "not set up.",
};

/**
 * Why a prompt found no leg to run it. Each line names one cause: the leg it is pinned to, each leg's reason,
 * and every hold with the time it ends. A pinned leg is the one picked in the model sheet, which the host keeps
 * for the prompt, so the message says that and how to run it elsewhere.
 */
export function describeNoLeg(input: {
  legs: readonly LegFact[];
  pinned: string | null;
  holdNotes: readonly string[];
}): string {
  const pinned = input.pinned ? input.legs.find((leg) => leg.id === input.pinned) : undefined;
  const lines: string[] = [];
  if (pinned) {
    lines.push(
      `This prompt is pinned to ${pinned.label}, the leg picked in the model sheet, so it cannot run elsewhere.`,
    );
  }
  for (const leg of input.legs) {
    const reason = leg.enabled
      ? "ready, but none of its models has quota left"
      : (REASONS[leg.disabledReason ?? ""] ?? "not ready.");
    lines.push(`${leg.label}: ${reason}`);
  }
  for (const note of new Set(input.holdNotes)) lines.push(note);
  if (pinned) lines.push("Choose Auto, or another leg in the model sheet, to run it elsewhere.");
  return lines.join("\n");
}
