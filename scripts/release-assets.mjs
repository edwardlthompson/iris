#!/usr/bin/env node
// Builds the Android APK and the Windows installer for one release tag, from a clean checkout of that tag, and names
// them so the in-app updater can install them. Uploading is a separate step: it runs only with --upload. Publishing a
// release asset stays with the owner (docs/features/release-assets.md).
//
//   node scripts/release-assets.mjs --tag v0.7.0 [--out dist/release-assets] [--work <dir>] [--upload] [--skip-windows] [--keep]
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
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

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const REPO = "edwardlthompson/iris";
const JAVA_HOME = "C:/Program Files/Eclipse Adoptium/jdk-21.0.12.101-hotspot";

function parseArgs(argv) {
  const opts = {
    tag: "",
    out: join(ROOT, "dist", "release-assets"),
    // A short folder under the home directory: the checkout's node_modules paths must stay under Windows' path limit.
    work: join(homedir(), "iris-rel"),
    repo: REPO,
    javaHome: process.env.JAVA_HOME || JAVA_HOME,
    upload: false,
    skipWindows: false,
    keep: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--tag") opts.tag = argv[++i] ?? "";
    else if (arg === "--out") opts.out = resolve(argv[++i] ?? "");
    else if (arg === "--work") opts.work = resolve(argv[++i] ?? "");
    else if (arg === "--repo") opts.repo = argv[++i] ?? "";
    else if (arg === "--java-home") opts.javaHome = argv[++i] ?? "";
    else if (arg === "--upload") opts.upload = true;
    else if (arg === "--skip-windows") opts.skipWindows = true;
    else if (arg === "--keep") opts.keep = true;
    else throw new Error(`Unknown option: ${arg}`);
  }
  return opts;
}

/** Runs a command and stops the script when it fails. Windows tools are reached through cmd, which runs .cmd and .bat files. */
function run(cmd, args, { cwd = ROOT, env = process.env } = {}) {
  console.log(`\n> ${cmd} ${args.join(" ")}\n  (in ${cwd})`);
  const result = spawnSync(cmd, args, { cwd, env, stdio: "inherit" });
  if (result.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${result.status})`);
}

function runCmd(args, options) {
  run("cmd", ["/c", ...args], options);
}

function sha256(file) {
  return createHash("sha256").update(readFileSync(file)).digest("hex");
}

/** The newest apksigner on this PC, or null when the Android SDK is not installed. */
function findApksigner() {
  const sdk = process.env.ANDROID_HOME || join(process.env.LOCALAPPDATA ?? "", "Android", "Sdk");
  const dir = join(sdk, "build-tools");
  if (!existsSync(dir)) return null;
  const newest = readdirSync(dir).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).reverse();
  for (const version of newest) {
    const tool = join(dir, version, "apksigner.bat");
    if (existsSync(tool)) return tool;
  }
  return null;
}

function applyVersion(src, version) {
  // The version fields are set in this checkout only. The tag's own files, and the repo, are not changed.
  const edit = (path, change) => writeFileSync(path, change(readFileSync(path, "utf8")));
  edit(join(src, "apps", "phone", "android", "app", "build.gradle"), (t) => overrideGradleVersion(t, version));
  const desktop = join(src, "apps", "desktop", "src-tauri");
  edit(join(desktop, "tauri.conf.json"), (t) => overrideTauriVersion(t, version));
  edit(join(desktop, "Cargo.toml"), (t) => overrideCargoVersion(t, version));
  edit(join(src, "apps", "phone", "www", "app-version.js"), (t) => overrideAppVersion(t, version));
}

/**
 * Removes the checkout and its work folder. git's delete stops at Windows' path limit on deep node_modules paths, so a
 * failed delete is retried through the long-path prefix, then the worktree record is pruned.
 */
function removeCheckout(src, work) {
  const git = spawnSync("git", ["worktree", "remove", "--force", src], { cwd: ROOT, stdio: "inherit" });
  if (git.status !== 0 && existsSync(src)) {
    console.log("git could not delete the checkout (Windows path limit). Deleting it through the long-path prefix.");
    spawnSync("powershell", ["-NoProfile", "-Command", longPathRemoveScript(src)], { stdio: "inherit" });
  }
  spawnSync("git", ["worktree", "prune"], { cwd: ROOT, stdio: "inherit" });
  if (existsSync(src)) console.warn(`The checkout is still at ${src}. Delete it by hand, then run: git worktree prune`);
  else rmSync(work, { recursive: true, force: true });
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const version = versionFromTag(opts.tag);
  const names = assetNames(version);
  mkdirSync(opts.work, { recursive: true });
  const work = mkdtempSync(join(opts.work, `${version}-`));
  const src = join(work, "src");
  run("git", ["worktree", "add", "--detach", src, opts.tag]);
  try {
    applyVersion(src, version);
    runCmd(["pnpm", "install", "--frozen-lockfile"], { cwd: src });

    // `cap sync` copies the phone's web files and regenerates the git-ignored Capacitor plugin module that
    // settings.gradle includes. It does not run npm. The SDK path is per machine and git-ignored, so it is copied.
    const phone = join(src, "apps", "phone");
    runCmd(["pnpm", "exec", "cap", "sync", "android"], { cwd: phone });
    const android = join(phone, "android");
    const localProps = join(ROOT, "apps", "phone", "android", "local.properties");
    if (existsSync(localProps)) copyFileSync(localProps, join(android, "local.properties"));
    else console.warn("No local.properties in this repo, so the Android SDK comes from ANDROID_HOME.");
    if (!existsSync(join(android, "gradlew.bat"))) throw new Error(`The Gradle wrapper is missing in ${android}`);
    run("cmd", gradleArgs("assembleRelease"), {
      cwd: android,
      env: { ...process.env, JAVA_HOME: opts.javaHome },
    });
    const apk = join(android, "app", "build", "outputs", "apk", "release", "app-release.apk");
    if (!existsSync(apk)) throw new Error(`The Android build did not produce ${apk}`);
    const signer = findApksigner();
    if (signer) runCmd([signer, "verify", "--print-certs", apk]);
    else console.warn("apksigner was not found, so the APK signature was not checked.");

    mkdirSync(opts.out, { recursive: true });
    const files = [join(opts.out, names.apk)];
    copyFileSync(apk, files[0]);

    if (!opts.skipWindows) {
      const desktop = join(src, "apps", "desktop");
      const target = join(ROOT, "apps", "desktop", "src-tauri", "target");
      const nsis = join(target, "release", "bundle", "nsis");
      const started = Date.now();
      runCmd(["pnpm", "exec", "tauri", "build", "--bundles", "nsis"], {
        cwd: desktop,
        env: { ...process.env, CARGO_TARGET_DIR: target },
      });
      // Only an installer this build wrote counts: the bundle folder keeps the installers of earlier builds.
      const fresh = existsSync(nsis)
        ? readdirSync(nsis).filter((n) => statSync(join(nsis, n)).mtimeMs >= started - 2000)
        : [];
      const setup = pickInstaller(fresh, version);
      if (!setup) throw new Error(`The Windows build did not write an installer for ${version} in ${nsis}`);
      files.push(join(opts.out, names.windows));
      copyFileSync(join(nsis, setup), files[1]);
    }

    const sumsPath = join(opts.out, "SHA256SUMS.txt");
    writeFileSync(sumsPath, sha256Lines(files.map((f) => ({ name: basename(f), sha256: sha256(f) }))));
    console.log(`\nRelease ${opts.tag} assets in ${opts.out}:`);
    for (const f of [...files, sumsPath]) console.log(`  ${basename(f)}`);

    if (opts.upload) {
      run("gh", uploadArgs(opts.tag, [...files, sumsPath], opts.repo));
    } else {
      console.log("\nNot uploaded. Publishing is the owner's step. To publish these files:");
      console.log(`  gh ${uploadArgs(opts.tag, [...files, sumsPath], opts.repo).join(" ")}`);
    }
  } finally {
    if (opts.keep) console.log(`\nBuild checkout kept at ${src}`);
    else removeCheckout(src, work);
  }
}

main();
