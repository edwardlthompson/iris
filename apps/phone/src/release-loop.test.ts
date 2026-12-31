import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import * as loop from "../tools/release-loop.mjs";
import { ROUTING_CATEGORY, createLadder } from "../www/ladder-view.js";
import { routingChartHtml } from "../www/ladder-routing-chart.js";
import { dotPopupPlacement } from "../www/ladder-dot-popup.js";

const here = dirname(fileURLToPath(import.meta.url));
const snapshotText = readFileSync(resolve(here, "../www/ladder-snapshot.json"), "utf8");

// Each guard below encodes a failure that already happened, and each counterexample is an input the guard must reject.

describe("commands the loop refuses to run, each of which broke something before", () => {
  it("refuses pnpm sync:apps, which force-stops the desktop app and installs on every device", () => {
    expect(() => loop.assertAllowedCommand("pnpm sync:apps")).toThrow(/sync:apps/);
  });

  it("refuses pnpm typecheck and tsc -b, which overwrote the host's bundled dist", () => {
    expect(() => loop.assertAllowedCommand("pnpm typecheck")).toThrow(/dist/);
    expect(() => loop.assertAllowedCommand("npx tsc -b packages/host")).toThrow(/dist/);
    expect(() => loop.assertAllowedCommand("npx tsc --build packages/host")).toThrow(/dist/);
  });

  it("allows tsc --noEmit, which checks types without writing", () => {
    expect(() =>
      loop.assertAllowedCommand("npx tsc --noEmit -p packages/host/tsconfig.json"),
    ).not.toThrow();
  });

  it("refuses to stop or start the Iris host, whose restart needs the owner's approval", () => {
    expect(() => loop.assertAllowedCommand("taskkill /PID 16368 /T /F")).toThrow(/approval/);
    expect(() => loop.assertAllowedCommand("node packages/host/dist/cli.js")).toThrow(/approval/);
  });
});

describe("adb calls name exactly one device and never use /sdcard paths", () => {
  it("requires a serial, so no call can reach an unexpected device", () => {
    expect(() => loop.adbArgs(undefined, ["devices"])).toThrow();
    expect(() => loop.adbArgs("", ["devices"])).toThrow();
    expect(() => loop.adbArgs("*", ["devices"])).toThrow();
  });

  it("puts -s <serial> first", () => {
    expect(loop.adbArgs("PHONE_SERIAL", ["install", "-r", "app.apk"])).toEqual([
      "-s",
      "PHONE_SERIAL",
      "install",
      "-r",
      "app.apk",
    ]);
  });

  it("refuses /sdcard paths, which Git Bash rewrites into Windows paths", () => {
    expect(() => loop.adbArgs("PHONE_SERIAL", ["push", "a.txt", "/sdcard/a.txt"])).toThrow(
      /sdcard/,
    );
  });

  it("treats an unauthorized device as not ready, not as connected", () => {
    const map = loop.parseAdbDevices(
      "List of devices attached\nPHONE_SERIAL\tdevice\nTABLET_SERIAL\tunauthorized\n\n",
    );
    expect(map).toEqual({ PHONE_SERIAL: "device", TABLET_SERIAL: "unauthorized" });
    const check = loop.requireDevices(map, ["PHONE_SERIAL", "TABLET_SERIAL"]);
    expect(check.ok).toBe(false);
    expect(check.problems).toContain("TABLET_SERIAL is unauthorized");
  });

  it("reports a device that is not listed at all", () => {
    expect(loop.requireDevices({}, ["PHONE_SERIAL"]).problems).toEqual([
      "PHONE_SERIAL is not connected",
    ]);
  });

  it("ignores the adb daemon's own status lines, which start a server", () => {
    const text =
      "* daemon not running; starting now at tcp:5037\n* daemon started successfully\nPHONE_SERIAL\tdevice\n";
    expect(loop.parseAdbDevices(text)).toEqual({ PHONE_SERIAL: "device" });
  });
});

describe("the WebView debugging socket belongs to the app's current process", () => {
  const unix = [
    "0000000000000000: 00000002 00000000 00010000 0001 01 5561 @webview_devtools_remote_19444",
    "0000000000000000: 00000002 00000000 00010000 0001 01 5562 @webview_devtools_remote_29229",
  ].join("\n");

  it("picks the socket for the app's pid, not the first socket listed", () => {
    expect(loop.pickDevtoolsSocket(unix, 29229)).toBe("webview_devtools_remote_29229");
  });

  it("returns null when the app's pid has no socket, so a stale socket is never attached", () => {
    expect(loop.pickDevtoolsSocket(unix, 31738)).toBeNull();
    // pidof prints nothing when the app is not running; that must not match any socket.
    expect(loop.pickDevtoolsSocket(unix, Number.NaN)).toBeNull();
  });
});

describe("the host and the phone are read, never changed", () => {
  // The Iris host answers a WebSocket upgrade, not plain HTTP: it has no /health route, so a plain GET hangs on every host state.
  const upgradeServer = async (opts: { delayMs?: number; answer?: boolean } = {}) => {
    const { createServer } = await import("node:net");
    return new Promise<{ port: number; close: () => Promise<void> }>((resolve) => {
      const server = createServer((sock) => {
        let seen = "";
        sock.on("error", () => undefined);
        sock.on("data", (chunk) => {
          seen += chunk.toString("latin1");
          if (!seen.includes("\r\n\r\n") || opts.answer === false) return;
          // Like the host, only an upgrade request is answered. A plain request gets no answer at all.
          if (!/upgrade: websocket/i.test(seen)) return;
          setTimeout(() => {
            if (!sock.destroyed) {
              sock.write(
                "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
              );
            }
          }, opts.delayMs ?? 0);
        });
      });
      server.listen(0, "127.0.0.1", () => {
        resolve({
          port: (server.address() as { port: number }).port,
          close: () => new Promise<void>((done) => server.close(() => done())),
        });
      });
    });
  };

  it("classifies the socket answer by its time: up within a second, slow after, hung when silent", () => {
    expect(loop.classifyHostSocket({ opened: true, ms: 40 })).toBe("up");
    expect(loop.classifyHostSocket({ opened: true, ms: 1500 })).toBe("slow");
    expect(loop.classifyHostSocket({ timedOut: true })).toBe("hung");
    expect(loop.classifyHostSocket({ refused: true })).toBe("down");
    expect(loop.classifyHostSocket({ opened: false })).toBe("error");
  });

  it("reads a host that answers the upgrade as up, though it never answers a plain request", async () => {
    const server = await upgradeServer();
    try {
      expect(await loop.probeHostSocket({ port: server.port, timeoutMs: 2000 })).toBe("up");
    } finally {
      await server.close();
    }
  });

  it("reports a host that takes over a second to answer the upgrade as slow, not up", async () => {
    const server = await upgradeServer({ delayMs: 1300 });
    try {
      expect(await loop.probeHostSocket({ port: server.port, timeoutMs: 4000 })).toBe("slow");
    } finally {
      await server.close();
    }
  });

  it("reports a host that accepts a connection and never answers as hung, not down", async () => {
    const server = await upgradeServer({ answer: false });
    try {
      expect(await loop.probeHostSocket({ port: server.port, timeoutMs: 300 })).toBe("hung");
    } finally {
      await server.close();
    }
  });

  it("reports a port with nothing listening as down", async () => {
    const server = await upgradeServer();
    const { port } = server;
    await server.close();
    expect(await loop.probeHostSocket({ port, timeoutMs: 2000 })).toBe("down");
  });

  it("reads a red connection dot as blocked, so a blank Images tab is not reported as a layout bug", () => {
    expect(loop.classifyDeviceState("connDot bad")).toBe("blocked");
    expect(loop.classifyDeviceState("connDot ok")).toBe("connected");
    expect(loop.classifyDeviceState(undefined)).toBe("blocked");
  });

  it("flags a near-empty screenshot for a look, not a pass; a dark but real screen can also be small", () => {
    expect(loop.classifyScreenshot(5_000)).toBe("check-by-eye");
    expect(loop.classifyScreenshot(400_000)).toBe("ok");
  });

  it("never taps a checkbox, a radio button, or a remote-access, restart or pairing control", () => {
    expect(loop.shouldTapControl({ tag: "INPUT", type: "checkbox", text: "Routing ladder" })).toBe(
      false,
    );
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Remote access" })).toBe(
      false,
    );
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Restart host" })).toBe(
      false,
    );
    expect(loop.shouldTapControl({ tag: "LABEL", type: undefined, text: "Legend" })).toBe(false);
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Routing ladder" })).toBe(
      true,
    );
    // A deny-list alone let "Turn off" through, so the loop now taps only controls it names.
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Turn off" })).toBe(false);
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Sign out" })).toBe(false);
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Uninstall" })).toBe(false);
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Settings" })).toBe(true);
    expect(loop.shouldTapControl({ tag: "BUTTON", type: "button", text: "Budget Set a cap" })).toBe(
      true,
    );
  });
});

describe("version and cache: shipped files that change must come with a new UI_VERSION", () => {
  it("fails when shipped files changed but UI_VERSION did not, which leaves the phone's cached shell in place", () => {
    const r = loop.checkVersionBump({
      previousHash: "a",
      currentHash: "b",
      previousVersion: 237,
      currentVersion: 237,
    });
    expect(r.ok).toBe(false);
    expect(r.reason).toMatch(/UI_VERSION/);
  });

  it("passes when the files changed and the version rose with them", () => {
    expect(
      loop.checkVersionBump({
        previousHash: "a",
        currentHash: "b",
        previousVersion: 237,
        currentVersion: 238,
      }).ok,
    ).toBe(true);
  });

  it("passes when nothing changed, and when there is no earlier run to compare with", () => {
    expect(
      loop.checkVersionBump({
        previousHash: "a",
        currentHash: "a",
        previousVersion: 237,
        currentVersion: 237,
      }).ok,
    ).toBe(true);
    expect(
      loop.checkVersionBump({
        previousHash: undefined,
        currentHash: "a",
        previousVersion: undefined,
        currentVersion: 237,
      }).ok,
    ).toBe(true);
  });

  it("fails when the version went down while the files changed", () => {
    expect(
      loop.checkVersionBump({
        previousHash: "a",
        currentHash: "b",
        previousVersion: 237,
        currentVersion: 236,
      }).ok,
    ).toBe(false);
  });
});

describe("build and sign: a stale or wrong-key APK is never installed", () => {
  it("fails when Gradle exits non-zero, even if an older APK is still on disk", () => {
    expect(loop.classifyBuildResult({ exitCode: 1, apkExists: true }).ok).toBe(false);
  });

  it("fails when no APK exists after the build", () => {
    expect(loop.classifyBuildResult({ exitCode: 0, apkExists: false }).ok).toBe(false);
  });

  it("passes an up-to-date Gradle run that wrote no new file, because the bundle check decides freshness", () => {
    expect(loop.classifyBuildResult({ exitCode: 0, apkExists: true }).ok).toBe(true);
  });

  it("fails when the APK is signed with a key other than the release certificate", () => {
    expect(loop.checkSigner(`Signer #1 certificate SHA-256 digest: ${"ab".repeat(32)}`).ok).toBe(
      false,
    );
    expect(loop.checkSigner("apksigner printed nothing useful").ok).toBe(false);
    expect(
      loop.checkSigner(`Signer #1 certificate SHA-256 digest: ${loop.RELEASE_CERT_SHA256}`).ok,
    ).toBe(true);
  });

  it("checks the installed versionCode for our package only, even when another package is listed first", () => {
    const other =
      "Package [com.other.app]\n  versionCode=99 minSdk=24\nPackage [com.edwardlthompson.iris]\n  versionCode=10100 minSdk=24\n";
    expect(loop.checkInstalledVersion(other, 10101)).toMatchObject({ ok: false, found: 10100 });
    const ours = other.replace("versionCode=10100", "versionCode=10101");
    expect(loop.checkInstalledVersion(ours, 10101).ok).toBe(true);
    expect(loop.checkInstalledVersion("Package [com.other.app]\n  versionCode=1\n", 10101).ok).toBe(
      false,
    );
  });
});

describe("the loop reads its version numbers strictly, so a format change fails loudly", () => {
  it("reads UI_VERSION and the Gradle versionCode, and refuses a file where it cannot find them", () => {
    expect(loop.readUiVersion("export const UI_VERSION = 237;\n")).toBe(237);
    expect(() => loop.readUiVersion("const version = 237;")).toThrow(/UI_VERSION/);
    expect(loop.readVersionCode('    versionCode 10101\n    versionName "1.1.1"\n')).toBe(10101);
    expect(() => loop.readVersionCode("versionName only")).toThrow(/versionCode/);
  });

  it("assumes the connection dot shows green through the class the probe reads", () => {
    const shell = readFileSync(resolve(here, "../www/shell.js"), "utf8");
    const html = readFileSync(resolve(here, "../www/index.html"), "utf8");
    expect(html).toMatch(/id="connDot" class="connDot bad"/);
    expect(shell).toMatch(/dot\.classList\.toggle\("ok", ok\);/);
  });
});

describe("the rebuild decision: a change to any input must rebuild", () => {
  it("rebuilds when only a native Android source changed, even though www did not", () => {
    const state = { combined: "w1", nativeHash: "n1", apkSha256: "a1" };
    const now = { combined: "w1", nativeHash: "n1", apkSha256: "a1", apkExists: true };
    expect(loop.isUpToDate({ state, ...now })).toBe(true);
    expect(loop.isUpToDate({ state, ...now, nativeHash: "n2" })).toBe(false);
    expect(loop.isUpToDate({ state, ...now, combined: "w2" })).toBe(false);
    expect(loop.isUpToDate({ state, ...now, apkSha256: "other" })).toBe(false);
    expect(loop.isUpToDate({ state, ...now, apkExists: false })).toBe(false);
    expect(loop.isUpToDate({ state: null, ...now })).toBe(false);
    expect(loop.isUpToDate({ state, ...now, force: true })).toBe(false);
  });

  it("rebuilds when the Gradle version changes, so a build made with another patch version is replaced", () => {
    const state = { combined: "w1", nativeHash: "n1", apkSha256: "a1", gradle: "8.14.8" };
    const now = { combined: "w1", nativeHash: "n1", apkSha256: "a1", apkExists: true };
    expect(loop.isUpToDate({ state, ...now, gradle: "8.14.8" })).toBe(true);
    expect(loop.isUpToDate({ state, ...now, gradle: "8.14.9" })).toBe(false);
  });

  it("fingerprints each Gradle file the build applies, including the ones Capacitor adds", () => {
    const keys = Object.keys(loop.nativeHashes());
    const androidDir = resolve(here, "../android");
    // Capacitor writes these on `cap sync` and they are gitignored, so a fresh checkout (CI) does not have them.
    const generated = new Set([
      "capacitor.settings.gradle",
      "app/capacitor.build.gradle",
      "capacitor-cordova-android-plugins/cordova.variables.gradle",
    ]);
    for (const file of [
      "variables.gradle",
      "capacitor.settings.gradle",
      "app/capacitor.build.gradle",
      "capacitor-cordova-android-plugins/cordova.variables.gradle",
    ]) {
      if (generated.has(file) && !existsSync(join(androidDir, file))) continue;
      expect(keys).toContain(file);
    }
  });

  it("leaves Gradle's own outputs and the copied bundle out of the fingerprint", () => {
    for (const out of [
      "app/build/outputs/apk/release/app-release.apk",
      "build/reports/profile/profile.html",
      ".gradle/8.14.8/fileHashes/fileHashes.bin",
      "app/src/main/assets/public/index.html",
    ]) {
      expect(loop.isBuildInput(out)).toBe(false);
    }
    for (const input of [
      "variables.gradle",
      "app/src/main/AndroidManifest.xml",
      "app/proguard-rules.pro",
    ]) {
      expect(loop.isBuildInput(input)).toBe(true);
    }
  });

  it("fingerprints the Android sources the APK is built from, and skips the bundled www copies", () => {
    const keys = Object.keys(loop.nativeHashes());
    expect(keys).toContain("app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java");
    expect(keys.some((k) => k.startsWith("app/src/main/assets/"))).toBe(false);
  });

  it("writes only inside the repository's git-ignored Android build folder", () => {
    expect(loop.OUTPUT_DIR.startsWith(loop.REPO)).toBe(true);
    expect(loop.OUTPUT_DIR).toContain(join("app", "build"));
  });
});

describe("the Gradle version the release is built with", () => {
  it("reads the wrapper's version from its distribution URL", () => {
    expect(
      loop.parseWrapperVersion(
        "distributionUrl=https\\://services.gradle.org/distributions/gradle-8.14.9-bin.zip",
      ),
    ).toBe("8.14.9");
    expect(loop.parseWrapperVersion("no url here")).toBeNull();
  });

  it("stays on the wrapper's release line and never picks a newer major version that happens to be cached", () => {
    const cached = [
      { version: "8.14.8", bat: "c:/g/8.14.8/bin/gradle.bat" },
      { version: "9.9.2", bat: "c:/g/9.9.2/bin/gradle.bat" },
    ];
    const same = loop.chooseGradle({ declaredVersion: "8.14.9", cached });
    expect(same).toMatchObject({
      bat: "c:/g/8.14.8/bin/gradle.bat",
      version: "8.14.8",
      matchesWrapper: false,
    });
    expect(same.note).toContain("8.14.9");
    expect(loop.chooseGradle({ declaredVersion: "8.14.8", cached })).toMatchObject({
      version: "8.14.8",
      matchesWrapper: true,
    });
    // Only Gradle 9 cached: no same-line install exists, so the wrapper itself downloads the declared version.
    expect(
      loop.chooseGradle({ declaredVersion: "8.14.9", cached: [{ version: "9.9.2", bat: "x" }] }),
    ).toMatchObject({ bat: null });
    expect(loop.chooseGradle({ declaredVersion: "8.14.9", cached: [] })).toMatchObject({
      bat: null,
      matchesWrapper: true,
    });
    expect(() => loop.chooseGradle({ declaredVersion: null, cached })).toThrow(/Gradle version/);
  });

  it("finds cached installs by the wrapper's folder layout, and finds none in a missing cache", () => {
    const root = mkdtempSync(join(tmpdir(), "loop-gradle-"));
    try {
      const bat = join(root, "gradle-8.14.8-bin", "hash1", "gradle-8.14.8", "bin", "gradle.bat");
      mkdirSync(dirname(bat), { recursive: true });
      writeFileSync(bat, "@echo off\r\n");
      expect(loop.scanGradleCache(root)).toEqual([{ version: "8.14.8", bat }]);
      expect(loop.scanGradleCache(join(root, "missing"))).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("files copied into the bundle", () => {
  it("never copies Cordova files into the bundle", () => {
    expect(loop.shippedFiles(["index.html", "cordova.js", "cordova_plugins.js", "sw.js"])).toEqual([
      "index.html",
      "sw.js",
    ]);
  });

  it("never ships the host's pairing record, even when it sits in www", () => {
    expect(loop.NEVER_SHIP).toContain("pair-code.json");
    expect(loop.shippedFiles(["index.html", "pair-code.json", "sw.js"])).toEqual([
      "index.html",
      "sw.js",
    ]);
  });

  it("flags a pair-code.json left in the bundle from an earlier build", () => {
    const shipped = loop.shippedFiles(["index.html", "pair-code.json"]);
    expect(
      loop.staleBundleFiles({ assetNames: ["index.html", "pair-code.json"], shipped }),
    ).toEqual(["pair-code.json"]);
  });

  it("flags old copies left behind after a www file was removed", () => {
    expect(
      loop.staleBundleFiles({
        assetNames: ["index.html", "old.js", "cordova.js"],
        shipped: ["index.html"],
      }),
    ).toEqual(["old.js"]);
    expect(
      loop.staleBundleFiles({
        assetNames: ["index.html", "cordova.js", "cordova_plugins.js"],
        shipped: ["index.html"],
      }),
    ).toEqual([]);
  });

  it("reports the known venice-models.json drift without failing, and fails on any other drift or a missing file", () => {
    const known = loop.driftReport({
      www: { "venice-models.json": "h1", "x.js": "h2" },
      assets: { "venice-models.json": "h9", "x.js": "h2" },
    });
    expect(known.changed).toEqual([]);
    expect(known.known).toEqual(["venice-models.json"]);
    expect(loop.driftReport({ www: { "x.js": "h1" }, assets: { "x.js": "h2" } }).changed).toEqual([
      "x.js",
    ]);
    expect(loop.driftReport({ www: { "new.js": "h" }, assets: {} }).missing).toEqual(["new.js"]);
  });

  it("keeps a file that had CRLF line endings in CRLF", () => {
    expect(
      loop.checkLineEndings({ path: "images-tab.js", headText: "a\r\nb\r\n", workText: "a\nb\n" })
        .ok,
    ).toBe(false);
    expect(
      loop.checkLineEndings({
        path: "images-tab.js",
        headText: "a\r\nb\r\n",
        workText: "a\r\nb\r\n",
      }).ok,
    ).toBe(true);
    expect(loop.checkLineEndings({ path: "new.js", headText: "", workText: "a\n" }).ok).toBe(true);
  });

  it("retries transient EINVAL and EBUSY errors, but not a missing file, and gives up after the last attempt", async () => {
    const sleep = async () => {};
    let calls = 0;
    const transient = Object.assign(new Error("write failed"), { code: "EINVAL" });
    await expect(
      loop.withRetry(
        async () => {
          calls++;
          if (calls < 3) throw transient;
          return "ok";
        },
        { attempts: 4, sleep },
      ),
    ).resolves.toBe("ok");
    expect(calls).toBe(3);

    calls = 0;
    const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });
    await expect(
      loop.withRetry(
        async () => {
          calls++;
          throw missing;
        },
        { attempts: 4, sleep },
      ),
    ).rejects.toThrow("no such file");
    expect(calls).toBe(1);

    calls = 0;
    await expect(
      loop.withRetry(
        async () => {
          calls++;
          throw transient;
        },
        { attempts: 3, sleep },
      ),
    ).rejects.toThrow("write failed");
    expect(calls).toBe(3);
  });
});

describe("a run repeats only the work its inputs require", () => {
  it("installs and probes unless the run was told not to, and --no-install touches no device", () => {
    expect(loop.planRun([])).toEqual({ force: false, install: true, probe: true });
    expect(loop.planRun(["--force"])).toEqual({ force: true, install: true, probe: true });
    expect(loop.planRun(["--no-probe"])).toEqual({ force: false, install: true, probe: false });
    expect(loop.planRun(["--no-install"])).toEqual({ force: false, install: false, probe: false });
  });

  it("skips the tests only when every input matches the last green run", () => {
    const shipped = ["a.js", "b.js"];
    const hashes = { "a.js": "1", "b.js": "2" };
    const testHashes = { "src/x.test.ts": "t1" };
    const green = { hashes, testHashes, toolHash: "tool1" };
    expect(loop.changedInputs({ shipped, hashes, testHashes, toolHash: "tool1", green })).toEqual({
      changedShipped: [],
      changedTests: [],
    });
    expect(
      loop.changedInputs({
        shipped,
        hashes: { ...hashes, "a.js": "9" },
        testHashes,
        toolHash: "tool1",
        green,
      }).changedShipped,
    ).toEqual(["a.js"]);
    expect(
      loop.changedInputs({
        shipped,
        hashes,
        testHashes: { "src/x.test.ts": "t2" },
        toolHash: "tool1",
        green,
      }).changedTests,
    ).toEqual(["src/x.test.ts"]);
    expect(
      loop.changedInputs({ shipped, hashes, testHashes, toolHash: "tool2", green }).changedTests,
    ).toEqual(["src/release-loop.test.ts"]);
  });

  it("treats every input as changed when no green run is recorded", () => {
    const r = loop.changedInputs({
      shipped: ["a.js"],
      hashes: { "a.js": "1" },
      testHashes: { "src/x.test.ts": "t" },
      toolHash: "tool",
      green: null,
    });
    expect(r.changedShipped).toEqual(["a.js"]);
    expect(r.changedTests).toEqual(["src/x.test.ts", "src/release-loop.test.ts"]);
  });
});

describe("the import graph decides which tests a change can reach", () => {
  it("reads relative imports, dynamic imports and re-exports, and ignores packages", () => {
    const src =
      'import { x } from "./a.js";\nexport * from \'./b/c.js\';\nconst m = await import("./d.js");\nimport "lodash";';
    expect(loop.relativeImports(src)).toEqual(["./a.js", "./b/c.js", "./d.js"]);
  });

  it("maps each module to the modules that import it, resolving paths from the importer's folder", () => {
    const importers = loop.buildImporters({
      "a.js": 'import "./b.js";',
      "css/x.js": 'import "../b.js";',
      "b.js": "",
    });
    expect(importers.get("b.js")).toEqual(["a.js", "css/x.js"]);
  });

  it("reaches a test that only imports the changed module through another module", () => {
    const importers = new Map([["ladder-routing-chart.js", ["ladder-plan-view.js"]]]);
    const tests = new Map([
      ["routing.test.ts", 'readFileSync(join(www, "ladder-routing-chart.js"))'],
      ["plan.test.ts", 'readFileSync(join(www, "ladder-plan-view.js"))'],
    ]);
    expect(loop.pickTargetedTests(["ladder-routing-chart.js"], tests, [], importers).files).toEqual(
      ["plan.test.ts", "routing.test.ts"],
    );
    // Without the graph the plan test is never selected: the gap this test guards against.
    expect(loop.pickTargetedTests(["ladder-routing-chart.js"], tests).files).toEqual([
      "routing.test.ts",
    ]);
  });
});

describe("tests: run what a change can affect, and the full suite when we cannot tell", () => {
  const tests = new Map([
    ["a.test.ts", 'readFileSync(join(www, "ladder-view.js"))'],
    ["b.test.ts", 'readFileSync(join(www, "images-tab.js"))'],
  ]);

  it("runs only the tests that mention each changed file", () => {
    expect(loop.pickTargetedTests(["ladder-view.js"], tests)).toEqual({
      mode: "targeted",
      files: ["a.test.ts"],
      unmapped: [],
    });
  });

  it("falls back to the full suite when a changed file has no test that mentions it", () => {
    expect(loop.pickTargetedTests(["brand-new.js"], tests)).toEqual({
      mode: "full",
      files: [],
      unmapped: ["brand-new.js"],
    });
  });

  it("runs a test file that changed even when no shipped file did, so an edited test is never skipped", () => {
    expect(loop.pickTargetedTests([], tests, ["b.test.ts"])).toEqual({
      mode: "targeted",
      files: ["b.test.ts"],
      unmapped: [],
    });
  });

  it('matches a file written as a path join, such as join(www, "css", "images-tab.css")', () => {
    const named = new Map([["x.test.ts", 'readFileSync(join(www, "css", "images-tab.css"))']]);
    expect(loop.pickTargetedTests(["css/images-tab.css"], named).files).toEqual(["x.test.ts"]);
  });

  it("runs nothing when nothing changed", () => {
    expect(loop.pickTargetedTests([], tests).mode).toBe("none");
  });
});

describe("a build-only run checks neither the host nor the devices", () => {
  it("skips the host probe and the device check when the run does not install", () => {
    expect(loop.guardSteps(loop.planRun(["--no-install"]))).toEqual({
      hostProbe: false,
      devices: false,
    });
  });

  it("checks the host and the devices before an install", () => {
    expect(loop.guardSteps(loop.planRun([]))).toEqual({ hostProbe: true, devices: true });
  });

  it("checks the host and the devices when an install runs without its probe", () => {
    // An install needs a host the devices can pair with, whether or not the phone check runs afterwards.
    expect(loop.guardSteps(loop.planRun(["--no-probe"]))).toEqual({
      hostProbe: true,
      devices: true,
    });
  });
});

describe("install and pairing gates: no build is released while a device cannot pair", () => {
  it("refuses to install while the host is hung, down or unknown", () => {
    expect(loop.installGate("hung")).toMatch(/host is hung/);
    expect(loop.installGate("down")).toMatch(/host is down/);
    expect(loop.installGate("unknown")).toMatch(/host is unknown/);
    expect(loop.installGate("up")).toBeNull();
  });

  it("names a device that is not connected to the host, and the run fails", () => {
    const problems = loop.pairingProblems([
      { role: "phone", serial: "PHONE_SERIAL", state: "blocked" },
      { role: "tablet", serial: "TABLET_SERIAL", state: "connected" },
    ]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/phone PHONE_SERIAL is not connected to the host/);
  });

  it("counts a device whose WebView never started as not connected", () => {
    const problems = loop.pairingProblems([
      { role: "phone", serial: "PHONE_SERIAL", state: "no devtools socket within 20 s" },
    ]);
    expect(problems).toHaveLength(1);
  });

  it("passes only when every checked device is connected", () => {
    expect(
      loop.pairingProblems([
        { role: "phone", serial: "PHONE_SERIAL", state: "connected" },
        { role: "tablet", serial: "TABLET_SERIAL", state: "connected" },
      ]),
    ).toEqual([]);
  });

  it("never passes with no device checked", () => {
    expect(loop.pairingProblems([])).toEqual(["no device was checked"]);
  });
});

describe("a device probe reads only its own WebView, through a forward that took", () => {
  it("refuses to read when the port forward did not take", () => {
    const problem = loop.forwardProblem(
      { code: 1, stderr: "cannot bind to 127.0.0.1:9444" },
      "PHONE_SERIAL",
    );
    expect(problem).toMatch(/port forward to PHONE_SERIAL failed/);
  });

  it("reads once the forward took", () => {
    expect(loop.forwardProblem({ code: 0, stderr: "" }, "TABLET_SERIAL")).toBeNull();
  });
});

describe("the HEAD versions of changed www files come from one git call", () => {
  const sha = "a".repeat(40);
  const header = (size: number) => Buffer.from(`${sha} blob ${size}\n`, "utf8");
  const entry = (text: string) =>
    Buffer.concat([header(Buffer.byteLength(text)), Buffer.from(text, "utf8"), Buffer.from("\n")]);

  it("returns each file's text, and null for a file that is not in HEAD", () => {
    const out = Buffer.concat([
      entry("a\r\nb\r\n"),
      Buffer.from("HEAD:new.js missing\n"),
      entry(""),
    ]);
    const got = loop.parseCatFileBatch(out, ["HEAD:a.js", "HEAD:new.js", "HEAD:empty.js"]);
    expect(got.get("HEAD:a.js")).toBe("a\r\nb\r\n");
    expect(got.get("HEAD:new.js")).toBeNull();
    expect(got.get("HEAD:empty.js")).toBe("");
  });

  it("reads by byte count, so content that looks like a header or holds a NUL byte is not misread", () => {
    const tricky = "HEAD:x.js missing\n\u0000end";
    const out = Buffer.concat([entry(tricky), entry("ok\n")]);
    const got = loop.parseCatFileBatch(out, ["HEAD:x.js", "HEAD:y.js"]);
    expect(got.get("HEAD:x.js")).toBe(tricky);
    expect(got.get("HEAD:y.js")).toBe("ok\n");
  });

  it("refuses output that stops before a file's last byte, instead of returning a cut-off file", () => {
    const cut = Buffer.concat([header(5), Buffer.from("ab")]);
    expect(() => loop.parseCatFileBatch(cut, ["HEAD:a.js"])).toThrow(/ended early/);
  });
});

describe("the vitest run goes through node directly, with no shell and no npx", () => {
  it("calls the local vitest entry point, which exists under apps/phone", () => {
    expect(existsSync(loop.VITEST_ENTRY)).toBe(true);
    expect(loop.vitestCommand(["src/a.test.ts"])).toEqual({
      file: process.execPath,
      args: [loop.VITEST_ENTRY, "run", "src/a.test.ts"],
    });
  });
});

describe("the release build uses the Gradle options that measured a gain, and no others", () => {
  it("builds with the configuration cache, which saved about 0.3 s per www-only build with identical APK entries", () => {
    expect(loop.gradleBuildArgs()).toEqual([
      "assembleRelease",
      "--console=plain",
      "-Dorg.gradle.configuration-cache=true",
    ]);
  });

  it("leaves the build cache and parallel mode off, since neither measured a gain on a www-only build", () => {
    expect(loop.gradleBuildArgs().some((a) => /org\.gradle\.(caching|parallel)/.test(a))).toBe(
      false,
    );
  });
});

describe("the APK bundle is checked against the source it claims to contain", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  function makeApk(entries: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), "loop-apk-"));
    dirs.push(dir);
    const apk = join(dir, "test.apk");
    const script =
      "import sys, json, zipfile\n" +
      "entries = json.loads(sys.argv[2])\n" +
      "z = zipfile.ZipFile(sys.argv[1], 'w')\n" +
      "for name, body in entries.items():\n" +
      "    z.writestr('assets/public/' + name, body)\n" +
      "z.close()\n";
    execFileSync(loop.pythonCommand(), ["-c", script, apk, JSON.stringify(entries)]);
    return apk;
  }

  it("passes an APK whose bundled files match the expected hashes", () => {
    const apk = makeApk({ "ladder-view.js": "new body", "app-version.js": "x" });
    const expectedHashes = {
      "ladder-view.js": loop.hashBytes("new body"),
      "app-version.js": loop.hashBytes("x"),
    };
    expect(loop.checkApkBundle({ apkPath: apk, expectedHashes }).ok).toBe(true);
  });

  it("finds a stale file inside the APK, the case where Gradle packaged old assets", () => {
    const apk = makeApk({ "ladder-view.js": "old body", "app-version.js": "x" });
    const r = loop.checkApkBundle({
      apkPath: apk,
      expectedHashes: {
        "ladder-view.js": loop.hashBytes("new body"),
        "app-version.js": loop.hashBytes("x"),
      },
    });
    expect(r.ok).toBe(false);
    expect(r.mismatched).toEqual(["ladder-view.js"]);
  });

  it("flags a stale file that is in the APK but no longer in www", () => {
    const apk = makeApk({ "ladder-view.js": "x", "old.js": "y" });
    const r = loop.checkApkBundle({
      apkPath: apk,
      expectedHashes: { "ladder-view.js": loop.hashBytes("x") },
    });
    expect(r.ok).toBe(false);
    expect(r.extra).toEqual(["old.js"]);
  });

  it("reports a file that should be in the APK but is not", () => {
    const apk = makeApk({ "app-version.js": "x" });
    expect(
      loop.checkApkBundle({ apkPath: apk, expectedHashes: { "sw.js": loop.hashBytes("y") } })
        .missing,
    ).toEqual(["sw.js"]);
  });
});

describe("assumptions in the ladder, tested with counterexamples", () => {
  const plan = { aaAvailable: true, tiers: [] };

  function fakeEl(tagName: string) {
    const listeners = new Map<string, Array<(ev: unknown) => void>>();
    const el = {
      tagName,
      innerHTML: "",
      children: [] as unknown[],
      setAttribute: () => {},
      addEventListener: (t: string, fn: (ev: unknown) => void) => {
        listeners.set(t, [...(listeners.get(t) ?? []), fn]);
      },
      dispatch: (t: string, ev: unknown) => {
        for (const fn of listeners.get(t) ?? []) fn(ev);
      },
      appendChild(c: unknown) {
        el.children.push(c);
        return c;
      },
      querySelector: () => null,
      remove: () => {},
      focus: () => {},
      classList: { toggle: () => {} },
    };
    return el;
  }

  function fakeHost() {
    const body = fakeEl("body");
    const doc = {
      body,
      head: fakeEl("head"),
      createElement: (tag: string) => fakeEl(tag),
      getElementById: () => null,
      addEventListener: () => {},
    };
    const win: Record<string, unknown> = { addEventListener: () => {} };
    const overlay = () => body.children[body.children.length - 1] as ReturnType<typeof fakeEl>;
    return { doc, win, overlay };
  }

  function memoryStorage(initial: Record<string, string> = {}) {
    const data = new Map(Object.entries(initial));
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, String(v)),
      removeItem: (k: string) => void data.delete(k),
    };
  }

  // Runs fn with the given storage as the page's localStorage, then puts the original back.
  async function withStorage(storage: unknown, fn: () => Promise<void>) {
    const g = globalThis as { localStorage?: unknown };
    const before = g.localStorage;
    g.localStorage = storage;
    try {
      await fn();
    } finally {
      g.localStorage = before;
    }
  }

  it("opens the routing view before the host has sent a plan, without throwing", async () => {
    const { doc, win, overlay } = fakeHost();
    await withStorage(memoryStorage(), async () => {
      const ladder = createLadder({
        doc: doc as never,
        win: win as never,
        getRoutingPlan: () => undefined as never,
      });
      expect(() => ladder.open({ category: ROUTING_CATEGORY })).not.toThrow();
      await new Promise((r) => setTimeout(r, 20));
      expect(overlay().innerHTML.length).toBeGreaterThan(0);
    });
  });

  it("opens with defaults when the saved ladder preferences are corrupt", async () => {
    const { doc, win, overlay } = fakeHost();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(snapshotText)) as typeof fetch;
    try {
      const corrupt = { getItem: () => "{not json", setItem: () => {}, removeItem: () => {} };
      await withStorage(corrupt, async () => {
        const ladder = createLadder({
          doc: doc as never,
          win: win as never,
          getRoutingPlan: () => plan as never,
        });
        expect(() => ladder.open({ category: "aa_coding_agent" })).not.toThrow();
        await new Promise((r) => setTimeout(r, 20));
        expect(overlay().innerHTML).toContain('id="lLegend"');
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("starts with the legend hidden on a phone-width screen, and shown on a wide one", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => new Response(snapshotText)) as typeof fetch;
    try {
      for (const [matches, expectChecked] of [
        [true, false],
        [false, true],
      ] as const) {
        const { doc, win, overlay } = fakeHost();
        win.matchMedia = () => ({ matches });
        await withStorage(memoryStorage(), async () => {
          const ladder = createLadder({
            doc: doc as never,
            win: win as never,
            getRoutingPlan: () => plan as never,
          });
          ladder.open({ category: "aa_coding_agent" });
          await new Promise((r) => setTimeout(r, 20));
          const html = overlay().innerHTML;
          expect(html.includes('id="lLegend" checked')).toBe(expectChecked);
        });
      }
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("says the scores are unavailable, not loading forever, when the snapshot and the live export both fail", async () => {
    const { doc, win, overlay } = fakeHost();
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      throw new Error("offline");
    }) as typeof fetch;
    try {
      await withStorage(memoryStorage(), async () => {
        const ladder = createLadder({
          doc: doc as never,
          win: win as never,
          getRoutingPlan: () => plan as never,
        });
        ladder.open({ category: "aa_coding_agent" });
        await new Promise((r) => setTimeout(r, 40));
        const html = overlay().innerHTML;
        expect(html).toContain("available right now");
        expect(html).not.toContain("Loading");
      });
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("draws an empty routing chart for a plan with no tiers, and for a plan that is still undefined", () => {
    expect(() => routingChartHtml({ aaAvailable: true, tiers: [] } as never)).not.toThrow();
    expect(() => routingChartHtml(undefined as never)).not.toThrow();
  });

  it("keeps the dot popup inside the chart at each corner and edge", () => {
    const chart = { width: 379, height: 460 };
    const size = { width: 260, height: 276 };
    for (const [x, y] of [
      [0, 0],
      [378, 0],
      [0, 459],
      [378, 459],
      [189, 230],
      [5, 5],
    ]) {
      const spot = dotPopupPlacement({ left: x, top: y, width: 8, height: 8 }, chart, size);
      expect(spot.left).toBeGreaterThanOrEqual(0);
      expect(spot.top).toBeGreaterThanOrEqual(0);
      expect(spot.left).toBeLessThanOrEqual(chart.width);
      expect(spot.top).toBeLessThanOrEqual(chart.height);
      expect(spot.maxHeight).toBeGreaterThan(0);
    }
  });
});
