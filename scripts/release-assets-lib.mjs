// Pure helpers for scripts/release-assets.mjs: the release version, the installer file names the phone's updater
// accepts, and the version fields the installers are built with. No I/O here, so the tests run without a build.

const TAG = /^v(\d+)\.(\d+)\.(\d+)$/;

/** "v0.7.0" → "0.7.0". Anything else is refused, so no installer is named for a tag the release does not use. */
export function versionFromTag(tag) {
  const m = TAG.exec(String(tag ?? "").trim());
  if (!m) throw new Error(`Not a release tag: ${tag} (expected vMAJOR.MINOR.PATCH, for example v0.7.0)`);
  const [major, minor, patch] = m.slice(1).map(Number);
  if (minor > 99 || patch > 99) throw new Error(`Release ${tag}: minor and patch must be 0 to 99`);
  return `${major}.${minor}.${patch}`;
}

/** The Android versionCode for a release: MAJOR × 10000 + MINOR × 100 + PATCH, so every later release is higher. */
export function androidVersionCode(version) {
  const [major, minor, patch] = String(version).split(".").map(Number);
  if (minor > 99 || patch > 99) throw new Error(`Version ${version}: minor and patch must be 0 to 99`);
  return major * 10000 + minor * 100 + patch;
}

/** The two installer names for a release. The phone's updater picks them by pattern (apps/phone/www/update-model.js). */
export function assetNames(version) {
  return {
    apk: `Iris-${version}-android.apk`,
    windows: `Iris-${version}-windows-x64-setup.exe`,
  };
}

/** Sets versionCode and versionName in the Android build file, keeping every other line. */
export function overrideGradleVersion(text, version) {
  return text
    .replace(/versionCode\s+\d+/, `versionCode ${androidVersionCode(version)}`)
    .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`);
}

/** Sets the top-level version in the Tauri config. */
export function overrideTauriVersion(text, version) {
  const conf = JSON.parse(text);
  return `${JSON.stringify({ ...conf, version }, null, 2)}\n`;
}

/**
 * Sets APP_VERSION in the phone UI's app-version.js. The installed app shows and compares this number in Settings →
 * About, so a build that leaves it at the old version keeps offering the same update.
 */
export function overrideAppVersion(text, version) {
  const pattern = /export const APP_VERSION = "[^"]*";/;
  if (!pattern.test(text)) throw new Error("app-version.js has no APP_VERSION line to set");
  return text.replace(pattern, `export const APP_VERSION = "${version}";`);
}

/** Sets the version in the [package] table of Cargo.toml, leaving dependency lines alone. */
export function overrideCargoVersion(text, version) {
  let inPackage = false;
  let done = false;
  return text
    .split("\n")
    .map((line) => {
      if (/^\s*\[/.test(line)) inPackage = /^\s*\[package\]\s*$/.test(line);
      if (inPackage && !done && /^version\s*=/.test(line)) {
        done = true;
        return `version = "${version}"`;
      }
      return line;
    })
    .join("\n");
}

/** SHA256SUMS.txt lines in the format `sha256sum` writes: the hash, two spaces, the file name. */
export function sha256Lines(entries) {
  return entries.map((e) => `${e.sha256}  ${e.name}\n`).join("");
}

/**
 * The gh arguments that add files to a release. --clobber is left out on purpose: a file already published is not
 * replaced by a second run. Replacing one takes a separate, deliberate command.
 */
export function uploadArgs(tag, files, repo) {
  return ["release", "upload", tag, ...files, "--repo", repo];
}

/** The Windows installer Tauri wrote for this version, or null. Tauri names it Iris_<version>_<arch>-setup.exe. */
export function pickInstaller(names, version) {
  const exact = new RegExp(`[_-]${version.replace(/\./g, "\\.")}[_-]`);
  const found = names.filter((n) => n.endsWith("-setup.exe") && exact.test(n)).sort();
  return found[0] ?? null;
}

/**
 * A PowerShell line that deletes a folder through the extended-length prefix. git's own delete stops at Windows' path
 * limit on deep node_modules paths, so the checkout is removed this way when git cannot.
 */
export function longPathRemoveScript(path) {
  return `Remove-Item -LiteralPath '\\\\?\\${path.replace(/'/g, "''")}' -Recurse -Force`;
}

/**
 * cmd arguments for the Gradle wrapper. The wrapper is named by path: this PC sets NoDefaultCurrentDirectoryInExePath,
 * so a bare `gradlew.bat` is not found in the folder cmd runs from.
 */
export function gradleArgs(task) {
  return ["/c", ".\\gradlew.bat", task];
}
