#!/usr/bin/env node
/**
 * One-command UI sync for Desktop (Windows Tauri) and all connected Android devices (adb).
 * Usage: pnpm sync:apps
 */
import { execFileSync, execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const run = (cmd, opts = {}) => execSync(cmd, { stdio: "inherit", cwd: root, ...opts });

console.log("==> 1/3 Syncing Capacitor & building Android debug APK...");
run("pnpm --filter ./apps/phone exec cap sync android");
run(process.platform === "win32" ? "apps\\phone\\android\\gradlew.bat -p apps\\phone\\android assembleDebug" : "./apps/phone/android/gradlew -p apps/phone/android assembleDebug");

const apk = join(root, "apps", "phone", "android", "app", "build", "outputs", "apk", "debug", "app-debug.apk");
if (existsSync(apk)) {
  try {
    const out = execFileSync("adb", ["devices"], { encoding: "utf8" });
    const serials = out
      .split(/\r?\n/)
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter((parts) => parts.length >= 2 && parts[1] === "device")
      .map((parts) => parts[0]);
    console.log(`==> 2/3 Installing APK on ${serials.length} connected Android device(s)...`);
    for (const s of serials) {
      console.log(`    Installing on ${s}...`);
      execFileSync("adb", ["-s", s, "install", "-r", apk], { stdio: "inherit" });
    }
  } catch (err) {
    console.warn("Skipping adb install:", err instanceof Error ? err.message : err);
  }
}

console.log("==> 3/3 Building & installing PC Desktop app...");
if (process.platform === "win32") {
  try {
    execSync("powershell -NoProfile -Command \"Stop-Process -Name iris-desktop -Force -ErrorAction SilentlyContinue\"", { stdio: "ignore" });
  } catch {}
}
run("pnpm --filter @iris/desktop build");
if (process.platform === "win32") {
  const setup = join(root, "apps", "desktop", "src-tauri", "target", "release", "bundle", "nsis", "Iris_0.4.0_x64-setup.exe");
  const installedExe = join(process.env.LOCALAPPDATA || "", "Iris", "iris-desktop.exe");
  if (existsSync(setup)) {
    run(`powershell -NoProfile -Command "Start-Process -FilePath '${setup}' -ArgumentList '/S' -Wait; Start-Process -FilePath '${installedExe}'"`);
  }
}
console.log("==> Done! All connected apps are synced.");
