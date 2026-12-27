/**
 * Provider-level holds for bot replies. When a provider says its balance or budget is spent (Venice out of
 * DIEM/USD, a 402), every model on that provider fails the same way, so each bot would otherwise try them all
 * and end the reply. The hold takes the whole provider out of every bot's candidate list for a while, then it is
 * tried again, since a top-up or a reset brings it back.
 */

/** How long a spent provider is left out before it is tried again. */
export const PROVIDER_HOLD_MS = 30 * 60_000;

// Only a provider's own balance wording counts. A pool-wide budget (LiteLLM's cap) is not one provider's balance,
// so holding that provider would only hide the fallbacks that still work.
// Venice's own 402 reads "Insufficient USD or Diem balance", so the wording allows words between "insufficient"
// and "balance". A Venice 402 is a spent balance by itself.
const EXHAUSTED =
  /balance is exhausted|no balance|insufficient (?:[a-z]+ ){0,4}(?:balance|credits?|funds)|venice http 402|error code:\s*402[\s\S]{0,160}model group 'venice\/|model group 'venice\/[\s\S]{0,160}(?:error code:\s*402|"code"\s*:\s*"402")/i;

const holds = new Map<string, number>();

/** The provider a model belongs to: "venice" for "pool:venice/gpt-x". A model with no "/" is its own provider. */
export function providerOf(modelId: string): string {
  const bare = String(modelId || "")
    .replace(/^pool:/, "")
    .trim();
  const slash = bare.indexOf("/");
  return (slash > 0 ? bare.slice(0, slash) : bare).toLowerCase();
}

/** True when an error says the provider's own balance is spent, not that one request was bad. */
export function isProviderExhausted(message: string): boolean {
  return EXHAUSTED.test(message);
}

/** Holds a provider until `untilMs` (a reset time the provider gave), or for the default hold time. */
export function noteProviderExhausted(provider: string, now = Date.now(), untilMs?: number): void {
  if (!provider) return;
  holds.set(provider, untilMs ?? now + PROVIDER_HOLD_MS);
}

export function isProviderHeld(provider: string, now = Date.now()): boolean {
  return now < (holds.get(provider) ?? 0);
}

/** Tests and a manual reset only. Holds clear by themselves when their time runs out. */
export function clearProviderHolds(): void {
  holds.clear();
}
