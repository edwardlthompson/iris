#!/usr/bin/env node
/**
 * One-command UI sync for Desktop (Windows Tauri) and all connected Android devices (adb).
 * Usage: pnpm sync:apps
 *
 * Each device and the desktop step are attempted independently. Any failure is
 * reported and the script exits non-zero, so a partial sync is never reported as success.
 */
import { execFileSync, execSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { desktopInstallerName, isIrisRunLive, parseAdbDevices, readDesktopVersion, stopDesktopAndHostCommand } from "./sync-apps-lib.mjs";

const root = process.cwd();
const run = (cmd, opts = {}) => execSync(cmd, { stdio: "inherit", cwd: root, ...opts });
const failures = [];

/** True when an Iris prompt is running now, judged by recent writes to ~/.iris/stream. */
function irisRunIsLive() {
  const dir = join(homedir(), ".iris", "stream");
  if (!existsSync(dir)) return false;
  return isIrisRunLive(readdirSync(dir).map((f) => statSync(join(dir, f)).mtimeMs), Date.now());
}

console.log("==> 1/3 Syncing Capacitor & building Android release APK...");
run("pnpm --filter ./apps/phone exec cap sync android");
// Release, not debug: installed phones are signed with the release key, and Android refuses to update an
// app with a different signature (INSTALL_FAILED_UPDATE_INCOMPATIBLE). The release build signs with
// ~/.iris-release or the IRIS_UPLOAD_* env vars (see apps/phone/android/app/build.gradle).
run(process.platform === "win32" ? "apps\\phone\\android\\gradlew.bat -p apps\\phone\\android assembleRelease" : "./apps/phone/android/gradlew -p apps/phone/android assembleRelease");

const apk = join(root, "apps", "phone", "android", "app", "build", "outputs", "apk", "release", "app-release.apk");
if (!existsSync(apk)) {
  throw new Error(`Android release APK not found after build: ${apk}. Is the release keystore set up (~/.iris-release or IRIS_UPLOAD_* env vars)?`);
}

console.log("==> 2/3 Installing APK on connected Android devices...");
const serials = parseAdbDevices(execFileSync("adb", ["devices"], { encoding: "utf8" }));
if (serials.length === 0) {
  console.warn("    No Android devices in the 'device' state; skipping APK install.");
}
for (const s of serials) {
  console.log(`    Installing on ${s}...`);
  try {
    execFileSync("adb", ["-s", s, "install", "-r", apk], { stdio: "inherit" });
  } catch (err) {
    failures.push(`Android ${s}: ${err instanceof Error ? err.message : err}`);
  }
}

console.log("==> 3/3 Building & installing PC Desktop app...");
const version = readDesktopVersion(root);
const setup = join(root, "apps", "desktop", "src-tauri", "target", "release", "bundle", "nsis", desktopInstallerName("Iris", version));
if (process.platform === "win32" && irisRunIsLive()) {
  // Stopping iris-desktop would end the live run, so leave the desktop app alone and report it as not synced.
  failures.push("Desktop: skipped because an Iris run is in progress (~/.iris/stream was written in the last 10 minutes). Run pnpm sync:apps again when it finishes.");
} else {
  try {
    if (process.platform === "win32") {
      execFileSync("powershell", ["-NoProfile", "-Command", stopDesktopAndHostCommand()], { stdio: "ignore" });
    }
    run("pnpm --filter \"@iris/host...\" run build");
    run("pnpm --filter @iris/desktop build");
    if (process.platform === "win32") {
      const installedExe = join(process.env.LOCALAPPDATA || "", "Iris", "iris-desktop.exe");
      if (!existsSync(setup)) {
        throw new Error(`desktop installer not found after build: ${setup}`);
      }
      run(`powershell -NoProfile -Command "Start-Process -FilePath '${setup}' -ArgumentList '/S' -Wait; Start-Process -FilePath '${installedExe}'"`);
    }
  } catch (err) {
    failures.push(`Desktop: ${err instanceof Error ? err.message : err}`);
  }
}

if (failures.length > 0) {
  console.error("==> Sync finished with errors:");
  for (const f of failures) console.error(`    - ${f}`);
  process.exitCode = 1;
} else {
  console.log(`==> Done! Android (${serials.length} device(s)) and desktop ${version} are synced.`);
}
