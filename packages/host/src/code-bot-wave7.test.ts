import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import { recordEvalRegression, summarizeEvalRegressions } from "./eval-regression.js";
import { createGoalRun, recordGoalPass } from "./goal-loop.js";
import {
  formatStatusline,
  parseLoopIntervalMs,
  startLoopJob,
  stopLoopJob,
} from "./loop-scheduler.js";
import { buildPosixSandboxInvocation } from "./os-sandbox.js";
import {
  buildPlanExecutionPrompt,
  savePlanHandoff,
  transitionPlanHandoff,
} from "./plan-handoff.js";
import { listMonorepoPackages, parseCodeWorkspaceFile } from "./workspace-multi.js";

/** The repository root, whatever folder the tests run from (packages/host or the root). */
const REPO_ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..", "..");

describe("Code Bot Wave 7 modules", () => {
  it("runs Plan->Approve->Execute state machine and Goal rubric evaluator (A-006, A-008)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-w7-"));
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const p = savePlanHandoff({
        chatId: "c1",
        title: "Ship feature",
        steps: ["Edit handler", "Run vitest"],
        isolatedWorktree: true,
      });
      expect(p.status).toBe("draft");
      const approved = transitionPlanHandoff("c1", "approved");
      expect(approved?.status).toBe("approved");
      expect(buildPlanExecutionPrompt(approved!)).toContain("isolated git worktree");

      const g = createGoalRun({
        objective: "Zero lint warnings",
        criteria: ["eslint passes", "tests pass"],
        budgetUsd: 1,
        maxPasses: 3,
      });
      const r1 = recordGoalPass(g.id, {
        spentDeltaUsd: 0.2,
        results: { c1: { passed: true }, c2: { passed: false } },
      });
      expect(r1?.status).toBe("active");
      const r2 = recordGoalPass(g.id, {
        spentDeltaUsd: 0.1,
        results: { c2: { passed: true, evidence: "vitest ok" } },
      });
      expect(r2?.status).toBe("achieved");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("builds macOS/Linux sandbox invocations without broken ulimit -v (A-020)", () => {
    const darwin = buildPosixSandboxInvocation("echo hi", "/repo", {
      platform: "darwin",
      hasSandboxExec: true,
    });
    expect(darwin.bin).toBe("sandbox-exec");
    const linux = buildPosixSandboxInvocation("echo hi", "/repo", {
      platform: "linux",
      hasBwrap: true,
    });
    expect(linux.bin).toBe("bwrap");
    const fallback = buildPosixSandboxInvocation("echo hi", "/repo", {
      platform: "linux",
      hasBwrap: false,
    });
    expect(fallback.args.join(" ")).not.toContain("ulimit -v");
  });

  it("parses .code-workspace manifests, lists monorepo packages, and summarizes eval regressions (A-076, A-077, A-080)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-w7ws-"));
    try {
      const wsFile = join(dir, "iris.code-workspace");
      writeFileSync(
        wsFile,
        '{\n // comment\n "folders": [{"path": "./a", "name": "Alpha"}]\n}',
        "utf8",
      );
      const roots = parseCodeWorkspaceFile(wsFile);
      expect(roots).toHaveLength(1);
      expect(roots[0]!.name).toBe("Alpha");

      const pkgs = listMonorepoPackages(REPO_ROOT);
      expect(pkgs.some((p) => p.name === "@iris/host")).toBe(true);

      const hist = join(dir, "eval.jsonl");
      recordEvalRegression(
        {
          ts: 1,
          suite: "s",
          taskId: "t1",
          model: "m-fast",
          passed: true,
          tokens: 100,
          latencyMs: 500,
          costUsd: 0.01,
        },
        hist,
      );
      recordEvalRegression(
        {
          ts: 2,
          suite: "s",
          taskId: "t2",
          model: "m-fast",
          passed: false,
          tokens: 200,
          latencyMs: 700,
          costUsd: 0.03,
        },
        hist,
      );
      const sum = summarizeEvalRegressions(hist);
      expect(sum[0]).toMatchObject({ model: "m-fast", runs: 2, passRate: 50, avgCostUsd: 0.02 });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("supports /loop interval parsing/lifecycle, /statusline, and Wave 7 WS dispatch (A-074)", async () => {
    expect(parseLoopIntervalMs("30s")).toBe(30_000);
    expect(parseLoopIntervalMs("2m")).toBe(120_000);
    const job = startLoopJob(60_000, "echo ok", process.cwd(), "test-loop");
    expect(stopLoopJob(job.id)).toBe(true);
    expect(
      formatStatusline({ branch: "main", estContextTokens: 20_000, daySpendUsd: 1.25 }),
    ).toContain("ctx:10%");

    const sent: Array<Record<string, unknown>> = [];
    const handled = await handleCodeExtraMessage({ type: "statusline_get" }, (p) => sent.push(p), {
      root: process.cwd(),
    });
    expect(handled).toBe(true);
    expect(sent[0]?.type).toBe("statusline_result");
    expect(String(sent[0]?.text || "")).toContain("ctx:");
  });
});
