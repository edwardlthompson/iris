import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { formatContextModeOverlay, resolveContextMode } from "./context-modes.js";
import { auditDiffForDebugStatements, detectDocSprawl } from "./diff-hygiene-audit.js";
import {
  formatVerificationReport,
  passAllK,
  passAtK,
  summarizeEvalTrials,
} from "./eval-metrics.js";
import { detectPackageManager } from "./package-manager.js";
import { evaluateSessionPatterns, writeLearnedSkillDrafts } from "./session-pattern-eval.js";
import { checkStrategicCompact, StrategicCompactAdvisor } from "./strategic-compact.js";

const tmpDirs: string[] = [];
function makeTmp(prefix: string): string {
  const d = mkdtempSync(join(tmpdir(), prefix));
  tmpDirs.push(d);
  return d;
}

afterEach(() => {
  while (tmpDirs.length) rmSync(tmpDirs.pop()!, { recursive: true, force: true });
});

describe("ECC parity modules (clean-room)", () => {
  it("ECC-01: suggests strategic compaction at threshold and every interval thereafter", () => {
    expect(checkStrategicCompact(49, { threshold: 50, interval: 25 }).shouldSuggest).toBe(false);
    expect(checkStrategicCompact(50, { threshold: 50, interval: 25 }).shouldSuggest).toBe(true);
    expect(checkStrategicCompact(74, { threshold: 50, interval: 25 }).shouldSuggest).toBe(false);
    expect(checkStrategicCompact(75, { threshold: 50, interval: 25 }).shouldSuggest).toBe(true);
    const advisor = new StrategicCompactAdvisor({ threshold: 3, interval: 2 });
    expect(advisor.recordToolCall("s1").shouldSuggest).toBe(false);
    expect(advisor.recordToolCall("s1").shouldSuggest).toBe(false);
    expect(advisor.recordToolCall("s1").shouldSuggest).toBe(true);
    advisor.reset("s1");
    expect(advisor.countFor("s1")).toBe(0);
  });

  it("ECC-02: evaluates session patterns only above message floor and writes draft skills", () => {
    const short = Array.from({ length: 5 }, () => ({ role: "user" as const, text: "hi" }));
    expect(evaluateSessionPatterns(short, { minUserMessages: 10 })).toEqual([]);
    const events = [
      ...Array.from({ length: 10 }, () => ({ role: "user" as const, text: "step" })),
      { role: "tool" as const, toolName: "run", failed: true, command: "pnpm test" },
      { role: "tool" as const, toolName: "edit", failed: false, filePath: "src/a.ts" },
      { role: "tool" as const, toolName: "run", failed: true, command: "pnpm test" },
      { role: "tool" as const, toolName: "edit", failed: false, filePath: "src/a.ts" },
      { role: "tool" as const, toolName: "read", failed: false, filePath: "src/a.ts" },
      { role: "tool" as const, toolName: "read", failed: false, filePath: "src/b.ts" },
      { role: "tool" as const, toolName: "read", failed: false, filePath: "src/b.ts" },
      { role: "tool" as const, toolName: "read", failed: false, filePath: "src/b.ts" },
      { role: "tool" as const, toolName: "run", failed: false, command: "pnpm test" },
    ];
    const candidates = evaluateSessionPatterns(events, { sessionId: "abc123" });
    expect(candidates.map((c) => c.category)).toEqual([
      "error-resolution",
      "debugging",
      "workflow",
    ]);
    const dir = makeTmp("iris-learned-");
    const files = writeLearnedSkillDrafts(candidates, dir);
    expect(files.length).toBe(3);
    expect(existsSync(files[0]!)).toBe(true);
    expect(readFileSync(files[0]!, "utf8")).toContain("status: draft");
  });

  it("ECC-03: resolves and formats built-in dev, research, and review context modes", () => {
    const review = resolveContextMode("REVIEW");
    expect(review?.id).toBe("review");
    expect(formatContextModeOverlay(review!)).toContain("Context Mode: Review");
    expect(resolveContextMode("unknown")).toBeNull();
  });

  it("ECC-04: computes unbiased pass@k, pass^k, and 6-phase verification reports", () => {
    expect(passAtK(4, 2, 1)).toBe(0.5);
    expect(passAtK(4, 2, 2)).toBe(0.8333);
    expect(passAtK(4, 2, 3)).toBe(1);
    expect(passAllK(4, 2, 3)).toBe(0.125);
    const summary = summarizeEvalTrials([
      { id: "t1", trials: [true, true, true] },
      { id: "t2", trials: [false, true, false] },
    ]);
    expect(summary.allPassedTasks).toBe(1);
    expect(summary.meanPassAtK).toBe(1);
    const okReport = formatVerificationReport([
      { phase: "build", ok: true, summary: "ok" },
      { phase: "test", ok: false, summary: "1 failed" },
    ]);
    expect(okReport.ok).toBe(false);
    expect(okReport.text).toContain("[FAIL] test: 1 failed");
    expect(okReport.text).toContain("[SKIP] security: not run");
  });

  it("ECC-05: audits added diff lines for stray debug calls and flags unsolicited doc sprawl", () => {
    const diff = [
      "+++ b/src/app.ts",
      "+console.log('oops')",
      "+// console.log('comment ok')",
      "+debugger;",
      "+++ b/src/app.test.ts",
      "+console.log('allowed in tests')",
    ].join("\n");
    const findings = auditDiffForDebugStatements(diff);
    expect(findings.map((f) => `${f.file}:${f.kind}`)).toEqual([
      "src/app.ts:console.log",
      "src/app.ts:debugger",
    ]);
    expect(
      detectDocSprawl([
        "NOTES.md",
        "temp/scratch.txt",
        "README.md",
        "docs/INSPIRATION.md",
        "BUILD_PLAN.md",
      ]),
    ).toEqual(["NOTES.md", "temp/scratch.txt"]);
  });

  it("ECC-06: detects package manager from env, packageManager field, and lockfiles", () => {
    const dir = makeTmp("iris-pm-");
    writeFileSync(join(dir, "yarn.lock"), "");
    expect(detectPackageManager(dir, {}).name).toBe("yarn");
    writeFileSync(join(dir, "package.json"), JSON.stringify({ packageManager: "bun@1.2.0" }));
    expect(detectPackageManager(dir, {}).name).toBe("bun");
    expect(detectPackageManager(dir, { IRIS_PACKAGE_MANAGER: "npm" }).run("lint")).toBe(
      "npm run lint",
    );
    expect(detectPackageManager(makeTmp("iris-pm-empty-"), {}).name).toBe("pnpm");
  });
});
