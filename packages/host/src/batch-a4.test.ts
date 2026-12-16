import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { deleteCustomMode, listCustomModes, saveCustomMode } from "./custom-modes.js";
import { listStepCheckpoints, recordStepCheckpoint } from "./checkpoints.js";
import { autoClassifyReadOnlyTool } from "./pool-policy.js";

describe("Sprint A Batch A4 (A-048, A-060, A-083, A-093)", () => {
  it("A-060: saves, lists, and deletes custom modes with per-mode tool subsets", () => {
    const prev = process.env.IRIS_HOME;
    const dir = mkdtempSync(join(tmpdir(), "iris-modes-"));
    process.env.IRIS_HOME = dir;
    try {
      const saved = saveCustomMode({
        name: "Strict Auditor",
        systemPrompt: "Audit only",
        allowedTools: ["read_file", "grep_search"],
      });
      expect(saved).toHaveLength(1);
      expect(listCustomModes()[0]!.allowedTools).toEqual(["read_file", "grep_search"]);
      const after = deleteCustomMode(saved[0]!.id);
      expect(after).toHaveLength(0);
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("A-048: records and lists per-tool-step checkpoints separately from turn checkpoints", () => {
    const prev = process.env.IRIS_HOME;
    const dir = mkdtempSync(join(tmpdir(), "iris-stepcp-"));
    process.env.IRIS_HOME = dir;
    try {
      recordStepCheckpoint(dir, "edit_file", "src/app.ts");
      const list = listStepCheckpoints(dir);
      expect(list).toHaveLength(1);
      expect(list[0]!.tool).toBe("edit_file");
      expect(list[0]!.target).toBe("src/app.ts");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("A-083: autoClassifyReadOnlyTool approves read-only tools and asks for mutating tools", () => {
    expect(autoClassifyReadOnlyTool("read_file").decision).toBe("allow");
    expect(autoClassifyReadOnlyTool("grep_search").decision).toBe("allow");
    expect(autoClassifyReadOnlyTool("write_file").decision).toBe("ask");
    expect(autoClassifyReadOnlyTool("propose_command").decision).toBe("ask");
  });

  it("A-093: injectDesignPicker embeds postMessage element picker script", async () => {
    const { injectDesignPicker } = await import("../../../apps/phone/www/preview-ui.js");
    const out = injectDesignPicker("<html><body><div>Hi</div></body></html>");
    expect(out).toContain("iris_pick_el");
    expect(out).toContain("iris_pick_mode");
  });
});
