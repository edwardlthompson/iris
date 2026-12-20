import { describe, expect, it } from "vitest";
import {
  checkClaims,
  summaryOf,
  verificationState,
  type GuardEntry,
} from "./pool-guard-evidence.js";

const edit = (seq: number, path = "DesktopApp.kt"): GuardEntry => ({
  seq,
  kind: "write",
  name: "edit_file",
  path,
  ok: true,
  output: `Edited ${path} (1 replacement).`,
});

const run = (seq: number, command: string, output: string, ok = true): GuardEntry => ({
  seq,
  kind: "command",
  name: "propose_command",
  command,
  ok,
  output,
});

describe("summaryOf", () => {
  it("reads Gradle and vitest summary lines", () => {
    expect(summaryOf("BUILD SUCCESSFUL in 31s")).toBe("pass");
    expect(summaryOf("12 tests completed, 3 failed\nBUILD FAILED in 12s")).toBe("fail");
    expect(summaryOf(" Test Files  575 passed | 4 skipped (579)\n      Tests  4232 passed")).toBe(
      "pass",
    );
    expect(summaryOf("Tests  1 failed | 4 passed")).toBe("fail");
    expect(summaryOf("type iris-desktop.txt printed nothing useful")).toBe("none");
  });
});

describe("checkClaims", () => {
  it("flags a success claim when no build or test ran at all", () => {
    const codes = checkClaims("All green: BUILD SUCCESSFUL.", [edit(1)]).map((v) => v.code);
    expect(codes).toContain("success-without-verification");
  });

  it("accepts a success claim after a passing run that follows the last edit", () => {
    const ledger = [edit(1), run(2, ".\\gradlew.bat :composeApp:test", "BUILD SUCCESSFUL in 30s")];
    expect(
      checkClaims("Tests pass. BUILD SUCCESSFUL.", ledger).filter((v) => v.severity === "block"),
    ).toEqual([]);
  });

  it("flags a success claim when the last run failed", () => {
    const ledger = [
      edit(1),
      run(2, "gradlew test", "12 tests completed, 1 failed\nBUILD FAILED in 9s"),
    ];
    expect(checkClaims("All green now.", ledger).map((v) => v.code)).toContain(
      "success-contradicted",
    );
  });

  it("flags a success claim when an edit came after the last passing run", () => {
    const ledger = [edit(1), run(2, "gradlew test", "BUILD SUCCESSFUL"), edit(3)];
    expect(checkClaims("BUILD SUCCESSFUL", ledger).map((v) => v.code)).toContain(
      "success-without-verification",
    );
  });

  it("flags a test count that no run printed (warning)", () => {
    const ledger = [edit(1), run(2, "gradlew test", "BUILD SUCCESSFUL")];
    const found = checkClaims("Added 179 tests, all passing.", ledger);
    expect(found.map((v) => v.code)).toContain("count-not-in-output");
    expect(found.find((v) => v.code === "count-not-in-output")?.severity).toBe("warn");
  });

  it("flags a file the report says it changed but the run never wrote (warning)", () => {
    const ledger = [edit(1, "DesktopApp.kt"), run(2, "gradlew test", "BUILD SUCCESSFUL")];
    expect(
      checkClaims("Changed DesktopEpisodeSourceTest.kt and DesktopApp.kt.", ledger).map(
        (v) => v.code,
      ),
    ).toContain("file-not-changed");
  });

  it("does not flag a plain report with no claims", () => {
    expect(checkClaims("I read the file and have a question.", [])).toEqual([]);
  });
});

describe("verificationState", () => {
  it("is not verified when an edit came after the latest run", () => {
    const s = verificationState([edit(1), run(2, "gradlew test", "BUILD SUCCESSFUL"), edit(3)]);
    expect(s.verifiedAfterLastChange).toBe(false);
  });

  it("is verified when the latest summary passed after the last change", () => {
    const s = verificationState([edit(1), run(2, "gradlew test", "BUILD SUCCESSFUL")]);
    expect(s).toEqual({ latest: "pass", verifiedAfterLastChange: true });
  });
});
