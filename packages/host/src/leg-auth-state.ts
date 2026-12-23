/**
 * The sign-in state of the key-based legs (Venice and OpenCode), worked out from what each check can actually tell.
 * Only a key that Venice refuses counts as lost authorization. A proxy that is down, slow or refuses its key, an empty
 * balance and a missing key each have their own reason, so the Authorization lost banner does not fire for them.
 */

import type { PoolProxyState } from "./pool-runtime.js";

/** The setup line shown when Venice refuses the key. */
export const VENICE_REJECTED_SETUP = "Venice rejected the API key · paste a new key in Setup";
/** The Reauthorize answer when Venice refuses the key. */
export const VENICE_REJECTED_DETAIL = "Venice rejected the API key. Paste a new key in Setup.";

const PROXY_OFFLINE_SETUP = "LiteLLM proxy (:4000) is offline · tap Reconnect";
const PROXY_TIMEOUT_SETUP =
  "LiteLLM proxy did not answer in time · checked again on the next refresh";
const PROXY_REJECTED_SETUP =
  "LiteLLM proxy refused the saved master key · restart it with the key in ~/.iris/litellm.env";
const PROXY_ERROR_SETUP =
  "LiteLLM proxy answered with a server error · see ~/.iris/litellm.log, then tap Reconnect";
const POOL_NOT_SET_UP_SETUP = "LiteLLM pool is not set up (~/.iris/pool.json) · run Setup";

export type LegAuthReason =
  | "not_configured"
  | "auth_lost"
  | "proxy_down"
  | "proxy_timeout"
  | "proxy_rejected"
  | "proxy_error"
  | "no_credits"
  | "not_installed";

export type LegAuthState = {
  on: boolean;
  /** True only when Venice refused the key. This is the one case that raises the Authorization lost banner. */
  authLost: boolean;
  reason: LegAuthReason | null;
  /** Shown while the leg is off. Empty while it is on. */
  setup: string;
};

/** What Venice's own answer says about the key and the balance. */
export type VeniceCheck = {
  keyRejected?: boolean;
  usdBalance: number | null;
  diemBalance: number | null;
};

function off(reason: LegAuthReason, setup: string): LegAuthState {
  return { on: false, authLost: false, reason, setup };
}

export function veniceLegState(
  input: { configured: boolean; live: VeniceCheck | null; proxy: PoolProxyState },
  notConfiguredSetup: string,
): LegAuthState {
  const keyRejected = input.configured && input.live?.keyRejected === true;
  // No balance answer at all (offline) is not the same as an empty balance, so the leg is not marked empty.
  const hasBalance =
    input.live == null || (input.live.usdBalance ?? 0) > 0 || (input.live.diemBalance ?? 0) > 0;
  if (input.configured && !keyRejected && input.proxy === "up" && hasBalance) {
    return { on: true, authLost: false, reason: null, setup: "" };
  }
  if (!input.configured) return off("not_configured", notConfiguredSetup);
  if (keyRejected)
    return { on: false, authLost: true, reason: "auth_lost", setup: VENICE_REJECTED_SETUP };
  // The proxy is judged on its own answer, before the balance, so a proxy fault is never shown as an empty balance.
  if (input.proxy === "not_configured") return off("not_configured", POOL_NOT_SET_UP_SETUP);
  if (input.proxy === "timeout") return off("proxy_timeout", PROXY_TIMEOUT_SETUP);
  if (input.proxy === "rejected") return off("proxy_rejected", PROXY_REJECTED_SETUP);
  if (input.proxy === "error") return off("proxy_error", PROXY_ERROR_SETUP);
  if (input.proxy === "offline") return off("proxy_down", PROXY_OFFLINE_SETUP);
  return off("no_credits", "Venice balance depleted · recharge to reconnect");
}

export function opencodeLegState(
  input: { binInstalled: boolean; hasApi: boolean },
  installSetup: string,
): LegAuthState {
  if (input.binInstalled && input.hasApi)
    return { on: true, authLost: false, reason: null, setup: "" };
  if (!input.binInstalled) return off("not_installed", installSetup);
  // Nothing here can tell a rejected DeepSeek key from a missing one, so this never reports lost authorization.
  return off("not_configured", "DeepSeek / Venice not active · tap Reconnect");
}

/** What Reauthorize answers for a key-based leg. */
export function keyLegReauthOutcome(input: {
  legId: string;
  keyRejected: boolean;
  poolConnected: boolean;
  hasDeepseek: boolean;
}): { ok: boolean; detail: string; openSetup?: boolean } {
  if (input.keyRejected) return { ok: false, openSetup: true, detail: VENICE_REJECTED_DETAIL };
  const ok = input.poolConnected || (input.legId !== "venice" && input.hasDeepseek);
  if (ok) {
    return {
      ok: true,
      detail: `Reconnected ${input.legId} via ${input.poolConnected ? "LiteLLM/Venice" : "DeepSeek"}.`,
    };
  }
  return {
    ok: false,
    openSetup: true,
    detail: "LiteLLM / Venice or DeepSeek key needs setup or recharge.",
  };
}
