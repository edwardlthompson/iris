// Tests for the release installer helpers. The names must be the ones the phone's in-app updater accepts (pickAsset in
// apps/phone/www/update-model.js), so the test checks them against that same function.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pickAsset } from "../apps/phone/www/update-model.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  androidVersionCode,
  assetNames,
  gradleArgs,
  longPathRemoveScript,
  overrideAppVersion,
  overrideCargoVersion,
  overrideGradleVersion,
  overrideTauriVersion,
  pickInstaller,
  sha256Lines,
  uploadArgs,
  versionFromTag,
} from "./release-assets-lib.mjs";

const REPO = "edwardlthompson/iris";

test("a release tag becomes its version, and anything else is refused", () => {
  assert.equal(versionFromTag("v0.7.0"), "0.7.0");
  assert.throws(() => versionFromTag("0.7.0"), /vMAJOR\.MINOR\.PATCH/);
  assert.throws(() => versionFromTag("v0.7"), /vMAJOR\.MINOR\.PATCH/);
  assert.throws(() => versionFromTag("v0.7.0-rc1"), /vMAJOR\.MINOR\.PATCH/);
});

test("the Android version code rises with every release, and passes the test phone's 504", () => {
  assert.equal(androidVersionCode("0.6.0"), 600);
  assert.equal(androidVersionCode("0.7.0"), 700);
  assert.ok(androidVersionCode("0.7.0") > 504);
  assert.ok(androidVersionCode("0.7.1") > androidVersionCode("0.7.0"));
  assert.throws(() => androidVersionCode("0.100.0"), /0 to 99/);
});

test("the asset names are the ones the in-app updater accepts for each platform", () => {
  const names = assetNames("0.7.0");
  const url = (name) => `https://github.com/${REPO}/releases/download/v0.7.0/${name}`;
  const assets = [names.apk, names.windows].map((name) => ({
    name,
    browser_download_url: url(name),
    size: 1,
  }));
  assert.equal(pickAsset(assets, "android")?.name, names.apk);
  assert.equal(pickAsset(assets, "windows")?.name, names.windows);
});

test("the Android build takes the release's version name and code", () => {
  const gradle = [
    "android {",
    "    defaultConfig {",
    "        versionCode 504",
    '        versionName "0.6.0"',
    "    }",
    "}",
    "",
  ].join("\n");
  const out = overrideGradleVersion(gradle, "0.7.0");
  assert.match(out, /^ {8}versionCode 700$/m);
  assert.match(out, /^ {8}versionName "0.7.0"$/m);
  assert.equal(out.split("\n").length, gradle.split("\n").length);
});

test("the desktop build takes the release's version in the Tauri config and the crate", () => {
  const conf = `${JSON.stringify({ productName: "Iris", version: "0.6.0", bundle: { active: true } }, null, 2)}\n`;
  const tauri = JSON.parse(overrideTauriVersion(conf, "0.7.0"));
  assert.equal(tauri.version, "0.7.0");
  assert.equal(tauri.productName, "Iris");
  const cargo = '[package]\nname = "iris-desktop"\nversion = "0.6.0"\nedition = "2021"\n\n[dependencies]\nserde = "1"\n';
  const out = overrideCargoVersion(cargo, "0.7.0");
  assert.match(out, /^version = "0.7.0"$/m);
  assert.match(out, /^serde = "1"$/m, "a dependency's own version line is left alone");
});

test("the checksum file lists each asset's SHA-256 in the usual two-space format", () => {
  assert.equal(
    sha256Lines([
      { name: "Iris-0.7.0-android.apk", sha256: "ab".repeat(32) },
      { name: "Iris-0.7.0-windows-x64-setup.exe", sha256: "cd".repeat(32) },
    ]),
    `${"ab".repeat(32)}  Iris-0.7.0-android.apk\n${"cd".repeat(32)}  Iris-0.7.0-windows-x64-setup.exe\n`,
  );
});

test("the upload adds files to the tag and never replaces one already published", () => {
  const args = uploadArgs("v0.7.0", ["dist/a.apk", "dist/SHA256SUMS.txt"], REPO);
  assert.deepEqual(args, [
    "release",
    "upload",
    "v0.7.0",
    "dist/a.apk",
    "dist/SHA256SUMS.txt",
    "--repo",
    REPO,
  ]);
  assert.ok(!args.includes("--clobber"));
});

test("the Windows installer is the one Tauri wrote for this version, not an older one in the same folder", () => {
  const names = ["Iris_0.6.0_x64-setup.exe", "Iris_0.7.0_x64-setup.exe", "Iris_0.7.0_x64.msi", "bundle.log"];
  assert.equal(pickInstaller(names, "0.7.0"), "Iris_0.7.0_x64-setup.exe");
  assert.equal(pickInstaller(["Iris_0.6.0_x64-setup.exe"], "0.7.0"), null);
});

test("a checkout that git cannot delete is removed through the long-path prefix, with quotes escaped", () => {
  assert.equal(
    longPathRemoveScript("C:\\a\\it's\\src"),
    "Remove-Item -LiteralPath '\\\\?\\C:\\a\\it''s\\src' -Recurse -Force",
  );
});

test("the Gradle wrapper is named by path, so cmd finds it when the current folder is not searched", () => {
  assert.deepEqual(gradleArgs("assembleRelease"), ["/c", ".\\gradlew.bat", "assembleRelease"]);
});

test("the phone UI's APP_VERSION takes the release's version, so Settings → About shows the number that was installed", () => {
  const appVersion = 'export const APP_VERSION = "0.9.5"; // x-release-please-version\nexport const UI_VERSION = 206;\n';
  assert.equal(
    overrideAppVersion(appVersion, "0.9.7"),
    'export const APP_VERSION = "0.9.7"; // x-release-please-version\nexport const UI_VERSION = 206;\n',
  );
  assert.throws(() => overrideAppVersion("export const UI_VERSION = 206;\n", "0.9.7"), /no APP_VERSION/);
});

test("the version sources in the repo agree, so a tag cannot ship an app that reports an older version", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const manifest = JSON.parse(readFileSync(join(root, ".release-please-manifest.json"), "utf8"))["."].trim();
  const tauri = JSON.parse(readFileSync(join(root, "apps/desktop/src-tauri/tauri.conf.json"), "utf8")).version;
  const cargo = /\[package\][^[]*?^version\s*=\s*"([^"]+)"/m.exec(
    readFileSync(join(root, "apps/desktop/src-tauri/Cargo.toml"), "utf8"),
  )?.[1];
  const ui = /export const APP_VERSION = "([^"]+)"/.exec(
    readFileSync(join(root, "apps/phone/www/app-version.js"), "utf8"),
  )?.[1];
  assert.deepEqual({ tauri, cargo, ui }, { tauri: manifest, cargo: manifest, ui: manifest });
});
