/**
 * Rule R-20 (docs/IRIS_RULES.md). A failing read-only check (tests, verify, a `--check` status script, git and gh status
 * queries) reports a result.
 * It is not a retry loop, so it gets more identical results before Iris ends the run. These tests pin the classifier
 * and the three places that count repeats: the signature counter, the command-error counter and the loop detector.
 * Permissions do not change: the shell guard still decides what may run.
 */
import { describe, expect, it } from "vitest";
import {
  failureRepeatLimit,
  isReadOnlyCheckCommand,
  READ_ONLY_CHECK_REPEAT_LIMIT,
  REPEAT_LIMIT,
  repeatedCommandError,
  repeatedFailure,
  StuckDetector,
  type StuckVerdict,
} from "./pool-guard-repeat.js";

const TALLY = JSON.stringify({
  command: "python scripts/lib/build_plan_tally.py --root . --check",
});
const INSTALL = JSON.stringify({ command: "npm install" });
const TALLY_OUT = "**Remaining:** AGENT 6 · AUTO 0 · HUMAN 0 · ADB 0 · **6 open**";

describe("isReadOnlyCheckCommand", () => {
  it("accepts verify, test, status and check commands", () => {
    for (const command of [
      "npm run verify",
      "pnpm test",
      "npx vitest run packages/host/src/a.test.ts",
      "python scripts/lib/build_plan_tally.py --root . --check",
      "node scripts/typecheck.mjs",
      "git status -sb",
      "git log --oneline -4",
      "git diff --stat",
      "git branch --show-current",
      "gh run list -R owner/repo --branch main --limit 6",
      "gh run view 51694112605 -R owner/repo --log-failed",
      'cd "C:/Users/edwar/Continuum Calendar" && npm run verify 2>&1 | tail -20',
      "git status -sb | Select-Object -First 25",
      "npm run verify > /dev/null 2>&1; echo done",
    ]) {
      expect(isReadOnlyCheckCommand(command), command).toBe(true);
    }
  });

  it("rejects anything that writes, changes history, or runs code it cannot read", () => {
    for (const command of [
      'git commit -m "chore: merge origin/main"',
      "git push origin main",
      "git merge origin/main",
      "git tag v2.2.0",
      "git pull --rebase origin main",
      "git diff --output=patch.txt",
      "npm run verify && git push origin main",
      "npm install",
      "gh release create v2.2.0",
      "gh workflow run verify.yml",
      "npm run verify > out.txt",
      "echo hi > BUILD_PLAN.md",
      "npm test | tee log.txt",
      "npx vitest run -u",
      "npx eslint src --fix",
      "python scripts/lib/tool.py --root .",
      "python -c \"import os; os.remove('x')\"",
      'powershell -c "npm run verify"',
      "node -e \"require('fs').rmSync('x')\"",
      "npm test $(rm -rf x)",
      "Get-ChildItem | ForEach-Object { Remove-Item $_ }",
      "Get-ChildItem | Where-Object { $_.Name -match 'x' } | Remove-Item",
      "",
    ]) {
      expect(isReadOnlyCheckCommand(command), command).toBe(false);
    }
  });
});

describe("failureRepeatLimit", () => {
  it("gives a failing read-only check the higher limit and everything else the usual three", () => {
    expect(READ_ONLY_CHECK_REPEAT_LIMIT).toBe(6);
    expect(failureRepeatLimit("propose_command", TALLY)).toBe(READ_ONLY_CHECK_REPEAT_LIMIT);
    expect(failureRepeatLimit("shell_session", JSON.stringify({ command: "npm run verify" }))).toBe(
      READ_ONLY_CHECK_REPEAT_LIMIT,
    );
    expect(failureRepeatLimit("propose_command", INSTALL)).toBe(REPEAT_LIMIT);
    expect(failureRepeatLimit("edit_file", TALLY)).toBe(REPEAT_LIMIT);
    expect(failureRepeatLimit("propose_command", "")).toBe(REPEAT_LIMIT);
  });
});

describe("a failing read-only check keeps its run going", () => {
  it("tells the model at the third identical result to finish the rest, without stopping", () => {
    const errCounts = new Map<string, number>();
    repeatedCommandError(errCounts, "propose_command", TALLY, TALLY_OUT, true);
    repeatedCommandError(errCounts, "propose_command", TALLY, TALLY_OUT, true);
    const third = repeatedCommandError(errCounts, "propose_command", TALLY, TALLY_OUT, true);
    expect(third.stop).toBe(false);
    expect(third.repeats).toBe(REPEAT_LIMIT);
    expect(third.note).toMatch(/read-only check/);
    expect(third.note).toMatch(/finish/);
  });

  it("stops it at the sixth identical result", () => {
    const errCounts = new Map<string, number>();
    const results = Array.from({ length: READ_ONLY_CHECK_REPEAT_LIMIT }, () =>
      repeatedCommandError(errCounts, "propose_command", TALLY, TALLY_OUT, true),
    );
    expect(results.slice(0, -1).some((r) => r.stop)).toBe(false);
    expect(results[results.length - 1]?.stop).toBe(true);
    expect(results[results.length - 1]?.note).toMatch(/failed 6 times/);
  });

  it("mutating commands still stop at the third identical failure", () => {
    const errCounts = new Map<string, number>();
    const results = Array.from({ length: REPEAT_LIMIT }, () =>
      repeatedCommandError(errCounts, "propose_command", INSTALL, "E404 not found", true),
    );
    expect(results.slice(0, -1).some((r) => r.stop)).toBe(false);
    expect(results[REPEAT_LIMIT - 1]?.stop).toBe(true);
  });

  it("the signature counter uses the same limits", () => {
    const counts = new Map<string, number>();
    const stops = Array.from(
      { length: READ_ONLY_CHECK_REPEAT_LIMIT },
      () => repeatedFailure(counts, "propose_command", TALLY, true).stop,
    );
    expect(stops.slice(0, -1).some(Boolean)).toBe(false);
    expect(stops[stops.length - 1]).toBe(true);

    const mutating = new Map<string, number>();
    const mutStops = Array.from(
      { length: REPEAT_LIMIT },
      () => repeatedFailure(mutating, "propose_command", INSTALL, true).stop,
    );
    expect(mutStops.slice(0, -1).some(Boolean)).toBe(false);
    expect(mutStops[REPEAT_LIMIT - 1]).toBe(true);
  });

  it("the loop detector uses the same limits, so a check is not stopped early there either", () => {
    const check = new StuckDetector();
    const verdicts: StuckVerdict[] = Array.from({ length: READ_ONLY_CHECK_REPEAT_LIMIT }, () =>
      check.recordAction("propose_command", TALLY, TALLY_OUT, true),
    );
    expect(verdicts.slice(0, -1).some((v) => v.stuck)).toBe(false);
    expect(verdicts[verdicts.length - 1]?.stuck).toBe(true);
    expect(verdicts[verdicts.length - 1]?.kind).toBe("repeat_action_error");

    const mutating = new StuckDetector();
    const mutVerdicts: StuckVerdict[] = Array.from({ length: REPEAT_LIMIT }, () =>
      mutating.recordAction("propose_command", INSTALL, "E404 not found", true),
    );
    expect(mutVerdicts.slice(0, -1).some((v) => v.stuck)).toBe(false);
    expect(mutVerdicts[REPEAT_LIMIT - 1]?.stuck).toBe(true);
  });
});
