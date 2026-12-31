// Tests for the pnpm sync:apps helpers. They guard the bug where the installer name was hardcoded to 0.4.0, so the
// desktop install was silently skipped after the release moved to 1.0.0.
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { desktopInstallerName, isIrisRunLive, LIVE_RUN_WINDOW_MS, parseAdbDevices, readDesktopVersion, stopDesktopAndHostCommand } from "./sync-apps-lib.mjs";

test("isIrisRunLive is true when a stream file was written inside the window", () => {
  const now = 1_000_000_000;
  assert.equal(isIrisRunLive([now - 60_000], now), true);
  assert.equal(isIrisRunLive([now - 60_000, now - 3 * LIVE_RUN_WINDOW_MS], now), true);
});

test("isIrisRunLive is false when every stream file is older than the window", () => {
  const now = 1_000_000_000;
  assert.equal(isIrisRunLive([now - LIVE_RUN_WINDOW_MS - 1], now), false);
  assert.equal(isIrisRunLive([], now), false);
});

test("readDesktopVersion reads the version from tauri.conf.json", () => {
  const root = mkdtempSync(join(tmpdir(), "sync-apps-"));
  mkdirSync(join(root, "apps", "desktop", "src-tauri"), { recursive: true });
  writeFileSync(join(root, "apps", "desktop", "src-tauri", "tauri.conf.json"), JSON.stringify({ version: "1.2.3" }));
  assert.equal(readDesktopVersion(root), "1.2.3");
});

test("readDesktopVersion fails loudly when the version is missing", () => {
  const root = mkdtempSync(join(tmpdir(), "sync-apps-"));
  mkdirSync(join(root, "apps", "desktop", "src-tauri"), { recursive: true });
  writeFileSync(join(root, "apps", "desktop", "src-tauri", "tauri.conf.json"), JSON.stringify({}));
  assert.throws(() => readDesktopVersion(root), /no version/);
});

test("desktopInstallerName matches Tauri's NSIS output for the current version", () => {
  assert.equal(desktopInstallerName("Iris", "1.0.0"), "Iris_1.0.0_x64-setup.exe");
});

test("parseAdbDevices keeps only devices in the 'device' state", () => {
  const out = [
    "List of devices attached",
    "TABLET_SERIAL\tdevice",
    "PHONE_SERIAL\tdevice",
    "ABC123\toffline",
    "XYZ999\tunauthorized",
    "",
  ].join("\n");
  assert.deepEqual(parseAdbDevices(out), ["TABLET_SERIAL", "PHONE_SERIAL"]);
});

test("parseAdbDevices returns nothing when no devices are attached", () => {
  assert.deepEqual(parseAdbDevices("List of devices attached\n\n"), []);
});

test("stopDesktopAndHostCommand pipelines Get-Process and ends with exit 0 for PowerShell 5.1", () => {
  const cmd = stopDesktopAndHostCommand();
  assert.match(cmd, /Get-Process -Name iris-desktop/);
  assert.match(cmd, /packages\\host\\dist\\cli\.js/);
  assert.match(cmd, /exit 0$/);
});

