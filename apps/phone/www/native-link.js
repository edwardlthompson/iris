/**
 * Android background link. The web socket dies when the WebView is paused, so the native
 * foreground service (IrisLinkService) holds its own socket to the host and posts the
 * turn-complete notification. This module only hands it the host rungs, the device token and the gist ID, which lets
 * the service read the sealed tunnel address itself while the WebView is paused.
 */
import { rungOrder } from "./rung-order.js";

let running = false;

function plugin() {
  const cap = globalThis.Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.IrisLink ?? null;
}

/**
 * Rungs in the order the native socket tries them: LAN, then the tunnels, then the adb loopback (USB reverse).
 * Addresses in 172.31.* are never sent. The order is rung-order.js's, shared with the web walk.
 */
export function nativeUrls(rungs) {
  return rungOrder(rungs).map((r) => String(r.ws));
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

export async function startNativeLink(rungs, token, gist = "") {
  const p = plugin();
  const urls = nativeUrls(rungs);
  if (!p || !token || !urls.length) return false;
  try {
    // The gist ID lets the service read the sealed address itself while the WebView is paused.
    await p.start({ urls, token, gist });
    running = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Makes sure the native service runs on these rungs. The service can end while the app is away (the system's
 * time limit, or the process being stopped), and this module's flag would not know, so the native status is
 * what counts. A running service is left alone, so a return to the app keeps a live socket.
 */
export async function ensureNativeLink(rungs, token, gist = "") {
  const p = plugin();
  if (!p || !token) return false;
  let status;
  try {
    status = await p.status();
  } catch {
    return false;
  }
  if (status?.running === true) {
    running = true;
    return true;
  }
  running = false;
  return startNativeLink(rungs, token, gist);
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

/**
 * Shade Disconnect sets a native flag. Consume it once so the WebView can clear the device token
 * and show the pair gate — same end state as ⋯ → Disconnect.
 */
export async function consumePendingUnpair() {
  const p = plugin();
  if (!p?.consumePendingUnpair) return false;
  try {
    const out = await p.consumePendingUnpair();
    return out?.pending === true;
  } catch {
    return false;
  }
}

/**
 * Reads the pairing saved in Android SharedPreferences so a WebView storage reset or origin switch
 * (e.g. localhost -> 127.0.0.1:8787) never kicks a paired device back to the pairing screen.
 */
export async function readNativePair() {
  const p = plugin();
  if (!p?.savedPair) return null;
  try {
    const out = await p.savedPair();
    const token = typeof out?.token === "string" ? out.token.trim() : "";
    if (!token) return null;
    const urls = Array.isArray(out?.urls)
      ? out.urls.filter((u) => typeof u === "string" && /^wss?:\/\//.test(u))
      : [];
    const gist = typeof out?.gist === "string" ? out.gist.trim() : "";
    return { token, urls, gist };
  } catch {
    return null;
  }
}

/** True while the native service holds the host socket (Android app only). */
export function isNativeLinkRunning() {
  return running && plugin() !== null;
}

/** True while a VPN is the active network. Only the Android app can tell, so elsewhere this is false. */
export async function nativeVpnActive() {
  const p = plugin();
  if (!p) return false;
  try {
    const out = await p.vpn();
    return out?.active === true;
  } catch {
    return false;
  }
}

/** The Android app shell is present (not the desktop app or a browser). */
export function isNativeApp() {
  return plugin() !== null;
}

/**
 * True only for the Android app's own read-aloud engine. The desktop shell also reports a native platform, because its
 * IrisLink bridge gives it the same remote-control calls. Read-aloud is different there: the desktop speaks with the
 * browser voices or the local neural server, so speech must not take the native path on the desktop.
 */
export function isAndroidSpeech() {
  return isNativeApp() && !isDesktopShell();
}

export function isDesktopShell() {
  return Boolean(
    globalThis.__TAURI_INTERNALS__ ||
      globalThis.__TAURI__ ||
      globalThis.location?.hostname === "tauri.localhost",
  );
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

/**
 * True when this shell is the remotely-operable desktop app (a Tauri webview). The
 * desktop's IrisLink shim reports { operable: true, platform: "desktop" }, while the
 * Android app and plain browsers never do, so this doubles as a desktop-shell probe.
 */
export async function isDesktopOperable() {
  const p = plugin();
  if (!p?.isRemotelyOperable) return false;
  try {
    const out = await p.isRemotelyOperable();
    return out?.operable === true && out?.platform === "desktop";
  } catch {
    return false;
  }
}

/** Brings the native shell to the front (Tauri window or Android activity). No-op in a browser. */
export async function focusDesktopWindow() {
  const p = plugin();
  if (!p?.focusWindow) return false;
  try {
    await p.focusWindow();
    return true;
  } catch {
    return false;
  }
}

/** The foreground window title ("" when unknown). Desktop returns a string; Android returns { title }. */
export async function activeDesktopWindow() {
  const p = plugin();
  if (!p?.activeWindow) return "";
  try {
    const out = await p.activeWindow();
    if (typeof out === "string") return out;
    return typeof out?.title === "string" ? out.title : "";
  } catch {
    return "";
  }
}

/** Start notices from the phone's speech, by the id each nativeSpeak call was given. */
const nativeStartHandlers = new Map();
let nativeSpeakSeq = 0;
let nativeStartsListened = false;

/** Listens once for the phone's "speechStarted" notices, which say which spoken line has begun to be heard. */
function listenNativeStarts(p) {
  if (nativeStartsListened || typeof p.addListener !== "function") return;
  nativeStartsListened = true;
  Promise.resolve(
    p.addListener("speechStarted", (data) => {
      const key = String(data?.id ?? "");
      const started = nativeStartHandlers.get(key);
      nativeStartHandlers.delete(key);
      started?.();
    }),
  ).catch(() => {
    nativeStartsListened = false;
  });
}

/**
 * Read-aloud through the phone's own text-to-speech engine (Android app only). Resolves when the speech ends, with
 * stopped true when it was stopped. Rejects when the engine is missing or fails. `onStart` runs when the phone begins to
 * say the line, so the Live view can start typing with the voice.
 */
export async function nativeSpeak({ text, channel, voice, rate, onStart = null }) {
  const p = plugin();
  if (!p) throw new Error("no native speech");
  const key = `s${(nativeSpeakSeq += 1)}`;
  if (onStart) {
    listenNativeStarts(p);
    nativeStartHandlers.set(key, onStart);
  }
  try {
    return await p.speak({
      id: key,
      text,
      channel,
      voice,
      ...(rate !== undefined && rate !== 1 ? { rate } : {}),
    });
  } finally {
    nativeStartHandlers.delete(key);
  }
}

/** Stops the phone's speech now. A no-op outside the Android app. */
export function nativeStopSpeaking() {
  const p = plugin();
  if (!p?.stopSpeaking) return;
  p.stopSpeaking().catch(() => {});
}

/** Syncs the device's read-aloud toggle/channel/voice to IrisLinkService SharedPreferences. */
export function syncNativeBriefingTtsPrefs({ mode, channel, voice } = {}) {
  if (!isAndroidSpeech()) return;
  const p = plugin();
  if (!p?.setBriefingTtsPrefs) return;
  const payload = {};
  if (mode !== undefined) payload.mode = mode === null ? "" : String(mode);
  if (channel !== undefined) payload.channel = String(channel || "");
  if (voice !== undefined) payload.voice = String(voice || "");
  p.setBriefingTtsPrefs(payload).catch(() => {});
}

/** Reads the per-bot map of briefing keys already spoken by Android native TTS. */
export async function readNativeSpokenBriefings() {
  if (!isAndroidSpeech()) return {};
  const p = plugin();
  if (!p?.briefingSpoken) return {};
  try {
    const out = await p.briefingSpoken();
    return out?.map && typeof out.map === "object" ? out.map : {};
  } catch {
    return {};
  }
}

/**
 * Queues a briefing script through IrisLinkService so foreground opens and background WebSocket
 * delivery share one queue, wake lock, and dedupe map. Returns null when unavailable (older APK / web).
 */
export async function nativeSpeakBriefing({ botId, key, text, channel, voice } = {}) {
  if (!isAndroidSpeech()) return null;
  const p = plugin();
  if (!p?.speakBriefing) return null;
  try {
    return await p.speakBriefing({
      botId: String(botId || "default"),
      key: String(key || ""),
      text: String(text || ""),
      channel: String(channel || ""),
      voice: String(voice || ""),
    });
  } catch {
    return null;
  }
}

/** The phone's text-to-speech voices as { name, lang }. Empty outside the Android app or when none load. */
export async function nativeVoices() {
  const p = plugin();
  if (!p) return [];
  try {
    const out = await p.voices();
    return Array.isArray(out?.voices) ? out.voices : [];
  } catch {
    return [];
  }
}
