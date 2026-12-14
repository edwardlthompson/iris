/**
 * Pure rules for the Android onboarding sheet and the Settings rows. No DOM and no storage access, so they can be tested.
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
 * tunnel: works from anywhere through the Cloudflare tunnel (the address can change when the tunnel restarts).
 * lan: only on the home network, until Remote access is turned on in Settings. checking: not connected yet.
 */
export function remoteAccess(url) {
  const u = String(url || "");
  if (!u) return { state: "checking", on: false, text: "Checking the connection…" };
  if (u.startsWith("wss://")) {
    return {
      state: "tunnel",
      on: true,
      text: "On. Iris reaches your computer from anywhere, through a secure tunnel.",
    };
  }
  return {
    state: "lan",
    on: false,
    text: "Only on your home Wi-Fi right now. Turn on Remote access in Settings to reach your computer from anywhere.",
  };
}

/** Hint under the notifications row. After an Allow that did not stick, point to app settings. */
export function notificationHint(perms, { tried = false } = {}) {
  if (perms?.notifications) return "Shows a message when a reply is ready or the agent needs you.";
  if (tried) return "Still off. Turn on notifications for Iris in app settings.";
  return "Shows a message when a reply is ready or the agent needs you.";
}

/**
 * Hint under Stay connected (battery Unrestricted). Without it, OEM killers can drop the host link overnight.
 */
export function unrestrictedHint(perms, { tried = false } = {}) {
  if (perms?.unrestricted) {
    return "Android keeps Iris connected in the background until you Disconnect.";
  }
  if (tried) {
    return "Still restricted. Set Iris to Unrestricted in app settings, or the link may die overnight.";
  }
  return "Required for a reliable background link. Without it, Android may kill Iris while you are away.";
}

/** The text for each state the host reports for remote access (RemoteStatus.state). */
const REMOTE_TEXT = {
  off: "Off. Iris reaches your computer only on the home network.",
  starting: "Starting. The tunnel address is not known yet.",
  on: "On. Iris reaches your computer from anywhere, through a secure tunnel.",
  restarting: "Reconnecting the tunnel.",
  not_installed: "Needs cloudflared on this computer. Install it, then turn this on.",
};

/**
 * The Settings row for Remote access: whether it is on, and a hint that says why. `status` is the host's RemoteStatus
 * (enabled, state, detail). Before the host has said anything, the row says it is checking.
 */
export function remoteAccessRow(status) {
  if (!status || typeof status !== "object") return { on: false, hint: "Checking…" };
  const base = REMOTE_TEXT[status.state] ?? REMOTE_TEXT.off;
  const detail = typeof status.detail === "string" ? status.detail.trim() : "";
  return { on: status.enabled === true, hint: detail ? `${base} ${detail}` : base };
}

/** How long a Remote access tap waits for the host before the row says there was no answer. */
export const REMOTE_REPLY_MS = 8000;

/**
 * The Remote access row while a tap waits for the host. The state the tap asks for shows at once, so the switch never
 * looks dead. `pending` is { enabled } from the tap, or null. A `notice` replaces the hint and keeps the host's state.
 */
export function remoteRowFor(status, pending, notice) {
  if (pending) return { on: pending.enabled === true, hint: pending.enabled ? "Turning on…" : "Turning off…" };
  const row = remoteAccessRow(status);
  return notice ? { on: row.on, hint: notice } : row;
}

/** The Settings notice while a VPN is the active network. Null when none is. */
export const VPN_NOTICE = "A VPN is on. Some apps stop sending notifications while one is on.";

/** Help note for Chrome/Android TLS 1.3 ML-KEM split-packet ClientHello stalls on tunnels/VPNs. */
export const MLKEM_HELP_NOTE =
  "Tunnel stalled? Chrome ML-KEM TLS ClientHello packets split across >1,500B can be dropped by VPNs/carriers. Try LAN/Tailscale or disable chrome://flags/#enable-tls13-kyber.";

export function vpnNotice(active) {
  return active === true ? VPN_NOTICE : null;
}
