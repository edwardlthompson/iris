import assert from "node:assert/strict";
import { test } from "node:test";
import { matchDevices, parseAdbDevices, publicDevice } from "./lib/adb.mjs";
import {
  countAnrs,
  countCrashes,
  installOutcome,
  launchOutcome,
  parseArgs,
  parseAwake,
  parseGradleVersion,
  parseServiceRunning,
  parseVersionInfo,
  verdict,
} from "./android-smoke.mjs";

const ADB_SAMPLE = [
  "List of devices attached",
  "EMU5560ABC\tdevice",
  "PHONEFAKE1\tdevice",
  "TABLETFAKE\tunauthorized",
  "DEADFAKE\toffline",
  "",
].join("\n");

test("parses adb device states, and skips the header", () => {
  assert.deepEqual(parseAdbDevices(ADB_SAMPLE), [
    { serial: "EMU5560ABC", state: "device" },
    { serial: "PHONEFAKE1", state: "device" },
    { serial: "TABLETFAKE", state: "unauthorized" },
    { serial: "DEADFAKE", state: "offline" },
  ]);
});

test("matches a device by model or by API level, and an empty filter keeps all", () => {
  const devices = [
    { serial: "A", model: "CPH2655", sdk: 37, release: "17" },
    { serial: "B", model: "SM_T875", sdk: 33, release: "13" },
  ];
  assert.deepEqual(matchDevices(devices, { model: "CPH2655" }).map((d) => d.serial), ["A"]);
  assert.deepEqual(matchDevices(devices, { api: 33 }).map((d) => d.serial), ["B"]);
  assert.equal(matchDevices(devices, {}).length, 2);
});

test("a device is described without its serial", () => {
  const out = publicDevice({ serial: "PHONEFAKE1", model: "M", sdk: 37, release: "17" });
  assert.deepEqual(Object.keys(out).sort(), ["model", "release", "sdk"]);
});

test("parses the command line", () => {
  const args = parseArgs(["--model", "CPH2655", "--apk", "a.apk", "--launch", "--json"]);
  assert.equal(args.model, "CPH2655");
  assert.equal(args.apk, "a.apk");
  assert.equal(args.launch, true);
  assert.equal(args.json, true);
  assert.equal(parseArgs(["--api", "38"]).api, 38);
  assert.throws(() => parseArgs(["--bogus"]), /unknown argument/);
  assert.throws(() => parseArgs(["--api", "x"]), /whole number/);
});

test("reads the installed version from dumpsys and the build file from Gradle", () => {
  assert.deepEqual(parseVersionInfo("    versionCode=10900 minSdk=24 targetSdk=36\n    versionName=1.9.0\n"), {
    versionCode: 10900,
    versionName: "1.9.0",
  });
  assert.deepEqual(parseGradleVersion('        versionCode 10900\n        versionName "1.9.0" // x-release-please-version'), {
    versionCode: 10900,
    versionName: "1.9.0",
  });
});

test("counts crashes and ANRs for this app only", () => {
  const crashLog = [
    "E AndroidRuntime: FATAL EXCEPTION: main",
    "E AndroidRuntime: Process: com.edwardlthompson.iris, PID: 123",
    "E AndroidRuntime: Process: com.example.other, PID: 9",
  ].join("\n");
  assert.equal(countCrashes(crashLog), 1);
  assert.equal(countAnrs("ANR in com.edwardlthompson.iris (com.edwardlthompson.iris/.MainActivity)"), 1);
  assert.equal(countAnrs("ANR in com.edwardlthompson.irisX"), 0);
});

test("reads whether IrisLinkService runs, and whether the screen is awake", () => {
  assert.equal(parseServiceRunning("ServiceRecord{abc u0 com.edwardlthompson.iris/.IrisLinkService}"), true);
  assert.equal(parseServiceRunning(""), false);
  assert.equal(parseAwake("  mWakefulness=Awake"), true);
  assert.equal(parseAwake("mWakefulness=Asleep"), false);
});

test("reads the install and launch output", () => {
  assert.equal(installOutcome("Performing Streamed Install\nSuccess"), "ok");
  assert.equal(installOutcome("Failure [INSTALL_FAILED_VERSION_DOWNGRADE]"), "failed");
  assert.equal(launchOutcome("Events injected: 1"), "ok");
  assert.equal(launchOutcome("No activities found"), "failed");
});

test("the verdict fails on a crash, an ANR, a missing app, or a failed install or launch", () => {
  const good = { installed: true, crashes: 0, anrs: 0, install: "skipped", launch: "skipped" };
  assert.equal(verdict(good), true);
  assert.equal(verdict({ ...good, crashes: 1 }), false);
  assert.equal(verdict({ ...good, anrs: 1 }), false);
  assert.equal(verdict({ ...good, installed: false }), false);
  assert.equal(verdict({ ...good, install: "failed" }), false);
  assert.equal(verdict({ ...good, launch: "failed" }), false);
});
