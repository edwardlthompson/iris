import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { recordCostEntry } from "./cost-ledger.js";
import { closeWarmLspSessions } from "./pool-lsp-client.js";
import { resetNotebookKernel } from "./pool-notebook.js";
import { semanticCodeSearchHybrid } from "./pool-semantic.js";
import { POOL_TOOLS } from "./pool-tools.js";

describe("Code Bot Wave 6 parity", () => {
  it("preserves cache read/write and reasoning tokens in cost ledger (A-055)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-w6-"));
    try {
      const ledger = join(dir, "cost-ledger.jsonl");
      recordCostEntry(
        {
          ts: Date.now(),
          kind: "repo",
          targetId: "iris",
          targetLabel: "Iris",
          model: "claude",
          inputTokens: 580,
          outputTokens: 50,
          cacheReadTokens: 400,
          cacheWriteTokens: 80,
          reasoningTokens: 25,
          costUsd: 0.02,
        },
        ledger,
      );
      const row = JSON.parse(readFileSync(ledger, "utf8").trim()) as Record<string, unknown>;
      expect(row.cacheReadTokens).toBe(400);
      expect(row.cacheWriteTokens).toBe(80);
      expect(row.reasoningTokens).toBe(25);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes document_symbols, workspace_symbols, and Playwright trace actions in POOL_TOOLS (A-013, A-060)", () => {
    const lsp = POOL_TOOLS.find((t) => t.function.name === "lsp_symbol");
    const lspEnum = (lsp?.function.parameters as { properties?: { action?: { enum?: string[] } } })
      ?.properties?.action?.enum;
    expect(lspEnum).toContain("document_symbols");
    expect(lspEnum).toContain("workspace_symbols");

    const browser = POOL_TOOLS.find((t) => t.function.name === "browser_action");
    const browserEnum = (
      browser?.function.parameters as { properties?: { action?: { enum?: string[] } } }
    )?.properties?.action?.enum;
    expect(browserEnum).toContain("trace_start");
    expect(browserEnum).toContain("trace_stop");
  });

  it("falls back cleanly from hybrid embedding search to BM25 when Ollama is unreachable (A-014)", async () => {
    const res = await semanticCodeSearchHybrid("recordCostEntry", process.cwd(), 5, {
      ollamaUrl: "http://127.0.0.1:1",
    });
    expect(res).toContain("cost-ledger");
  });

  it("exposes clean shutdown helpers for warm LSP pool and persistent Jupyter kernels (A-013, A-064)", async () => {
    await expect(closeWarmLspSessions()).resolves.toBeUndefined();
    expect(() => resetNotebookKernel()).not.toThrow();
  });
});
