// Release loop for the phone app: changed www or Android sources in, a verified build installed on both test devices out.
// Every check is a pure function, exported and covered by apps/phone/src/release-loop.test.ts.
// Each one encodes a failure that already happened; docs/features/phone-release-loop.md lists them with their tests.
// Usage, from apps/phone:  node tools/release-loop.mjs [--force] [--no-install] [--no-probe]
//   --force       rebuild and reinstall even when nothing changed
//   --no-install  build and verify only; touches no device
//   --no-probe    install, but skip the check on the phone
import { createHash, randomBytes } from "node:crypto";
import { connect as netConnect } from "node:net";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const PHONE = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const REPO = resolve(PHONE, "../..");
const WWW = join(PHONE, "www");
const ANDROID = join(PHONE, "android");
const ASSETS = join(ANDROID, "app/src/main/assets/public");
const APK = join(ANDROID, "app/build/outputs/apk/release/app-release.apk");
// Everything the loop writes lives in the Android build folder, which apps/phone/android/.gitignore already ignores.
export const OUTPUT_DIR = join(ANDROID, "app/build/release-loop");
const STATE_FILE = join(OUTPUT_DIR, "state.json");
const GRADLE_DISTS = join(homedir(), ".gradle", "wrapper", "dists");
const ADB = process.env.ADB ?? "C:/Users/edwar/AppData/Local/Android/Sdk/platform-tools/adb.exe";
const JAVA_HOME =
  process.env.JAVA_HOME ?? "C:/Program Files/Eclipse Adoptium/jdk-21.0.12.101-hotspot";
const BUILD_TOOLS = "C:/Users/edwar/AppData/Local/Android/Sdk/build-tools";
// The Iris host has no plain HTTP route: a GET to any path, /health included, never gets an answer.
export const HOST_PORT = 7842;
const PROBE_PORT = 9444;

export const PACKAGE = "com.edwardlthompson.iris";
// The two test devices. Their serials are read from devices.local.json beside this file. That file is git-ignored, so the
// serials never enter the repository. Each machine writes it once, as {"phone": "<serial>", "tablet": "<serial>"}.
export const DEVICES = loadDeviceSerials();
function loadDeviceSerials() {
  try {
    const raw = JSON.parse(readFileSync(new URL("./devices.local.json", import.meta.url), "utf8"));
    return { phone: String(raw.phone ?? ""), tablet: String(raw.tablet ?? "") };
  } catch {
    return { phone: "", tablet: "" };
  }
}
// Fails early, with the fix, when the serials have not been written on this machine.
function requireLocalDevices() {
  if (!DEVICES.phone || !DEVICES.tablet) {
    throw new Error(
      'Write both serials to apps/phone/tools/devices.local.json as {"phone": "<serial>", "tablet": "<serial>"}.',
    );
  }
}
export const RELEASE_CERT_SHA256 =
  "026082f42eca7b18bd169b28a6ff8fdb61b1e291653e8478e9745f701b6f919f";
export const CORDOVA_FILES = ["cordova.js", "cordova_plugins.js"];
// The host's live pairing record (~/.iris/pair-code.json). A copy in www would ship inside the APK,
// so it is never copied into the bundle, and a copy left there by an earlier build is reported as stale.
export const NEVER_SHIP = ["pair-code.json"];
// Drift that predates the loop. The loop reports it and leaves the bundle copy alone.
export const KNOWN_DRIFT = {
  "venice-models.json": "drift predates the loop; the bundle copy is left alone",
};
export const SCREENSHOT_FLOOR_BYTES = 30_000;
// Gradle's outputs, the copied bundle and caches are never build inputs. Every other file under android/ is one, including
// the variables and Capacitor files the build applies. A change to any input must rebuild.
const NOT_BUILD_INPUT = [
  /^(?:[^/]+\/)?build\//,
  /^\.gradle\//,
  /^\.idea\//,
  /^app\/\.cxx\//,
  /^app\/src\/main\/assets\//,
];
const TOOL_TEST = "src/release-loop.test.ts";
export const VITEST_ENTRY = join(PHONE, "node_modules", "vitest", "vitest.mjs");

export function hashBytes(input) {
  return createHash("sha256").update(input).digest("hex");
}

// One hash over many named inputs. Changing any input, renaming one, or adding one changes it.
export function fingerprint(entries) {
  return hashBytes(
    Object.keys(entries)
      .sort()
      .map((k) => `${k}\0${entries[k]}\n`)
      .join(""),
  );
}

export function listFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile()) out.push(relative(root, full).split("\\").join("/"));
    }
  };
  walk(root);
  return out.sort();
}

// Commands that broke something before. Every command the loop runs passes through this list.
const FORBIDDEN = [
  [/sync:apps/, "pnpm sync:apps force-stops the desktop app and installs on every device"],
  [/\btypecheck\b/, "pnpm typecheck writes into packages/host/dist; use npx tsc --noEmit instead"],
  [
    /\btsc\b.*\s(-b|--build)(\s|$)/,
    "tsc -b writes into packages/host/dist; use npx tsc --noEmit instead",
  ],
  [/\btaskkill\b/i, "the loop never stops processes; stopping the host needs the owner's approval"],
  [
    /dist[\\/]cli\.js/,
    "the loop never starts or stops the Iris host; a restart needs the owner's approval",
  ],
];

export function assertAllowedCommand(command) {
  for (const [pattern, reason] of FORBIDDEN) {
    if (pattern.test(command)) throw new Error(`Refused: ${reason}. Command: ${command}`);
  }
}

export function assertSerial(serial) {
  if (typeof serial !== "string" || !/^[A-Za-z0-9._:-]{4,}$/.test(serial)) {
    throw new Error(`Refused: adb needs one exact device serial, got ${JSON.stringify(serial)}`);
  }
}

export function adbArgs(serial, args) {
  assertSerial(serial);
  for (const arg of args) {
    if (/^\/sdcard(\/|$)/i.test(arg)) {
      throw new Error(`Refused: Git Bash rewrites ${arg}; push from a local path or use exec-out`);
    }
  }
  return ["-s", serial, ...args];
}

export function parseAdbDevices(text) {
  const map = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^(\S+)\s+(\S+)$/.exec(line.trim());
    if (m && !m[1].startsWith("*") && m[1] !== "List") map[m[1]] = m[2];
  }
  return map;
}

export function requireDevices(map, serials) {
  const problems = [];
  for (const serial of serials) {
    if (!(serial in map)) problems.push(`${serial} is not connected`);
    else if (map[serial] !== "device") problems.push(`${serial} is ${map[serial]}`);
  }
  return { ok: problems.length === 0, problems };
}

// The WebView exposes one debugging socket per process. Pick the one for the app's current pid, never the first one listed.
export function pickDevtoolsSocket(procNetUnix, pid) {
  for (const m of String(procNetUnix).matchAll(/webview_devtools_remote_(\d+)/g)) {
    if (Number(m[1]) === Number(pid)) return `webview_devtools_remote_${m[1]}`;
  }
  return null;
}

// Pairing must answer under a second (the project's timing rule). A slower answer is not safe to install against.
export const HOST_FAST_MS = 1000;
// The phone gives up on a pairing after 8 s, so a host silent this long counts as hung.
export const HOST_HUNG_MS = 8000;

/** `opened` means the host answered the upgrade with 101; `ms` is how long that took. */
export function classifyHostSocket({
  opened = false,
  ms = 0,
  timedOut = false,
  refused = false,
} = {}) {
  if (timedOut) return "hung";
  if (refused) return "down";
  if (!opened) return "error";
  return ms <= HOST_FAST_MS ? "up" : "slow";
}

/**
 * Opens the socket the phone uses and times the host's answer to a WebSocket upgrade. The host never answers plain
 * HTTP, so a GET to any path would time out on a healthy host. The upgrade is the honest check.
 */
export function probeHostSocket({
  host = "127.0.0.1",
  port = HOST_PORT,
  timeoutMs = HOST_HUNG_MS,
} = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    let seen = "";
    let settled = false;
    let timer;
    const sock = netConnect({ host, port });
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      sock.destroy();
      resolve(result);
    };
    timer = setTimeout(() => finish(classifyHostSocket({ timedOut: true })), timeoutMs);
    sock.on("connect", () => {
      sock.write(
        `GET / HTTP/1.1\r\nHost: ${host}:${port}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n` +
          `Sec-WebSocket-Key: ${randomBytes(16).toString("base64")}\r\nSec-WebSocket-Version: 13\r\n\r\n`,
      );
    });
    sock.on("data", (chunk) => {
      seen += chunk.toString("latin1");
      const eol = seen.indexOf("\r\n");
      if (eol < 0) return;
      finish(
        classifyHostSocket({
          opened: /^HTTP\/1\.1 101 /.test(seen.slice(0, eol)),
          ms: Date.now() - started,
        }),
      );
    });
    sock.on("error", (err) =>
      finish(classifyHostSocket({ refused: err?.code === "ECONNREFUSED" })),
    );
    sock.on("close", () => finish(classifyHostSocket({ opened: false })));
  });
}

export function classifyDeviceState(connDotClass) {
  return /\bok\b/.test(String(connDotClass ?? "")) ? "connected" : "blocked";
}

export function classifyScreenshot(byteLength) {
  return byteLength < SCREENSHOT_FLOOR_BYTES ? "check-by-eye" : "ok";
}

// Taps go only to navigation controls named here. The deny-list catches the words that change settings, power, pairing or the install.
const TAP_DENY =
  /remote|access|restart|pair|shut|power|reset|delete|forget|stop|sign\s*out|log\s*out|turn\s*off|disable|uninstall|install|remove|clear|wipe|erase|revoke|kill|quit|exit/i;
const TAP_ALLOW =
  /^(settings|models?|routing|budget|leaderboard|tasks?|images?|chat|costs?|ladder|legend|names|lines|options|back|close|done|cancel|open)\b/i;

export function shouldTapControl({ tag, type, text } = {}) {
  if (tag !== "BUTTON") return false;
  if (type === "checkbox" || type === "radio") return false;
  const label = String(text ?? "").trim();
  if (TAP_DENY.test(label)) return false;
  return TAP_ALLOW.test(label);
}

// The phone's service worker serves its cached shell until UI_VERSION changes, so changed files need a higher version.
export function checkVersionBump({ previousHash, currentHash, previousVersion, currentVersion }) {
  if (previousHash === undefined) return { ok: true, reason: "first run: nothing to compare with" };
  if (previousHash === currentHash) return { ok: true, reason: "shipped files unchanged" };
  if (currentVersion > previousVersion) {
    return { ok: true, reason: `shipped files changed and UI_VERSION rose to ${currentVersion}` };
  }
  return {
    ok: false,
    reason: `shipped files changed but UI_VERSION is still ${currentVersion}; the phone would keep its cached shell. Bump UI_VERSION and the sw.js cache together.`,
  };
}

// Reads the version strictly: a renamed or reformatted constant must stop the loop, not read as NaN.
export function readUiVersion(text) {
  const m = /export const UI_VERSION = (\d+);/.exec(String(text));
  if (!m) throw new Error("app-version.js has no `export const UI_VERSION = <number>;` line");
  return Number(m[1]);
}

export function readVersionCode(gradleText) {
  const m = /^\s*versionCode\s+(\d+)\s*$/m.exec(String(gradleText));
  if (!m) throw new Error("android/app/build.gradle has no `versionCode <number>` line");
  return Number(m[1]);
}

// Skips the build and the install only when every input matches the last install, the Gradle version included.
// One difference rebuilds.
export function isUpToDate({
  state,
  combined,
  nativeHash,
  apkSha256,
  apkExists,
  gradle,
  force = false,
}) {
  if (force || !state) return false;
  return (
    Boolean(apkExists) &&
    state.combined === combined &&
    state.nativeHash === nativeHash &&
    state.apkSha256 === apkSha256 &&
    state.gradle === gradle
  );
}

// Freshness is decided by checkApkBundle, not by file times: Gradle may correctly leave an up-to-date APK untouched.
export function classifyBuildResult({ exitCode, apkExists }) {
  if (exitCode !== 0)
    return { ok: false, reason: `Gradle exited ${exitCode}; nothing is installed` };
  if (!apkExists) return { ok: false, reason: "Gradle reported success but no APK exists" };
  return {
    ok: true,
    reason: "Gradle succeeded; freshness is checked against www by checkApkBundle",
  };
}

export function checkSigner(apksignerText, expected = RELEASE_CERT_SHA256) {
  const m = /Signer #1 certificate SHA-256 digest:\s*([0-9a-fA-F]{64})/.exec(String(apksignerText));
  if (!m) return { ok: false, reason: "apksigner printed no certificate digest" };
  const digest = m[1].toLowerCase();
  if (digest !== expected)
    return { ok: false, reason: `signed with ${digest}, not the release certificate` };
  return { ok: true, reason: "signed with the release certificate" };
}

// dumpsys lists every package; only the block under our package header counts.
export function checkInstalledVersion(dumpsysText, expectedVersionCode) {
  const text = String(dumpsysText);
  const start = text.indexOf(`Package [${PACKAGE}]`);
  if (start < 0) return { ok: false, found: null, reason: "package not listed by dumpsys" };
  const rest = text.slice(start + 1);
  const next = rest.indexOf("Package [");
  const block = next < 0 ? rest : rest.slice(0, next);
  const m = /versionCode=(\d+)/.exec(block);
  const found = m ? Number(m[1]) : null;
  return {
    ok: found === Number(expectedVersionCode),
    found,
    reason:
      found === Number(expectedVersionCode)
        ? "installed build matches"
        : `installed versionCode ${found}, expected ${expectedVersionCode}`,
  };
}

// A run installs and probes unless told not to. --no-install touches no device at all.
export function planRun(argv) {
  const install = !argv.includes("--no-install");
  return {
    force: argv.includes("--force"),
    install,
    probe: install && !argv.includes("--no-probe"),
  };
}

// What the guards check for a run. A build-only run needs neither the host nor a device, so it checks neither.
// An install run always checks the host, because a device cannot pair with a host that is not answering.
export function guardSteps(plan) {
  return { hostProbe: plan.probe || plan.install, devices: plan.install };
}

/** An install goes out only while the host answers. A device cannot pair with a host that does not, so a build would ship unusable. */
export function installGate(hostState) {
  if (hostState === "up") return null;
  return `the Iris host is ${hostState}, so a device could not pair after an install; nothing was installed. Check the host, then run the loop again`;
}

/** Each checked device must be connected to the host. A device that is not is named, and the run fails. */
export function pairingProblems(results) {
  if (!results.length) return ["no device was checked"];
  return results
    .filter((r) => r.state !== "connected")
    .map(
      (r) =>
        `${r.role} ${r.serial} is not connected to the host (${r.state}). If Iris shows the pairing form, enter the 6-digit code from the host and tap Pair, then run the loop again`,
    );
}

/** A device's probe reads its WebView only through its own forward. If the forward did not take, the port may belong to another device, so nothing is read. */
export function forwardProblem(result, serial) {
  if (result.code === 0) return null;
  return `the port forward to ${serial} failed (${String(result.stderr ?? "").trim() || "no detail"}); nothing was read from that device`;
}

export function shippedFiles(names) {
  return names.filter((name) => !CORDOVA_FILES.includes(name) && !NEVER_SHIP.includes(name)).sort();
}

export function driftReport({ www, assets }) {
  const changed = [];
  const missing = [];
  const known = [];
  for (const [name, hash] of Object.entries(www)) {
    if (!(name in assets)) missing.push(name);
    else if (assets[name] !== hash) (name in KNOWN_DRIFT ? known : changed).push(name);
  }
  return { changed, missing, known };
}

// Files left in the bundle after their www source was removed. Cordova files are assets-only and legitimate.
export function staleBundleFiles({ assetNames, shipped }) {
  const want = new Set(shipped);
  return assetNames.filter((n) => !want.has(n) && !CORDOVA_FILES.includes(n)).sort();
}

export function checkLineEndings({ path, headText, workText }) {
  const headCrlf = String(headText).includes("\r\n");
  const workCrlf = String(workText).includes("\r\n");
  return { ok: !headCrlf || workCrlf, path };
}

// Reads the output of `git cat-file --batch`: one entry per requested object, in request order. Each entry is a header,
// the file's bytes, then a newline. Bytes are counted, never searched for, so file text cannot pass for a header.
// A file missing from HEAD has a header with no size and comes back as null.
export function parseCatFileBatch(output, objects) {
  const buf = Buffer.isBuffer(output) ? output : Buffer.from(output);
  const found = new Map();
  let pos = 0;
  for (const object of objects) {
    const eol = buf.indexOf(0x0a, pos);
    if (eol < 0) throw new Error("git cat-file output ended early");
    const header = buf.toString("utf8", pos, eol);
    pos = eol + 1;
    const m = /^[0-9a-f]{40,64} \w+ (\d+)$/.exec(header);
    if (!m) {
      found.set(object, null);
      continue;
    }
    const size = Number(m[1]);
    if (pos + size + 1 > buf.length) throw new Error("git cat-file output ended early");
    found.set(object, buf.toString("utf8", pos, pos + size));
    pos += size + 1;
  }
  return found;
}

// The configuration cache saved about 0.3 s per www-only build and left every APK entry unchanged. The build cache and
// parallel mode measured no gain, so they stay off. The options go here, not in gradle.properties, so Android Studio is unaffected.
export function gradleBuildArgs() {
  return ["assembleRelease", "--console=plain", "-Dorg.gradle.configuration-cache=true"];
}

// The local vitest, run by node directly. Going through npx and cmd.exe measured 1.2 to 3 s slower per run.
export function vitestCommand(files) {
  return { file: process.execPath, args: [VITEST_ENTRY, "run", ...files] };
}

const TRANSIENT_CODES = ["EINVAL", "EBUSY", "EPERM"];

// Retries the transient Windows file errors seen while copying into the bundle. Any other error is thrown at once.
export async function withRetry(
  fn,
  {
    attempts = 4,
    delayMs = 250,
    codes = TRANSIENT_CODES,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = {},
) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= attempts || !codes.includes(err?.code)) throw err;
      await sleep(delayMs * attempt);
    }
  }
}

// Relative module specifiers in a source file: import/export ... from "./x.js", import("./x.js"), import "./x.js".
export function relativeImports(source) {
  const out = [];
  for (const m of String(source).matchAll(
    /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)["'](\.{1,2}\/[^"']+)["']/g,
  ))
    out.push(m[1]);
  return out;
}

// Maps each module to the modules that import it directly. Paths resolve from the importer's own folder.
export function buildImporters(sources) {
  const importers = new Map();
  for (const [name, source] of Object.entries(sources)) {
    for (const spec of relativeImports(source)) {
      const target = posix.normalize(posix.join(posix.dirname(name), spec));
      importers.set(target, [...(importers.get(target) ?? []), name].sort());
    }
  }
  return importers;
}

// Every module a change can reach: the changed modules, and every module that imports them, directly or through others.
export function affectedModules(changed, importers) {
  const seen = new Set();
  const queue = [...changed];
  while (queue.length) {
    const file = queue.shift();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const importer of importers.get(file) ?? []) queue.push(importer);
  }
  return [...seen].sort();
}

// Runs the tests that mention any module a changed file can reach, plus any test file that changed itself. A changed file
// that no reachable module is mentioned by means we cannot tell what it affects, so the full suite runs.
export function pickTargetedTests(changed, tests, changedTests = [], importers = new Map()) {
  if (changed.length === 0 && changedTests.length === 0)
    return { mode: "none", files: [], unmapped: [] };
  const files = new Set(changedTests.filter((t) => tests.has(t)));
  const unmapped = [];
  for (const file of changed) {
    const reach = affectedModules([file], importers);
    let hit = false;
    for (const [name, text] of tests) {
      // A file is named by its path or by its name alone, as in join(www, "css", "images-tab.css").
      if (reach.some((m) => text.includes(m) || text.includes(posix.basename(m)))) {
        files.add(name);
        hit = true;
      }
    }
    if (!hit) unmapped.push(file);
  }
  return { mode: unmapped.length ? "full" : "targeted", files: [...files].sort(), unmapped };
}

// What changed since the last green test run. With no green run recorded, every input counts as changed.
export function changedInputs({ shipped, hashes, testHashes, toolHash, green }) {
  const changedShipped = green
    ? shipped.filter((n) => green.hashes?.[n] !== hashes[n])
    : [...shipped];
  const changedTests = green
    ? Object.keys(testHashes).filter((k) => green.testHashes?.[k] !== testHashes[k])
    : Object.keys(testHashes);
  // An edited loop must rerun its own tests, or a broken guard could ship unnoticed.
  if (!green || green.toolHash !== toolHash) changedTests.push(TOOL_TEST);
  return { changedShipped, changedTests };
}

export function pythonCommand() {
  for (const cmd of ["python3", "python", "py"]) {
    try {
      execFileSync(cmd, ["--version"], { stdio: "ignore", windowsHide: true });
      return cmd;
    } catch {
      // not this one; try the next name
    }
  }
  throw new Error("No Python found; the APK bundle check needs one");
}

const APK_LIST_SCRIPT = [
  "import sys, json, zipfile, hashlib",
  "z = zipfile.ZipFile(sys.argv[1])",
  "out = {}",
  "for n in z.namelist():",
  "    if n.startswith('assets/public/'):",
  "        out[n[len('assets/public/'):]] = hashlib.sha256(z.read(n)).hexdigest()",
  "print(json.dumps(out))",
].join("\n");

// Compares the APK's bundled phone files with the expected hashes. A stale APK fails here even when Gradle reported success.
export function checkApkBundle({ apkPath, expectedHashes }) {
  const listed = JSON.parse(
    execFileSync(pythonCommand(), ["-I", "-c", APK_LIST_SCRIPT, apkPath], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    }),
  );
  const mismatched = [];
  const missing = [];
  for (const [name, hash] of Object.entries(expectedHashes)) {
    if (!(name in listed)) missing.push(name);
    else if (listed[name] !== hash) mismatched.push(name);
  }
  const extra = Object.keys(listed)
    .filter((n) => !(n in expectedHashes) && !CORDOVA_FILES.includes(n) && !(n in KNOWN_DRIFT))
    .sort();
  return {
    ok: mismatched.length === 0 && missing.length === 0 && extra.length === 0,
    mismatched,
    missing,
    extra,
  };
}

// True for each file the Gradle build reads. Gradle's outputs, the copied bundle and the generated caches are left out.
export function isBuildInput(rel) {
  return !NOT_BUILD_INPUT.some((re) => re.test(rel));
}

// Walks android/ without entering the excluded folders, so no build output is ever read.
function listBuildInputs(root) {
  const out = [];
  const walk = (dir, rel) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const name = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (isBuildInput(`${name}/`)) walk(join(dir, entry.name), name);
      } else if (entry.isFile() && isBuildInput(name)) {
        out.push(name);
      }
    }
  };
  walk(root, "");
  return out.sort();
}

export function nativeHashes() {
  const out = {};
  for (const rel of listBuildInputs(ANDROID)) {
    out[rel] = hashBytes(readFileSync(join(ANDROID, rel)));
  }
  return out;
}

export function parseWrapperVersion(propertiesText) {
  const m = /gradle-(\d+(?:\.\d+)+)-(?:bin|all)\.zip/.exec(String(propertiesText));
  return m ? m[1] : null;
}

function compareVersions(a, b) {
  const pa = String(a).split(".").map(Number);
  const pb = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

// Finds Gradle installs in the wrapper's cache. Layout: dists/gradle-<v>-bin/<hash>/gradle-<v>/bin/gradle.bat
export function scanGradleCache(distsRoot) {
  const found = [];
  if (!existsSync(distsRoot)) return found;
  for (const dist of readdirSync(distsRoot, { withFileTypes: true })) {
    if (!dist.isDirectory() || !/^gradle-.+-bin$/.test(dist.name)) continue;
    for (const hash of readdirSync(join(distsRoot, dist.name), { withFileTypes: true })) {
      if (!hash.isDirectory()) continue;
      const hashDir = join(distsRoot, dist.name, hash.name);
      for (const inner of readdirSync(hashDir, { withFileTypes: true })) {
        const m = /^gradle-(\d+(?:\.\d+)+)$/.exec(inner.name);
        const bat = join(hashDir, inner.name, "bin", "gradle.bat");
        if (m && inner.isDirectory() && existsSync(bat)) found.push({ version: m[1], bat });
      }
    }
  }
  return found;
}

// Prefers the wrapper's exact version. Otherwise uses a cached install from the same release line (8.14.x),
// never a newer major version. With none cached, gradlew.bat downloads the declared version.
export function chooseGradle({ declaredVersion, cached }) {
  if (!declaredVersion) throw new Error("gradle-wrapper.properties names no Gradle version");
  const exact = cached.find((c) => c.version === declaredVersion);
  if (exact)
    return {
      bat: exact.bat,
      version: exact.version,
      matchesWrapper: true,
      note: `Gradle ${exact.version}, the wrapper's version`,
    };
  const line = declaredVersion.split(".").slice(0, 2).join(".");
  const sameLine = cached
    .filter((c) => c.version.split(".").slice(0, 2).join(".") === line)
    .sort((a, b) => compareVersions(b.version, a.version));
  if (sameLine.length) {
    const pick = sameLine[0];
    return {
      bat: pick.bat,
      version: pick.version,
      matchesWrapper: false,
      note: `wrapper asks for ${declaredVersion}, not cached; built with cached ${pick.version} from the same release line`,
    };
  }
  return {
    bat: null,
    version: declaredVersion,
    matchesWrapper: true,
    note: `no cached Gradle ${line}.x; gradlew.bat downloads ${declaredVersion}`,
  };
}

// ---- runners: every command goes through runFile, so the FORBIDDEN list always applies ----

function runFile(file, args, { cwd, env, timeoutMs = 900_000 } = {}) {
  assertAllowedCommand([file, ...args].join(" "));
  return new Promise((resolveRun) => {
    execFile(
      file,
      args,
      {
        cwd,
        env: { ...process.env, ...env },
        encoding: "buffer",
        maxBuffer: 256 * 1024 * 1024,
        timeout: timeoutMs,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const code = error ? (typeof error.code === "number" ? error.code : 1) : 0;
        resolveRun({
          code,
          raw: stdout ?? Buffer.alloc(0),
          stdout: String(stdout ?? ""),
          stderr: String(stderr ?? ""),
        });
      },
    );
  });
}

const adb = (serial, args) => runFile(ADB, adbArgs(serial, args));
const cmdRun = (batch, args, opts) => runFile("cmd.exe", ["/d", "/c", batch, ...args], opts);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function tail(text, lines = 20) {
  return String(text).trim().split(/\r?\n/).slice(-lines).join("\n");
}

// Polls fn until it returns a truthy value or the time runs out. Returns null on timeout.
export async function waitFor(fn, { timeoutMs = 10_000, intervalMs = 500 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() >= deadline) return null;
    await sleep(intervalMs);
  }
}

// Reads one value from the WebView through the forwarded devtools port. Read-only: it never clicks.
export function cdpEval(port, expression, timeoutMs = 15000) {
  return (async () => {
    const targets = await (
      await fetch(`http://127.0.0.1:${port}/json`, { signal: AbortSignal.timeout(timeoutMs) })
    ).json();
    const page =
      targets.find((t) => t.type === "page" && /localhost/.test(t.url ?? "")) ??
      targets.find((t) => t.type === "page");
    if (!page) throw new Error("no WebView page is listening on the forwarded port");
    return new Promise((resolveEval, rejectEval) => {
      const ws = new WebSocket(page.webSocketDebuggerUrl);
      const timer = setTimeout(() => {
        ws.close();
        rejectEval(new Error(`no answer within ${timeoutMs} ms`));
      }, timeoutMs);
      const finish = (fn, value) => {
        clearTimeout(timer);
        ws.close();
        fn(value);
      };
      ws.onopen = () =>
        ws.send(
          JSON.stringify({
            id: 1,
            method: "Runtime.evaluate",
            params: { expression, returnByValue: true },
          }),
        );
      ws.onmessage = (ev) => {
        const m = JSON.parse(String(ev.data));
        if (m.id === 1) finish(resolveEval, m.result?.result?.value ?? null);
      };
      ws.onerror = () => finish(rejectEval, new Error("WebView socket error"));
    });
  })();
}

// One git process reads every changed file's HEAD version. A null value means the file is not in HEAD.
function readHeadTexts(names) {
  const objects = names.map((n) => `HEAD:${n}`);
  if (objects.length === 0) return new Map();
  assertAllowedCommand("git cat-file --batch");
  const r = spawnSync("git", ["cat-file", "--batch"], {
    cwd: REPO,
    input: `${objects.join("\n")}\n`,
    maxBuffer: 256 * 1024 * 1024,
    windowsHide: true,
  });
  if (r.error || r.status !== 0) {
    throw new Error(`git cat-file failed: ${tail(String(r.stderr ?? r.error ?? ""))}`);
  }
  return parseCatFileBatch(r.stdout, objects);
}

async function probeHost() {
  return probeHostSocket({ port: HOST_PORT });
}

function readState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {
    return null;
  }
}

// Merges into the saved state, so the green-test record and the install record never erase each other.
function updateState(patch) {
  mkdirSync(OUTPUT_DIR, { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify({ ...(readState() ?? {}), ...patch }, null, 2));
}

function apksignerBat() {
  const versions = readdirSync(BUILD_TOOLS)
    .filter((d) => /^\d+(\.\d+)*$/.test(d))
    .sort((a, b) => compareVersions(b, a));
  if (versions.length === 0) throw new Error(`no build-tools under ${BUILD_TOOLS}`);
  return `${BUILD_TOOLS}/${versions[0]}/apksigner.bat`;
}

async function probeDevice(role, serial, hostState) {
  await adb(serial, [
    "shell",
    "monkey",
    "-p",
    PACKAGE,
    "-c",
    "android.intent.category.LAUNCHER",
    "1",
  ]);
  const ready = await waitFor(
    async () => {
      const pid = Number(
        (await adb(serial, ["shell", "pidof", PACKAGE])).stdout.trim().split(/\s+/)[0],
      );
      if (!pid) return null;
      const socket = pickDevtoolsSocket(
        (await adb(serial, ["shell", "cat", "/proc/net/unix"])).stdout,
        pid,
      );
      return socket ? { pid, socket } : null;
    },
    { timeoutMs: 20_000, intervalMs: 500 },
  );
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const shot = await adb(serial, ["exec-out", "screencap", "-p"]);
  const shotPath = join(OUTPUT_DIR, `${role}-after-install.png`);
  writeFileSync(shotPath, shot.raw);
  const screenshot = classifyScreenshot(shot.raw.length);
  if (!ready) {
    return {
      role,
      serial,
      state: "the app's WebView did not start within 20 s; open Iris and unlock the device",
      screenshot,
      shotPath,
    };
  }
  await adb(serial, ["forward", "--remove", `tcp:${PROBE_PORT}`]);
  const forward = await adb(serial, [
    "forward",
    `tcp:${PROBE_PORT}`,
    `localabstract:${ready.socket}`,
  ]);
  const forwardError = forwardProblem(forward, serial);
  if (forwardError) throw new Error(forwardError);
  let webview;
  try {
    const readDot = () =>
      cdpEval(PROBE_PORT, "document.getElementById('connDot')?.className ?? null");
    let dotClass = await readDot();
    // A reachable host connects within seconds; a hung one never does, so waiting then would only waste time.
    if (hostState === "up" && classifyDeviceState(dotClass) !== "connected") {
      const later = await waitFor(
        async () => {
          const c = await readDot();
          return classifyDeviceState(c) === "connected" ? c : null;
        },
        { timeoutMs: 12_000, intervalMs: 500 },
      );
      if (later) dotClass = later;
    }
    webview = classifyDeviceState(dotClass);
  } catch (err) {
    webview = `no answer (${err.message})`;
  } finally {
    await adb(serial, ["forward", "--remove", `tcp:${PROBE_PORT}`]);
  }
  return { role, serial, state: webview, screenshot, shotPath };
}

async function main(argv) {
  const plan = planRun(argv);
  const { force, install: wantInstall, probe: wantProbe } = plan;
  const steps = guardSteps(plan);
  const rows = [];
  const started = Date.now();

  const stage = async (name, fn) => {
    const t0 = Date.now();
    try {
      const detail = await fn();
      rows.push({ name, ms: Date.now() - t0, status: "ok", detail });
    } catch (err) {
      rows.push({ name, ms: Date.now() - t0, status: "FAILED", detail: err.message });
      throw err;
    }
  };

  let failure = null;
  try {
    // Every input is read once. A file that changed shape throws here, so a format change stops the loop early.
    const shipped = shippedFiles(listFiles(WWW));
    const hashes = Object.fromEntries(
      shipped.map((n) => [n, hashBytes(readFileSync(join(WWW, n)))]),
    );
    const combined = fingerprint(hashes);
    const uiVersion = readUiVersion(readFileSync(join(WWW, "app-version.js"), "utf8"));
    const versionCode = readVersionCode(readFileSync(join(ANDROID, "app/build.gradle"), "utf8"));
    const nativeHash = fingerprint(nativeHashes());
    const jsSources = Object.fromEntries(
      listFiles(WWW)
        .filter((f) => f.endsWith(".js"))
        .map((f) => [f, readFileSync(join(WWW, f), "utf8")]),
    );
    const importers = buildImporters(jsSources);
    const testText = new Map(
      listFiles(join(PHONE, "src"))
        .filter((f) => f.endsWith(".test.ts"))
        .map((f) => [`src/${f}`, readFileSync(join(PHONE, "src", f), "utf8")]),
    );
    const testHashes = Object.fromEntries([...testText].map(([k, v]) => [k, hashBytes(v)]));
    const toolHash = hashBytes(readFileSync(fileURLToPath(import.meta.url)));
    const state = readState();
    const declaredGradle = parseWrapperVersion(
      readFileSync(join(ANDROID, "gradle/wrapper/gradle-wrapper.properties"), "utf8"),
    );
    const gradle = chooseGradle({
      declaredVersion: declaredGradle,
      cached: scanGradleCache(GRADLE_DISTS),
    });
    const apkExists = existsSync(APK);
    const apkSha256 = apkExists ? hashBytes(readFileSync(APK)) : null;
    const current = isUpToDate({
      state,
      combined,
      nativeHash,
      apkSha256,
      apkExists,
      gradle: gradle.version,
      force,
    });
    // Started by the guards and awaited at the probe stage, so its wait overlaps the tests and the build.
    let hostCheck = null;

    await stage("guards", async () => {
      const bump = checkVersionBump({
        previousHash: state?.combined,
        currentHash: combined,
        previousVersion: state?.uiVersion,
        currentVersion: uiVersion,
      });
      if (!bump.ok) throw new Error(bump.reason);
      const diff = await runFile("git", ["diff", "--name-only", "HEAD", "--", "apps/phone/www"], {
        cwd: REPO,
      });
      if (diff.code !== 0) throw new Error(`git diff failed: ${tail(diff.stderr)}`);
      const names = diff.stdout.split(/\r?\n/).filter(Boolean);
      const heads = readHeadTexts(names);
      for (const rel of names) {
        const headText = heads.get(`HEAD:${rel}`);
        const workPath = join(REPO, rel);
        const work = existsSync(workPath) ? readFileSync(workPath, "utf8") : "";
        if (headText !== null && !checkLineEndings({ path: rel, headText, workText: work }).ok) {
          throw new Error(`${rel} lost its CRLF line endings`);
        }
      }
      if (steps.hostProbe) hostCheck = probeHost();
      // Devices matter only when the run installs. A build-only run must work with no phone attached.
      if (steps.devices) {
        requireLocalDevices();
        const devices = requireDevices(
          parseAdbDevices((await runFile(ADB, ["devices"])).stdout),
          Object.values(DEVICES),
        );
        if (!devices.ok) throw new Error(devices.problems.join("; "));
      }
      return `UI_VERSION ${uiVersion}; ${shipped.length} www files; ${current ? "unchanged since the last install" : "changed"}; host ${steps.hostProbe ? "probe running in the background" : "not checked (build-only run)"}; devices ${steps.devices ? "checked" : "not needed"}`;
    });

    await stage("tests", async () => {
      const { changedShipped, changedTests } = changedInputs({
        shipped,
        hashes,
        testHashes,
        toolHash,
        green: state?.greenTests ?? null,
      });
      const pick = pickTargetedTests(changedShipped, testText, changedTests, importers);
      if (pick.mode === "none") return "unchanged since the last green run; tests skipped";
      const files = pick.mode === "targeted" ? pick.files : [];
      const cmd = vitestCommand(files);
      const run = await runFile(cmd.file, cmd.args, { cwd: PHONE });
      if (run.code !== 0) throw new Error(`tests failed:\n${tail(run.stdout + run.stderr)}`);
      updateState({ greenTests: { hashes, testHashes, toolHash } });
      return pick.mode === "targeted"
        ? `${files.length} test file(s) for ${changedShipped.length + changedTests.length} changed input(s)`
        : `full suite; no test mentions ${pick.unmapped.join(", ")}`;
    });

    await stage("sync", async () => {
      let copied = 0;
      for (const name of shipped) {
        if (name in KNOWN_DRIFT) continue;
        const dst = join(ASSETS, name);
        mkdirSync(dirname(dst), { recursive: true });
        await withRetry(() => copyFileSync(join(WWW, name), dst));
        copied++;
      }
      const assetNames = existsSync(ASSETS) ? listFiles(ASSETS) : [];
      const stale = staleBundleFiles({ assetNames, shipped });
      if (stale.length)
        throw new Error(
          `old copies with no www source are still in the bundle: ${stale.join(", ")}`,
        );
      const assetHashes = {};
      for (const name of shipped)
        if (existsSync(join(ASSETS, name)))
          assetHashes[name] = hashBytes(readFileSync(join(ASSETS, name)));
      const drift = driftReport({ www: hashes, assets: assetHashes });
      if (drift.changed.length || drift.missing.length) {
        throw new Error(
          `bundle drift after sync: changed ${drift.changed.join(", ") || "none"}; missing ${drift.missing.join(", ") || "none"}`,
        );
      }
      return `${copied} files copied and verified; known drift left alone: ${drift.known.join(", ") || "none"}`;
    });

    await stage("build", async () => {
      if (current) return "inputs unchanged since the last install; build skipped";
      const bat = gradle.bat ?? join(ANDROID, "gradlew.bat");
      const build = await cmdRun(bat, gradleBuildArgs(), {
        cwd: ANDROID,
        env: { JAVA_HOME },
      });
      const verdict = classifyBuildResult({ exitCode: build.code, apkExists: existsSync(APK) });
      if (!verdict.ok) throw new Error(`${verdict.reason}\n${tail(build.stdout + build.stderr)}`);
      return `APK built; ${gradle.note}`;
    });

    await stage("verify", async () => {
      const expected = {};
      for (const name of shipped) if (!(name in KNOWN_DRIFT)) expected[name] = hashes[name];
      const bundle = checkApkBundle({ apkPath: APK, expectedHashes: expected });
      if (!bundle.ok) {
        throw new Error(
          `APK does not match www: mismatched ${bundle.mismatched.join(", ") || "none"}; missing ${bundle.missing.join(", ") || "none"}; extra ${bundle.extra.join(", ") || "none"}`,
        );
      }
      const signer = await cmdRun(apksignerBat(), ["verify", "--print-certs", APK], {
        env: { JAVA_HOME },
      });
      if (signer.code !== 0)
        throw new Error(`apksigner failed: ${tail(signer.stdout + signer.stderr, 5)}`);
      const sig = checkSigner(signer.stdout + signer.stderr);
      if (!sig.ok) throw new Error(sig.reason);
      const onWrapper = gradle.matchesWrapper
        ? "the wrapper's version"
        : `not the wrapper's ${declaredGradle}`;
      return `APK matches ${Object.keys(expected).length} www files with no extra entries; ${sig.reason}; built with Gradle ${gradle.version}, ${onWrapper}`;
    });

    let installedAny = false;
    await stage("install", async () => {
      if (!wantInstall) return "skipped (--no-install)";
      const gate = installGate(hostCheck ? await hostCheck : "unknown");
      if (gate) throw new Error(gate);
      const outcomes = await Promise.all(
        Object.entries(DEVICES).map(async ([role, serial]) => {
          // The device is checked first: a current build with a matching versionCode needs no install.
          const before = checkInstalledVersion(
            (await adb(serial, ["shell", "dumpsys", "package", PACKAGE])).stdout,
            versionCode,
          );
          if (current && before.ok) return `${role} already current (versionCode ${before.found})`;
          const inst = await adb(serial, ["install", "-r", APK]);
          if (inst.code !== 0 || !/Success/.test(inst.stdout)) {
            throw new Error(`${role} install failed: ${tail(inst.stdout + inst.stderr, 5)}`);
          }
          installedAny = true;
          const after = checkInstalledVersion(
            (await adb(serial, ["shell", "dumpsys", "package", PACKAGE])).stdout,
            versionCode,
          );
          if (!after.ok) throw new Error(`${role}: ${after.reason}`);
          return `${role} installed (versionCode ${after.found})`;
        }),
      );
      return outcomes.join("; ");
    });

    // Saved right after the installs, so a later failure (a probe, say) does not force a rebuild.
    if (installedAny) {
      updateState({
        combined,
        nativeHash,
        uiVersion,
        versionCode,
        apkSha256: hashBytes(readFileSync(APK)),
        gradle: gradle.version,
        gradleDeclared: declaredGradle,
        savedAt: new Date().toISOString(),
      });
    }

    await stage("probe", async () => {
      if (!wantProbe) return "skipped (--no-install or --no-probe): pairing not checked";
      const hostState = hostCheck ? await hostCheck : "unknown";
      const results = [];
      for (const [role, serial] of Object.entries(DEVICES)) {
        results.push(await probeDevice(role, serial, hostState));
      }
      const problems = pairingProblems(results);
      if (problems.length) throw new Error(problems.join("; "));
      return `host ${hostState}; ${results
        .map((r) => `${r.role} ${r.state} (screenshot ${r.screenshot}, ${r.shotPath})`)
        .join("; ")}`;
    });
  } catch (err) {
    failure = err;
  }

  console.log(`\n${"stage".padEnd(9)} ${"time".padStart(7)}  result`);
  for (const r of rows) {
    console.log(
      `${r.name.padEnd(9)} ${`${(r.ms / 1000).toFixed(1)}s`.padStart(7)}  ${r.status}: ${r.detail}`,
    );
  }
  console.log(`total     ${`${((Date.now() - started) / 1000).toFixed(1)}s`.padStart(7)}`);
  if (failure) {
    console.error(`\nStopped: ${failure.message}`);
    process.exitCode = 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2));
}
