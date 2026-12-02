/**
 * Checks GitHub for a newer Iris release when the app opens, then every 24 hours while it runs
 * (also on return to the app, since a paused phone app's timers do not fire). Failures stay silent.
 * Prefs are device-local localStorage keys under iris.update.*; nothing here touches pairing or chats.
 */
import { APP_VERSION, LATEST_RELEASE_API } from "./app-version.js";
import { checkDue, platformOf, releaseUpdate, shouldOffer, trustedAsset } from "./update-model.js";

export const KEYS = {
  lastCheck: "iris.update.lastCheck",
  snooze: "iris.update.snooze",
  seen: "iris.update.seenVersion",
  installing: "iris.update.installing",
};

const FETCH_TIMEOUT_MS = 10_000;
/** How often a running app looks at whether 24 hours have passed. */
const TICK_MS = 60 * 60 * 1000;

function readJson(storage, key) {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** The latest release JSON from GitHub, or null on any failure or after 10 seconds. */
export async function fetchLatestRelease(fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== "function") return null;
  const ctl = typeof AbortController === "function" ? new AbortController() : null;
  const timer = setTimeout(() => ctl?.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(LATEST_RELEASE_API, {
      headers: { Accept: "application/vnd.github+json" },
      signal: ctl?.signal,
      cache: "no-store",
    });
    if (!res?.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** This device's build: the desktop app, the Android app, or a browser. */
export function currentPlatform(g = globalThis) {
  return platformOf({
    tauri: Boolean(g.__TAURI_INTERNALS__),
    capacitor: Boolean(g.Capacitor?.isNativePlatform?.()),
    userAgent: g.navigator?.userAgent ?? "",
  });
}

/**
 * Creates the checker. onUpdate(update) is called when a newer release should be offered.
 * check() always asks GitHub (launch); checkIfDue() asks only once 24 hours have passed.
 * Resolves to the newer update, or null.
 */
export function createUpdateChecker({
  storage = globalThis.localStorage,
  fetchImpl = globalThis.fetch,
  now = () => Date.now(),
  platform = currentPlatform(),
  current = APP_VERSION,
  onUpdate,
} = {}) {
  let busy = false;
  let timer = null;

  /** manual: the person asked (Settings → About), so return the update without the callback or the snooze. */
  async function check({ manual = false } = {}) {
    if (busy || !storage) return null;
    busy = true;
    try {
      const release = await fetchLatestRelease(fetchImpl);
      if (!release) return null;
      storage.setItem(KEYS.lastCheck, String(now()));
      const update = releaseUpdate(release, current, platform);
      if (!manual && update && shouldOffer(update, readJson(storage, KEYS.snooze), now())) onUpdate?.(update);
      return update;
    } finally {
      busy = false;
    }
  }

  function checkIfDue() {
    if (!storage || !checkDue(storage.getItem(KEYS.lastCheck), now())) return Promise.resolve(null);
    return check();
  }

  function start(doc = globalThis.document) {
    void check();
    timer ??= setInterval(() => void checkIfDue(), TICK_MS);
    doc?.addEventListener?.("visibilitychange", () => {
      if (doc.visibilityState === "visible") void checkIfDue();
    });
  }

  /** "Later": no prompt for this version until a check 24 hours from now. */
  function snooze(update) {
    storage?.setItem(KEYS.snooze, JSON.stringify({ version: update.version, at: now() }));
  }

  return { check, checkIfDue, start, snooze };
}

/** Opens a link in the system browser: through the desktop app or the Android app, else a new tab. */
export async function openExternal(url, g = globalThis) {
  try {
    if (g.__TAURI_INTERNALS__?.invoke) return void (await g.__TAURI_INTERNALS__.invoke("open_external", { url }));
    const plugin = g.Capacitor?.isNativePlatform?.() ? g.Capacitor.Plugins?.IrisLink : null;
    if (plugin?.openUrl) return void (await plugin.openUrl({ url }));
  } catch {
    /* fall through to the browser */
  }
  g.open?.(url, "_blank", "noopener");
}

/**
 * Downloads and installs the update. Returns one of:
 * "started" (the installer is running; the desktop app closes and reopens itself),
 * "permission" (Android needs "Install unknown apps" for Iris; the settings page was opened),
 * "opened" (no installer for this device; the download or release page was opened instead),
 * or "failed".
 * Settings, pairing and chats are kept: the desktop installer updates in place and Android keeps app data
 * when the new APK has the same signature.
 */
export async function installUpdate(update, { platform = currentPlatform(), storage = globalThis.localStorage, g = globalThis } = {}) {
  const asset = update?.asset;
  const canInstall = asset && trustedAsset(asset.url, asset.name) && (platform === "windows" || platform === "android");
  if (!canInstall) {
    await openExternal(asset?.url || update?.page, g);
    return "opened";
  }
  storage?.setItem(KEYS.installing, update.version);
  try {
    if (platform === "windows") {
      await g.__TAURI_INTERNALS__.invoke("install_update", { url: asset.url, name: asset.name });
      return "started";
    }
    const out = await g.Capacitor.Plugins.IrisLink.installUpdate({ url: asset.url, name: asset.name });
    return out?.needsPermission ? "permission" : "started";
  } catch {
    storage?.removeItem(KEYS.installing);
    return "failed";
  }
}
