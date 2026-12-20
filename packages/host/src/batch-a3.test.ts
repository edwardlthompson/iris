import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { addTeamTask, claimTeamTask, completeTeamTask, listTeamTasks } from "./team-board.js";
import { listPluginStates, packageIrisPlugin, toggleIrisPlugin } from "./p2-platform.js";
import { queryCostLeaderboard, recordCostEntry } from "./cost-ledger.js";

describe("Sprint A Batch A3 (A-041, A-074, A-103)", () => {
  it("A-041: manages shared team task board with first-claim-wins", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-board-"));
    try {
      const added = addTeamTask(dir, "Fix race condition");
      expect(added).toHaveLength(1);
      const id = added[0]!.id;
      const first = claimTeamTask(dir, id, "worker-1");
      expect(first.ok).toBe(true);
      const second = claimTeamTask(dir, id, "worker-2");
      expect(second.ok).toBe(false);
      const done = completeTeamTask(dir, id);
      expect(done[0]!.status).toBe("done");
      expect(listTeamTasks(dir)[0]!.owner).toBe("worker-1");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("A-074: packages, lists, enables and disables Iris plugins", () => {
    const prev = process.env.IRIS_HOME;
    const dir = mkdtempSync(join(tmpdir(), "iris-plug-"));
    process.env.IRIS_HOME = dir;
    try {
      packageIrisPlugin("demo-plug", { "index.js": "export default 1;" });
      let list = listPluginStates();
      expect(list.some((p) => p.name === "demo-plug" && p.enabled)).toBe(true);
      list = toggleIrisPlugin("demo-plug", false);
      expect(list.find((p) => p.name === "demo-plug")?.enabled).toBe(false);
      list = toggleIrisPlugin("demo-plug", true);
      expect(list.find((p) => p.name === "demo-plug")?.enabled).toBe(true);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("A-103: queryCostLeaderboard includes byTool breakdown", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-cost-"));
    const ledger = join(dir, "ledger.jsonl");
    const now = Date.now();
    try {
      recordCostEntry(
        {
          ts: now,
          kind: "repo",
          targetId: "r1",
          targetLabel: "Iris",
          tool: "ast_rewrite",
          costUsd: 0.02,
          turns: 1,
        },
        ledger,
      );
      recordCostEntry(
        {
          ts: now,
          kind: "repo",
          targetId: "r1",
          targetLabel: "Iris",
          tool: "semantic_search",
          costUsd: 0.01,
          turns: 1,
        },
        ledger,
      );
      const res = queryCostLeaderboard(now, ledger);
      expect(res.windows.daily.byTool?.some((r) => r.label === "ast_rewrite")).toBe(true);
      expect(res.windows.daily.byTool?.some((r) => r.label === "semantic_search")).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
