/**
 * Android background link. The web socket dies when the WebView is paused, so the native
 * foreground service (IrisLinkService) holds its own socket to the host and posts the
 * turn-complete notification. This module only hands it the host rungs and the device token.
 */

let running = false;

function plugin() {
  const cap = globalThis.Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.IrisLink ?? null;
}

/**
 * Rungs in the order the native socket should try them: Tailscale (private, stable address),
 * then the Cloudflare tunnel, then LAN, then the adb loopback (USB reverse).
 * Addresses in 172.31.* are desktop-only and never sent.
 */
export function nativeUrls(rungs) {
  const usable = (rungs || []).filter((r) => r?.ws && !String(r.ws).includes("172.31."));
  const isTailscale = (r) => r.rung === "tailscale" || String(r.ws).startsWith("ws://100.");
  const isTunnel = (r) => r.rung === "tunnel" || String(r.ws).startsWith("wss://");
  const isLoopback = (r) => String(r.ws).includes("127.0.0.1");
  const tailscale = usable.filter((r) => isTailscale(r) && !isLoopback(r));
  const tunnel = usable.filter((r) => !isTailscale(r) && isTunnel(r) && !isLoopback(r));
  const lan = usable.filter((r) => !isTailscale(r) && !isTunnel(r) && !isLoopback(r));
  const loopback = usable.filter(isLoopback);
  return [...tailscale, ...tunnel, ...lan, ...loopback].map((r) => String(r.ws));
}

/**
 * The rung list the host sends with `paired`: its current transports, read when the phone connected.
 * Returns null when the message carries no usable list, so the saved ladder is kept.
 */
export function pairedRungs(msg) {
  const list = Array.isArray(msg?.rungs)
    ? msg.rungs.filter((r) => typeof r?.ws === "string" && /^wss?:\/\//.test(r.ws))
    : [];
  return list.length ? list : null;
}

export async function startNativeLink(rungs, token) {
  const p = plugin();
  const urls = nativeUrls(rungs);
  if (!p || !token || !urls.length) return false;
  try {
    await p.start({ urls, token });
    running = true;
    return true;
  } catch {
    return false;
  }
}

export async function stopNativeLink() {
  running = false;
  const p = plugin();
  if (!p) return;
  try {
    await p.stop();
  } catch {
    /* already stopped */
  }
}

/** True while the native service holds the host socket (Android app only). */
export function isNativeLinkRunning() {
  return running && plugin() !== null;
}

/** The Android app shell is present (not the desktop app or a browser). */
export function isNativeApp() {
  return plugin() !== null;
}

/** Current state of the two onboarding permissions. Outside the Android app both count as granted. */
export async function nativePermissions() {
  const p = plugin();
  if (!p) return { notifications: true, unrestricted: true };
  try {
    return await p.permissions();
  } catch {
    return { notifications: false, unrestricted: false };
  }
}

export async function requestNativeNotifications() {
  const p = plugin();
  if (!p) return null;
  try {
    return await p.requestNotifications();
  } catch {
    return null;
  }
}

export async function requestNativeUnrestricted() {
  const p = plugin();
  if (!p) return null;
  try {
    return await p.requestUnrestricted();
  } catch {
    return null;
  }
}

/** The address the native socket is on right now ("" when not connected). */
export async function nativeStatus() {
  const p = plugin();
  if (!p) return { url: "", connected: false };
  try {
    return await p.status();
  } catch {
    return { url: "", connected: false };
  }
}

/** Opens one of the Tailscale setup pages. The native side allows only those. */
export async function openNativeUrl(url) {
  const p = plugin();
  if (!p) return;
  try {
    await p.openUrl({ url });
  } catch {
    /* page not available */
  }
}

export async function openNativeSettings() {
  const p = plugin();
  if (!p) return;
  try {
    await p.openAppSettings();
  } catch {
    /* settings page unavailable */
  }
}

/** The Iris native plugin when running in the Android app, else null. */
export function nativePlugin() {
  return plugin();
}
