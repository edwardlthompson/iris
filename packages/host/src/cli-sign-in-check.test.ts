import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createInstallRuntime } from "./cli-install-runtime.js";
import type { CliCatalogEntry } from "./cli-setup-catalog.js";
import type { CliToolStatus } from "./cli-setup.js";

/**
 * The sign-in check of a command-line leg, run against real programs: this Node binary, with a script
 * that exits with the code the test chooses. A check that could not run says nothing about sign-in (null),
 * and a sign-out is reported only after the repeat also fails.
 */
function exitEntry(script: string): CliCatalogEntry {
  return {
    id: "antigravity",
    signInCheck: { kind: "exit", args: ["-e", script] },
  } as unknown as CliCatalogEntry;
}

function toolAt(path: string | null): CliToolStatus {
  return {
    id: "antigravity",
    installed: path !== null,
    path,
    version: "1",
    warning: null,
  } as CliToolStatus;
}

describe("the sign-in check of a command-line leg", () => {
  const runtime = createInstallRuntime();

  it("is signed in when the status command exits 0", async () => {
    expect(await runtime.isSignedIn(exitEntry("process.exit(0)"), toolAt(process.execPath))).toBe(
      true,
    );
  });

  it("is signed out when the status command keeps exiting with an error", async () => {
    expect(await runtime.isSignedIn(exitEntry("process.exit(1)"), toolAt(process.execPath))).toBe(
      false,
    );
  });

  it("does not say signed out when the status command cannot start", async () => {
    const missing = join(tmpdir(), "iris-no-such-cli-for-sign-in-check.exe");
    expect(await runtime.isSignedIn(exitEntry("process.exit(0)"), toolAt(missing))).toBeNull();
  });

  it("is signed in when a one-off failure is followed by a success", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-sign-in-check-"));
    const flag = join(dir, "first-run-done");
    try {
      const script = `const fs = require("fs"); const f = ${JSON.stringify(flag)}; if (!fs.existsSync(f)) { fs.writeFileSync(f, "1"); process.exit(1); } process.exit(0);`;
      expect(await runtime.isSignedIn(exitEntry(script), toolAt(process.execPath))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
