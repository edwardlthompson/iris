import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("permanent pairing invariant", () => {
  const boot = readFileSync(join(www, "boot.js"), "utf8");

  it("removes iris.deviceToken ONLY inside explicit unpair()", () => {
    const matches = boot.match(/localStorage\.removeItem\("iris\.deviceToken"\)/g) || [];
    expect(matches).toHaveLength(1);
    const unpairStart = boot.indexOf("function unpair()");
    const unpairEnd = boot.indexOf("\nfunction ", unpairStart + 10);
    const unpairBody = boot.slice(unpairStart, unpairEnd);
    expect(unpairBody).toContain('localStorage.removeItem("iris.deviceToken")');
  });

  it("reuses the saved deviceToken during boot ladder walks (no duplicate token churn)", () => {
    expect(boot).not.toMatch(/walkRungs\(ladder,\s*code,\s*""\)/);
    expect(boot).toContain("walkRungs(ladder, code, savedToken)");
  });

  it("restores pairing from Android native SharedPreferences on boot and reconnect", () => {
    expect(boot).toContain("async function restoreNativePair()");
    expect(boot).toContain("readNativePair()");
    const bootIdx = boot.indexOf("/** Auto-login:");
    const bootTail = boot.slice(bootIdx);
    expect(bootTail.indexOf("await restoreNativePair()")).toBeGreaterThan(-1);
    expect(bootTail.indexOf("await restoreNativePair()")).toBeLessThan(
      bootTail.indexOf("await openNewerUi()"),
    );
  });

  it("never jumps the native Android app off http://localhost via openNewerUi()", () => {
    const fnStart = boot.indexOf("async function openNewerUi()");
    const fnBody = boot.slice(fnStart, fnStart + 400);
    expect(fnBody).toContain("if (isNativeApp()) return false;");
  });

  it("never opens the pairing gate on fingerprint_mismatch or proof_mismatch errors", () => {
    const fpIdx = boot.indexOf('msg.reason === "fingerprint_mismatch"');
    const fpBlock = boot.slice(fpIdx, fpIdx + 300);
    expect(fpBlock).not.toContain("setGateOpen(true)");
    expect(fpBlock).not.toContain("stopNativeLink");
    expect(fpBlock).not.toContain("removeItem");
  });
});
