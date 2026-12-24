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
  proxy_down: "the LiteLLM proxy on port 4000 is not answering. Start it, then tap Reconnect.",
  proxy_rejected:
    "the LiteLLM proxy refused the saved master key. Restart it with the key in ~/.iris/litellm.env, then tap Reconnect.",
  proxy_error:
    "the LiteLLM proxy answered with a server error. Check ~/.iris/litellm.log, then tap Reconnect.",
  proxy_timeout:
    "the LiteLLM proxy did not answer in time. It is checked again on the next refresh.",
  no_credits: "the Venice balance is empty. Recharge Venice to run it.",
  auth_lost: "Venice rejected the API key. Paste a new key in Setup.",
  not_installed: "not installed on this PC. Open Setup to install it, then tap Reconnect.",
};

const TIER_NAMES: Record<string, string> = {
  free: "Free",
  savings: "Savings",
  balanced: "Balanced",
  expensive: "Expensive",
};

/**
 * Why a prompt found no leg to run it. Each line names one cause: the leg it is pinned to, each leg's reason,
 * every hold with the time it ends, and any tier the owner has switched off. A ready leg is not blamed on quota
 * here, because nothing in this check reads quota: its models were either skipped or could not take the prompt.
 * A pinned leg is the one picked in the model sheet, which the host keeps for the prompt, so the message says
 * that and how to run it elsewhere.
 */
export function describeNoLeg(input: {
  legs: readonly LegFact[];
  pinned: string | null;
  holdNotes: readonly string[];
  /** Tiers the owner has switched off. Their models are skipped, so a ready leg can still take no prompt. */
  tiersOff?: readonly string[];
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
      ? "ready, but none of its models could take this prompt"
      : (REASONS[leg.disabledReason ?? ""] ?? "not ready.");
    lines.push(`${leg.label}: ${reason}`);
  }
  for (const note of new Set(input.holdNotes)) lines.push(note);
  const off = (input.tiersOff ?? []).map((tier) => TIER_NAMES[tier] ?? tier);
  if (off.length > 0) {
    lines.push(
      `Tiers you have switched off: ${off.join(", ")}. Their models are skipped until you turn one back on.`,
    );
  }
  if (pinned) lines.push("Choose Auto, or another leg in the model sheet, to run it elsewhere.");
  return lines.join("\n");
}
