/**
 * Pure rules for the Android onboarding sheet. No DOM and no storage access, so they can be tested.
 */

/** Both background permissions are in place. */
export function permissionsComplete(perms) {
  return Boolean(perms?.notifications && perms?.unrestricted);
}

/**
 * Whether the sheet should open now, and whether onboarding should be recorded as done.
 * `force` (from Settings) always opens it. Otherwise it opens only while onboarding is unfinished.
 */
export function onboardingState(perms, { done = false, force = false } = {}) {
  if (!force && permissionsComplete(perms)) return { show: false, markDone: true };
  if (!force && done) return { show: false, markDone: false };
  return { show: true, markDone: false };
}

/**
 * How the phone reaches the computer right now, from the address the socket is on.
 * tailscale: stable and works anywhere. tunnel: works anywhere, but the address can change.
 * lan: only on the home network. checking: not connected yet.
 */
export function remoteAccess(url) {
  const u = String(url || "");
  if (!u) return { state: "checking", on: false, text: "Checking the connection…" };
  if (/^ws:\/\/100\./.test(u)) {
    return { state: "tailscale", on: true, text: "On. Iris reaches your computer from anywhere, over Tailscale." };
  }
  if (u.startsWith("wss://")) {
    return {
      state: "tunnel",
      on: false,
      text: "Working from anywhere through a temporary address. Set up Tailscale below for a steady connection.",
    };
  }
  return {
    state: "lan",
    on: false,
    text: "Only on your home Wi-Fi right now. Set up Tailscale below to reach your computer from anywhere.",
  };
}

/** Hint under the notifications row. After an Allow that did not stick, point to app settings. */
export function notificationHint(perms, { tried = false } = {}) {
  if (perms?.notifications) return "Shows a message when a reply is ready or the agent needs you.";
  if (tried) return "Still off. Turn on notifications for Iris in app settings.";
  return "Shows a message when a reply is ready or the agent needs you.";
}
