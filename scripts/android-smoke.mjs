#!/usr/bin/env node
/**
 * Device smoke for the Iris phone app (decision PK-5). It picks one attached device by model or Android API level, then
 * reads the app's state: installed, version, whether IrisLinkService runs, crashes and ANRs in the log buffer, and the
 * screen state. Pass --apk to install a build first, and --launch to open the app. With neither, it only reads.
 *
 *   node scripts/android-smoke.mjs --model CPH2655 [--apk app-debug.apk] [--launch] [--json]
 *   node scripts/android-smoke.mjs --api 38 --apk app-debug.apk --launch
 *
 * A device is never named by serial, and serials are never printed. emulator-5560 is never touched.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { listReadyDevices, matchDevices, publicDevice, runAdb } from "./lib/adb.mjs";

export const PACKAGE = "com.edwardlthompson.iris";
export const SERVICE = "IrisLinkService";
const GRADLE = fileURLToPath(new URL("../apps/phone/android/app/build.gradle", import.meta.url));

export function parseArgs(argv) {
  const out = { model: undefined, api: undefined, apk: undefined, launch: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--model") out.model = argv[++i];
    else if (a === "--api") out.api = Number(argv[++i]);
    else if (a === "--apk") out.apk = argv[++i];
    else if (a === "--launch") out.launch = true;
    else if (a === "--json") out.json = true;
    else throw new Error(`unknown argument: ${a}`);
  }
  if (out.api !== undefined && !Number.isInteger(out.api)) throw new Error("--api needs a whole number");
  return out;
}

/** versionName and versionCode from `dumpsys package` output. */
export function parseVersionInfo(text) {
  const code = /versionCode=(\d+)/.exec(text);
  const name = /versionName=(\S+)/.exec(text);
  return { versionCode: code ? Number(code[1]) : null, versionName: name ? name[1] : null };
}

/** versionName and versionCode from the app's build.gradle. */
export function parseGradleVersion(text) {
  const code = /versionCode\s+(\d+)/.exec(text);
  const name = /versionName\s+"([^"]+)"/.exec(text);
  return { versionCode: code ? Number(code[1]) : null, versionName: name ? name[1] : null };
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Crashes whose logcat block names this package as the process. */
export function countCrashes(logText, pkg = PACKAGE) {
  return (String(logText).match(new RegExp(`Process: ${escapeRe(pkg)},`, "g")) ?? []).length;
}

/** ANR lines for this package. */
export function countAnrs(logText, pkg = PACKAGE) {
  return (String(logText).match(new RegExp(`ANR in ${escapeRe(pkg)}\\b`, "g")) ?? []).length;
}

/** True when `dumpsys activity services` lists the service as a running record. */
export function parseServiceRunning(text, service = SERVICE) {
  const s = String(text);
  return s.includes("ServiceRecord") && s.includes(service);
}

export function parseAwake(text) {
  return /mWakefulness=Awake/.test(String(text));
}

export function installOutcome(text) {
  return /Success/.test(String(text)) ? "ok" : "failed";
}

export function launchOutcome(text) {
  return /Events injected: 1/.test(String(text)) ? "ok" : "failed";
}

/** Combines the checks into one verdict. A crash, an ANR, a failed install or launch, or a missing app fails it. */
export function verdict({ installed, crashes, anrs, install, launch }) {
  return installed && crashes === 0 && anrs === 0 && install !== "failed" && launch !== "failed";
}

function readOrEmpty(args, serial, timeout = 60_000) {
  try {
    return runAdb(args, { serial, timeout });
  } catch {
    return "";
  }
}

async function main(argv) {
  const args = parseArgs(argv);
  const devices = listReadyDevices();
  const filter = args.model === undefined && args.api === undefined ? {} : { model: args.model, api: args.api };
  const matches = Object.keys(filter).length === 0 && devices.length === 1 ? devices : matchDevices(devices, filter);
  if (matches.length !== 1) {
    console.error(`Expected one attached device to match, found ${matches.length}. Narrow it with --model or --api.`);
    return 2;
  }
  const device = matches[0];
  const serial = device.serial;

  if (args.apk && !existsSync(resolve(args.apk))) {
    console.error(`APK not found: ${args.apk}`);
    return 2;
  }
  const install = args.apk ? installOutcome(readOrEmpty(["install", "-r", resolve(args.apk)], serial, 300_000)) : "skipped";

  const installed = /package:/.test(readOrEmpty(["shell", "pm", "path", PACKAGE], serial));
  const app = parseVersionInfo(readOrEmpty(["shell", "dumpsys", "package", PACKAGE], serial));
  const build = parseGradleVersion(readFileSync(GRADLE, "utf8"));
  const service = parseServiceRunning(readOrEmpty(["shell", "dumpsys", "activity", "services", PACKAGE], serial));
  const launch = args.launch
    ? launchOutcome(readOrEmpty(["shell", "monkey", "-p", PACKAGE, "-c", "android.intent.category.LAUNCHER", "1"], serial))
    : "skipped";
  const awake = parseAwake(readOrEmpty(["shell", "dumpsys", "power"], serial));
  const logs = readOrEmpty(["logcat", "-d"], serial, 120_000);
  const crashes = countCrashes(logs);
  const anrs = countAnrs(logs);
  const ok = verdict({ installed, crashes, anrs, install, launch });

  const report = {
    device: publicDevice(device),
    app: { installed, ...app, buildFile: build, matchesBuildFile: app.versionCode === build.versionCode },
    service: { irisLinkServiceRunning: service },
    logs: { crashes, anrs, note: "the current logcat buffer only" },
    screen: { awake },
    install,
    launch,
    ok,
  };
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(
      [
        `device: ${device.model}, Android ${device.release} (SDK ${device.sdk})`,
        `app installed: ${installed ? "yes" : "no"}, ${app.versionName ?? "unknown"} (${app.versionCode ?? "?"}); build file ${build.versionName} (${build.versionCode})`,
        `${SERVICE} running: ${service ? "yes" : "no"}`,
        `crashes in the log buffer: ${crashes}, ANRs: ${anrs}`,
        `screen awake: ${awake ? "yes" : "no"}`,
        `install: ${install}, launch: ${launch}`,
        `result: ${ok ? "PASS" : "FAIL"}`,
      ].join("\n"),
    );
  }
  return ok ? 0 : 1;
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 2;
    },
  );
}
