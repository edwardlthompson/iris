import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import { listMcpPrompts, listMcpResources } from "./pool-mcp.js";
import {
  buildSubagentResumePrompt,
  listSubagentThreads,
  startBackgroundSubagent,
} from "./pool-subagent-background.js";

describe("Code Bot Wave 8 parity", () => {
  it("persists background subagent threads and builds resume prompts (A-035)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-w8-"));
    const prevHome = process.env.IRIS_HOME;
    process.env.IRIS_HOME = dir;
    try {
      const id = startBackgroundSubagent("tester", async () => "All 3 unit tests green.");
      await new Promise((r) => setTimeout(r, 40));
      const threads = listSubagentThreads();
      expect(threads.some((t) => t.id === id && t.status === "done")).toBe(true);
      const resumed = buildSubagentResumePrompt(id, "Now add edge-case coverage.");
      expect(resumed).toContain("All 3 unit tests green.");
      expect(resumed).toContain("Now add edge-case coverage.");
    } finally {
      if (prevHome === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prevHome;
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes MCP resources/prompts helpers and Wave 8 WS handlers cleanly (A-039)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-w8mcp-"));
    try {
      expect(await listMcpResources(dir)).toEqual([]);
      expect(await listMcpPrompts(dir)).toEqual([]);
      const sent: Array<Record<string, unknown>> = [];
      expect(
        await handleCodeExtraMessage({ type: "subagents_list" }, (p) => sent.push(p), {
          root: dir,
        }),
      ).toBe(true);
      expect(sent[0]?.type).toBe("subagents_result");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
