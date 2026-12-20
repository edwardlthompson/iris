/**
 * Pure helpers for scripts/sync-apps.mjs. Kept separate so the version and
 * path logic can be tested without touching adb, gradle or the desktop app.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Read the desktop app version from Tauri's config (the value release builds use). */
export function readDesktopVersion(root) {
  const conf = JSON.parse(readFileSync(join(root, "apps", "desktop", "src-tauri", "tauri.conf.json"), "utf8"));
  if (typeof conf.version !== "string" || conf.version.length === 0) {
    throw new Error("apps/desktop/src-tauri/tauri.conf.json has no version");
  }
  return conf.version;
}

/** Tauri's NSIS installer name for this product and version, e.g. Iris_1.0.0_x64-setup.exe. */
export function desktopInstallerName(productName, version) {
  return `${productName}_${version}_x64-setup.exe`;
}

/**
 * True when an Iris run is in progress: any file in the stream folder was written within windowMs.
 * Stopping iris-desktop during a run kills the run's claude child, so sync:apps must not do it then.
 */
export const LIVE_RUN_WINDOW_MS = 10 * 60 * 1000;
export function isIrisRunLive(mtimesMs, now, windowMs = LIVE_RUN_WINDOW_MS) {
  return mtimesMs.some((t) => now - t < windowMs);
}

/** Parse `adb devices` output into the serials of devices in the "device" state. */
export function parseAdbDevices(out) {
  return out
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === "device")
    .map((parts) => parts[0]);
}

/**
 * PowerShell command to stop iris-desktop and its detached host node child cleanly.
 * Uses Get-Process piping + exit 0 because `Stop-Process -Name ... -ErrorAction SilentlyContinue`
 * leaves `$? = $false` (exit code 1) in Windows PowerShell 5.1 when iris-desktop is already stopped.
 */
export function stopDesktopAndHostCommand() {
  return [
    "Get-Process -Name iris-desktop -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue",
    "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*packages\\host\\dist\\cli.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }",
    "exit 0",
  ].join("; ");
}

