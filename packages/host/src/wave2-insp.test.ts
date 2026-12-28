import { describe, expect, it } from "vitest";
import { opencodeSpec, geminiCliSpec, gooseSpec, qwenCodeSpec } from "./cli-leg-specs.js";
import { CLI_LEG_LABELS } from "./cli-leg-registry.js";
import { formatGoalResumeAnchor } from "./goal-loop.js";
import { listAllModes } from "./p2-session-modes.js";
import { parseContinueRemoteCommand } from "./remote-handoff.js";
import { formatRankedRepoMap, rankRepoFilesFromMap } from "./repo-map.js";
import { getWorkflowPreset } from "./workflow-presets.js";

describe("Wave 2 INSP parity (INSP-01..06)", () => {
  it("INSP-01: registers opencode, gemini, goose, and qwen-code ACP specs", () => {
    expect(opencodeSpec("opencode").args).toEqual(["acp"]);
    expect(geminiCliSpec("gemini").modeFor("turbo")).toBe("yolo");
    expect(gooseSpec("goose").modeFor("auto")).toBe("smart_approve");
    expect(qwenCodeSpec("qwen").id).toBe("qwen-code");
    expect(CLI_LEG_LABELS["qwen-code"]).toBe("Qwen Code");
  });

  it("INSP-02: ranks repo files by inbound imports and packs within budget", () => {
    const map = new Map([
      ["src/core.ts", "export function runCore() {}\nexport class Engine {}"],
      ["src/a.ts", "import { runCore } from './core.js';\nexport function a() {}"],
      ["src/b.ts", "import { Engine } from './core.js';\nexport function b() {}"],
    ]);
    const ranked = rankRepoFilesFromMap(map);
    expect(ranked[0]?.file).toBe("src/core.ts");
    const out = formatRankedRepoMap(ranked, 60);
    expect(out).toContain("src/core.ts");
  });

  it("INSP-03 & INSP-04: exposes built-in context modes, workflow presets, and resume anchor", () => {
    expect(listAllModes().map((m) => m.id)).toEqual(
      expect.arrayContaining(["dev", "research", "review"]),
    );
    expect(getWorkflowPreset("spec-tdd-review")?.steps).toContain("failing-test");
    const anchor = formatGoalResumeAnchor({
      id: "g1",
      objective: "Ship auth",
      budgetUsd: 5,
      spentUsd: 1.25,
      maxPasses: 4,
      passCount: 1,
      criteria: [{ id: "c1", label: "tests green", passed: true }],
      status: "active",
      updatedAt: 0,
    });
    expect(anchor).toContain("- [x] c1: tests green");
  });

  it("INSP-06: parses /continue-remote command", () => {
    expect(parseContinueRemoteCommand("/continue-remote abc123")).toEqual({
      matched: true,
      sessionHint: "abc123",
    });
    expect(parseContinueRemoteCommand("hello")).toEqual({ matched: false });
  });
});
