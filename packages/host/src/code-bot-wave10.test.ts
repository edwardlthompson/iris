import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runComputerAction } from "./computer-use.js";
import { buildDockerSandboxInvocation, validateSandboxPathAcls } from "./os-sandbox.js";
import { discoverMcpToolDefinitions } from "./pool-mcp.js";
import { semanticCodeSearchHybrid } from "./pool-semantic.js";
import { structuralSearchTsAst } from "./pool-structural-search.js";
import { POOL_TOOLS } from "./pool-tools.js";

describe("Code Bot Waves 10-11 parity", () => {
  it("runs TS Compiler AST structural search ignoring comments (A-012)", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-w10-"));
    try {
      writeFileSync(join(dir, "sample.ts"), "// foo(1)\nfoo(2, 3);\nobj.foo(4);\n", "utf8");
      const hits = structuralSearchTsAst(dir, "foo");
      expect(hits).toHaveLength(2);
      expect(hits[0]?.line).toBe(2);
      expect(hits[1]?.captures.CALLEE).toBe("obj.foo");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exposes call_hierarchy, type_hierarchy, folding_ranges, and inlay_hints in lsp_symbol (A-013)", () => {
    const lsp = POOL_TOOLS.find((t) => t.function.name === "lsp_symbol");
    const lspEnum = (lsp?.function.parameters as { properties?: { action?: { enum?: string[] } } })
      ?.properties?.action?.enum;
    expect(lspEnum).toContain("call_hierarchy");
    expect(lspEnum).toContain("type_hierarchy");
    expect(lspEnum).toContain("folding_ranges");
    expect(lspEnum).toContain("inlay_hints");
  });

  it("applies built-in trigram vector cosine rerank when Ollama embed is offline (A-014)", async () => {
    const res = await semanticCodeSearchHybrid("recordCostEntry", process.cwd(), 5, {
      ollamaUrl: "http://127.0.0.1:1",
    });
    expect(res).toContain("[tvec ");
    expect(res).toContain("cost-ledger");
  });

  it("enforces sandbox path ACLs and builds Docker sandbox args (A-020)", () => {
    expect(validateSandboxPathAcls("cat /etc/passwd", "/repo")).toContain("Blocked");
    expect(validateSandboxPathAcls("echo ok", "/repo")).toBeNull();
    const docker = buildDockerSandboxInvocation("ls", "/repo", "node:22-slim", "docker");
    expect(docker.bin).toBe("docker");
    expect(docker.args).toContain("--network");
    expect(docker.args).toContain("none");
  });

  it("requires explicit approval for desktop computer-use mutations and returns empty MCP defs when unconfigured (A-039, A-061)", async () => {
    // computer-use answers "Windows only" before it checks approval, so pin the platform this rule is
    // written for. The approval rule does not depend on the OS; this keeps it tested on Linux too.
    const real = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32" });
    let denied: Awaited<ReturnType<typeof runComputerAction>>;
    try {
      denied = await runComputerAction({ action: "click", x: 10, y: 10, approved: false });
    } finally {
      if (real) Object.defineProperty(process, "platform", real);
    }
    expect(denied.ok).toBe(false);
    expect(denied.message).toContain("approval");
    const dir = mkdtempSync(join(tmpdir(), "iris-w10mcp-"));
    try {
      expect(await discoverMcpToolDefinitions(dir)).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
