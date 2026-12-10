import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkFileTriggerChanged,
  computeRunDiff,
  listRunHistory,
  parseNaturalSchedule,
  recordRunHistory,
} from "./schedule-nl.js";
import {
  executeWorkflowGraph,
  listWorkflows,
  recordArenaVote,
  saveWorkflow,
} from "./arena-workflow.js";
import {
  BOT_TEMPLATES,
  buildDeepResearchPlan,
  exportAuditLog,
  listIrisPlugins,
  packageIrisPlugin,
} from "./p2-platform.js";

describe("P2-1 to P2-6 schedule, arena, workflows, templates, and plugins", () => {
  it("parses natural schedules, records run history + diffs, workflows, arena votes, and plugins", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-p2-"));
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const p = parseNaturalSchedule("every weekday at 8:30am", "UTC");
      expect(p.cron).toBe("30 8 * * 1-5");
      expect(p.nextRuns.length).toBe(3);

      expect(computeRunDiff("A\nB", "A\nC")).toContain("+ C");
      recordRunHistory("bot1", "line 1");
      const second = recordRunHistory("bot1", "line 1\nline 2");
      expect(second.diff).toContain("+ line 2");
      expect(listRunHistory("bot1").length).toBe(2);

      const trig = checkFileTriggerChanged(join(dir, "missing.txt"), 0);
      expect(trig.changed).toBe(false);

      const vote = recordArenaVote({
        winnerModel: "venice/claude-opus-5-5",
        loserModel: "venice/deepseek-v4-pro",
      });
      expect(vote.ok).toBe(true);

      const wf = {
        id: "wf1",
        name: "Test Flow",
        nodes: [
          { id: "n1", kind: "prompt" as const, label: "Step 1", config: { prompt: "hello" } },
          { id: "n2", kind: "condition" as const, label: "Check", config: { contains: "ok" } },
        ],
        edges: [{ from: "n1", to: "n2" }],
      };
      saveWorkflow(wf);
      expect(listWorkflows().length).toBe(1);
      const execRes = await executeWorkflowGraph(wf, async () => "all ok");
      expect(execRes.steps[1]?.output).toBe("condition:true");

      expect(BOT_TEMPLATES.length).toBeGreaterThanOrEqual(4);
      expect(buildDeepResearchPlan("Iris RAG").length).toBe(3);
      expect(exportAuditLog("csv")).toContain("ts,model,costUsd");
      packageIrisPlugin("my-plugin", { "README.md": "hello" });
      expect(listIrisPlugins()).toContain("my-plugin.iris-plugin.json");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
