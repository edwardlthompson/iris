import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const catalog = JSON.parse(readFileSync(join(here, "catalog.json"), "utf8"));
const irisHostSrc = join(here, "..", "host", "src");
const insideIris = existsSync(irisHostSrc);

function readIris(rel) {
  return readFileSync(join(here, "..", "..", rel), "utf8");
}

describe("agent-traps standalone catalog & portability", () => {
  it("contains valid, unique T01..T31 trap entries with zero empty fields", () => {
    assert.ok(Array.isArray(catalog.traps) && catalog.traps.length >= 25);
    const seen = new Set();
    for (const t of catalog.traps) {
      assert.match(t.id, /^T\d{2}$/);
      assert.ok(!seen.has(t.id), `duplicate trap id ${t.id}`);
      seen.add(t.id);
      assert.ok(["fixed", "open"].includes(t.status), `bad status on ${t.id}`);
      for (const k of ["category", "title", "symptom", "fix", "testSuite"]) {
        assert.ok(typeof t[k] === "string" && t[k].trim().length > 0, `missing ${k} on ${t.id}`);
      }
      assert.ok(Array.isArray(t.irisFiles) && t.irisFiles.length > 0);
    }
  });

  it("stays strictly detachable with zero @iris/* imports inside packages/agent-traps", () => {
    for (const file of ["run.mjs", "traps.test.mjs", "package.json"]) {
      const text = readFileSync(join(here, file), "utf8");
      if (file === "package.json") {
        assert.ok(!text.includes("@iris/"), "package.json must not depend on @iris/*");
      } else {
        assert.ok(!/from\s+["']@iris\//.test(text), `${file} must not import @iris/*`);
      }
    }
  });

  it("covers portable contract assertions for Windows shell, compiler priority, safety, and LAN URI", () => {
    // T01: Windows ./script.bat detection
    assert.match("./gradlew.bat :app:test", /(?:^|[&|;\s])\.\/[A-Za-z0-9_.-]+\.(?:bat|cmd|exe)\b/i);
    // T03: Windows timeout.exe vs GNU timeout
    assert.match("timeout 60 cargo test", /(?:^|[&|;\s])timeout\s+\d+\s+\S/i);
    // T04: Rust error[E0223] must outrank compiler warnings
    const noisy = [
      "src/lib.rs:9:24: warning: unused import: Emitter",
      "src/lib.rs:10:1: warning: unused import: MouseButton",
      "error[E0223]: ambiguous associated type",
    ];
    const errors = noisy.filter((l) => /\berror(?:\[E\d+\])?:/i.test(l));
    assert.equal(errors.length, 1);
    assert.ok(errors[0].includes("error[E0223]"));
    // T17: Destructive device/DB commands blocked
    const guardRe =
      /\badb\s+(?:-s\s+\S+\s+)?uninstall\b|\bpm\s+clear\b|\b(?:DROP|TRUNCATE)\s+TABLE\b/i;
    assert.ok(guardRe.test("adb -s TABLET_SERIAL uninstall org.aetherfeed.app"));
    assert.ok(guardRe.test("DROP TABLE users;"));
    assert.ok(!guardRe.test("adb -s TABLET_SERIAL install -r app-debug.apk"));
    // T18: Signing secret keys matched
    const secretRe = /\b(?:store_password|key_password)\b|--ks-pass|-storepass|-keypass/i;
    assert.ok(secretRe.test("keytool -storepass secret123"));
    assert.ok(secretRe.test("store_password=abcd"));
    // T26 (known open trap): HiDPI asset filename should be distinguishable from email addresses
    const assetName = "128x128@2x.png";
    const naiveEmail = /[\w.-]+@[\w.-]+\.\w+/;
    assert.ok(
      naiveEmail.test(assetName),
      "Documents T26: naive email regex falsely redacts @2x.png",
    );
  });
});

describe(
  "Iris regression wiring checks (skipped automatically when detached)",
  { skip: !insideIris },
  () => {
    it("T01/T02/T03: Windows command normalization and cmd.exe/pipe/timeout hints exist", () => {
      const repair = readIris("packages/host/src/pool-tool-repair.ts");
      assert.match(repair, /export function normalizeWindowsShellCommand/);
      assert.match(repair, /exit 255/i);
      assert.match(repair, /FILTER_AFTER_PIPE/);
      assert.match(repair, /not GNU timeout/i);
    });

    it("T04/T08: post-edit diagnostics pins compiler errors and walks nested tsc", () => {
      const diag = readIris("packages/host/src/pool-diagnostics.ts");
      assert.match(diag, /export function prioritizeCompilerErrors/);
      assert.match(diag, /findNearestJsEntry/);
      assert.ok(
        !diag.includes("out.slice(0, 600)"),
        "must not regress to raw 600-char slice hiding errors",
      );
    });

    it("T05/T06: pool-tools kills PID tree synchronously and drains exited processes", () => {
      const tools = readIris("packages/host/src/pool-tools.ts");
      assert.match(tools, /taskkill/);
      assert.match(tools, /normalizeWindowsShellCommand/);
    });

    it("T07: pool-verify walks nested package.json, Cargo.toml, and gradlew", () => {
      const verify = readIris("packages/host/src/pool-verify.ts");
      assert.match(verify, /findNearestManifestDir/);
      assert.match(verify, /gradlew\.bat/);
      assert.match(verify, /Cargo\.toml/);
    });

    it("T09: repeat-guard fingerprints error lines instead of raw preamble", () => {
      const repeat = readIris("packages/host/src/pool-guard-repeat.ts");
      assert.match(repeat, /export function normalizeErrorFingerprint/);
    });

    it("T10/T11/T12/T13/T14/T15: supervisor & runtime regressions stay guarded", () => {
      const reqs = readIris("packages/host/src/supervisor/requirements.ts");
      assert.match(reqs, /extractRequirementsChecklist/);

      const compact = readIris("packages/host/src/pool-compact.ts");
      assert.match(compact, /upsertPinnedWorkingState/);

      const runtime = readIris("packages/host/src/pool-runtime.ts");
      assert.match(runtime, /modifiedPaths\.size === 1/, "multi-file edits must not auto-snapBack");
      assert.match(
        runtime,
        /firstErr\?\.name !== "propose_command"/,
        "command failures must not auto-snapBack",
      );
      assert.match(runtime, /modifiedPaths\.clear\(\)/, "snapBack must clear modifiedPaths");
      assert.match(runtime, /Passed commands this turn/);

      const finish = readIris("packages/host/src/supervisor/finish.ts");
      assert.match(finish, /cmdPassedInLedger/);

      const audit = readIris("packages/host/src/supervisor/audit-packet.ts");
      assert.match(audit, /SHA256SUMS/);
    });

    it("T17/T18/T19: destructive guards, keystore redaction, and failure log exist", () => {
      const guard = readIris("packages/host/src/pool-guard-commands.ts");
      assert.match(guard, /uninstall/);
      assert.match(guard, /pm\\s\+clear/);

      const redact = readIris("packages/host/src/error-redact.ts");
      assert.match(redact, /store\[_-\]\?password/);
      assert.match(redact, /ks-pass/);

      assert.ok(existsSync(join(irisHostSrc, "prompt-failure-log.ts")));
      assert.ok(existsSync(join(irisHostSrc, "failures-cli.ts")));
    });

    it("T20/T23/T24/T25: broadcastChat, Ollama VRAM unload, safe-mode ComfyUI start, and OOM flush exist", () => {
      const control = readIris("packages/host/src/control.ts");
      assert.match(control, /const broadcastChat =/);

      const img = readIris("packages/host/src/image-service.ts");
      assert.match(img, /defaultUnloadOllama/);
      assert.match(img, /defaultFreeComfy/);
      assert.ok(
        !/settings\.unrestricted\s*&&\s*msg\.cloudMode !== "cloud"/.test(img),
        "Safe mode must not block ComfyUI auto-start",
      );
    });

    it("T28/T29/T30/T31: chained verification, verb-list split, release proof gate, and bulk git add scratch guard exist", () => {
      const finish = readIris("packages/host/src/supervisor/finish.ts");
      assert.match(finish, /singleCmdPassedInLedger/);
      assert.match(finish, /hasReleaseVerificationInLedger/);

      const reqs = readIris("packages/host/src/supervisor/requirements.ts");
      assert.match(reqs, /splitShortActionList/);

      const guard = readIris("packages/host/src/pool-guard-commands.ts");
      assert.match(guard, /export function gitBulkAddScratchReason/);

      const runtime = readIris("packages/host/src/pool-runtime.ts");
      assert.match(runtime, /gitBulkAddScratchReason/);

      const prompt = readIris("packages/host/src/pool-local-prompt.ts");
      assert.match(prompt, /release-please is NOT a completed release/);
    });
  },
);
