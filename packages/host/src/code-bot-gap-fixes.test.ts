import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { executeWorkflowGraph, saveWorkflow, listWorkflows } from "./arena-workflow.js";
import { exportReplyArtifact } from "./artifact-export.js";
import { handleCodeExtraMessage } from "./control-code-extras.js";
import { fetchDevPreview } from "./dev-preview.js";
import { exportAuditLog } from "./p2-platform.js";
import { deleteCustomMode, listCustomModes, saveCustomMode } from "./p2-session-modes.js";
import { compactMessages } from "./pool-compact.js";
import { loadMcpServerConfigs } from "./pool-mcp.js";
import { evaluateCommandPolicy, evaluateToolPolicy, RULED_TOOLS } from "./pool-policy.js";
import { loadScopedRules } from "./pool-rules.js";
import { POOL_TOOLS, selectScopedTools } from "./pool-tools.js";
import { buildClaudeArgs } from "@iris/adapter-claude";

const tempDirs: string[] = [];
const origHome = process.env.IRIS_HOME;

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  if (origHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = origHome;
  while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe("Code Bot gap fixes (Batches 1-3)", () => {
  it("keeps all 9 previously stripped coding tools reachable in selectScopedTools (X-002)", () => {
    const got = new Set(
      selectScopedTools(POOL_TOOLS, { prompt: "Inspect a helper in src/app.ts" }).map(
        (t) => t.function.name,
      ),
    );
    for (const name of [
      "mcp_list",
      "mcp_call",
      "atomic_edit",
      "semantic_search",
      "get_outline",
      "find_symbol",
      "delete_file",
      "propose_patch",
      "ask_owner",
    ]) {
      expect(got.has(name), `missing ${name}`).toBe(true);
    }
  });

  it("expands RULED_TOOLS and supports glob rules in pool-policy (X-018, A-049)", () => {
    for (const t of [
      "propose_patch",
      "atomic_edit",
      "ast_rewrite",
      "shell_session",
      "browser_action",
      "device_action",
      "git_helper",
      "notebook_edit",
      "lsp_symbol",
    ]) {
      expect(RULED_TOOLS).toContain(t);
    }
    const repo = makeTempDir("iris-pol-");
    mkdirSync(join(repo, ".iris"), { recursive: true });
    writeFileSync(
      join(repo, ".iris", "permissions.json"),
      JSON.stringify({
        allow: ["pnpm test *"],
        deny: ["curl *evil.example*"],
        tools: { allow: ["edit_file:src/**/*.ts"], deny: ["write_file:**/*.env"] },
      }),
    );
    expect(evaluateCommandPolicy("pnpm test packages/host", repo).decision).toBe("allow");
    expect(evaluateCommandPolicy("curl https://evil.example/x", repo).decision).toBe("deny");
    expect(evaluateToolPolicy("edit_file", "src/a/b.ts", repo).decision).toBe("allow");
    expect(evaluateToolPolicy("write_file", "apps/web/prod.env", repo).decision).toBe("deny");
  });

  it("exports audit logs from cost-ledger.jsonl (X-015)", () => {
    const home = makeTempDir("iris-home-");
    process.env.IRIS_HOME = home;
    writeFileSync(
      join(home, "cost-ledger.jsonl"),
      [
        JSON.stringify({ ts: 1, model: "m1", costUsd: 0.25, totalTokens: 120, chatId: "c1" }),
        JSON.stringify({ ts: 2, model: "m2", costUsd: 0.5, totalTokens: 200, source: "bot" }),
      ].join("\n") + "\n",
    );
    const json = JSON.parse(exportAuditLog("json")) as Array<{ model: string }>;
    expect(json).toHaveLength(2);
    expect(json[0]?.model).toBe("m1");
    const csv = exportAuditLog("csv");
    expect(csv).toContain("m1");
    expect(csv).toContain("m2");
  });

  it("exports PDF and DOCX via pure-Node document renderers without Python (X-014)", async () => {
    const home = makeTempDir("iris-exp-");
    process.env.IRIS_HOME = home;
    const pdf = await exportReplyArtifact({
      format: "pdf",
      title: "Report",
      content: "# Heading\n\n- Point one\n- Point two",
    });
    expect(pdf.ok).toBe(true);
    expect(Buffer.from(pdf.dataBase64, "base64").subarray(0, 4).toString("ascii")).toBe("%PDF");
    const docx = await exportReplyArtifact({
      format: "docx",
      title: "Notes",
      content: "Summary line",
    });
    expect(docx.ok).toBe(true);
    expect(docx.dataBase64.length).toBeGreaterThan(50);
  });

  it("executes workflow graphs following DAG edges and skipping false branches (A-036)", async () => {
    const home = makeTempDir("iris-wf-");
    process.env.IRIS_HOME = home;
    const graph = {
      id: "wf-1",
      name: "Branch",
      nodes: [
        { id: "n3", kind: "notify" as const, label: "Alert", config: {} },
        { id: "n2", kind: "condition" as const, label: "Check", config: { contains: "YES" } },
        { id: "n1", kind: "prompt" as const, label: "Start", config: { prompt: "Go" } },
      ],
      edges: [
        { from: "n1", to: "n2" },
        { from: "n2", to: "n3" },
      ],
    };
    saveWorkflow(graph);
    expect(listWorkflows()).toHaveLength(1);
    const notified: string[] = [];
    const skip = await executeWorkflowGraph(
      graph,
      async () => "NO",
      (label) => {
        notified.push(label);
      },
    );
    expect(skip.steps.map((s) => s.id)).toEqual(["n1", "n2"]);
    expect(notified).toEqual([]);
    const run = await executeWorkflowGraph(
      graph,
      async () => "YES",
      (label) => {
        notified.push(label);
      },
    );
    expect(run.steps.map((s) => s.id)).toEqual(["n1", "n2", "n3"]);
    expect(notified).toEqual(["Alert"]);
  });

  it("wires previously dead Code Bot WS messages in control-code-extras (X-008)", async () => {
    const home = makeTempDir("iris-ext-home-");
    const repo = makeTempDir("iris-ext-repo-");
    process.env.IRIS_HOME = home;
    const sent: Array<Record<string, unknown>> = [];
    const send = (p: Record<string, unknown>) => sent.push(p);

    expect(
      await handleCodeExtraMessage({ type: "team_board_add", title: "Ship fix" }, send, {
        root: repo,
      }),
    ).toBe(true);
    const tb = sent.at(-1) as { type: string; tasks: Array<{ id: string; status: string }> };
    expect(tb.type).toBe("team_board_result");
    expect(tb.tasks).toHaveLength(1);
    await handleCodeExtraMessage(
      { type: "team_board_claim", id: tb.tasks[0]!.id, owner: "iris" },
      send,
      { root: repo },
    );
    await handleCodeExtraMessage({ type: "team_board_done", id: tb.tasks[0]!.id }, send, {
      root: repo,
    });
    expect((sent.at(-1) as { tasks: Array<{ status: string }> }).tasks[0]?.status).toBe("done");

    await handleCodeExtraMessage(
      {
        type: "custom_modes_save",
        name: "Audit",
        systemPrompt: "Read only",
        allowedTools: ["read_file"],
      },
      send,
      { root: repo },
    );
    const modes = (sent.at(-1) as { modes: Array<{ id: string }> }).modes;
    expect(modes).toHaveLength(1);
    await handleCodeExtraMessage({ type: "custom_modes_delete", id: modes[0]!.id }, send, {
      root: repo,
    });
    expect(listCustomModes()).toHaveLength(0);
    saveCustomMode({ id: "m-del", name: "Tmp", systemPrompt: "", allowedTools: [] });
    expect(deleteCustomMode("m-del")).toHaveLength(0);

    await handleCodeExtraMessage({ type: "step_checkpoints_list" }, send, {
      root: repo,
      listCheckpoints: async () => [{ id: "cp1", message: "turn 1" }],
    });
    expect(sent.at(-1)).toMatchObject({
      type: "step_checkpoints_result",
      turnCheckpoints: [{ id: "cp1", message: "turn 1" }],
    });
    await handleCodeExtraMessage({ type: "plugin_list" }, send, { root: repo });
    expect(sent.at(-1)).toMatchObject({ type: "plugin_list_result" });
    await handleCodeExtraMessage({ type: "inflight_runs_list" }, send, { root: repo });
    expect(sent.at(-1)).toMatchObject({ type: "inflight_runs_result" });
  });

  it("honors explicit alwaysApply: false, loads .mcp.json, counts tool_calls in compaction, and passes --effort", () => {
    const repo = makeTempDir("iris-rules-");
    mkdirSync(join(repo, ".iris", "rules"), { recursive: true });
    writeFileSync(
      join(repo, ".iris", "rules", "off.mdc"),
      "---\nalwaysApply: false\ndescription: Manual only\n---\nDO NOT INJECT\n",
    );
    expect(loadScopedRules(repo, ["src/a.ts"])).toBe("");

    writeFileSync(
      join(repo, ".mcp.json"),
      JSON.stringify({ mcpServers: { demo: { command: "node", args: ["-v"] } } }),
    );
    expect(loadMcpServerConfigs(repo).some((s) => s.name === "demo")).toBe(true);

    const msgs = [
      { role: "system" as const, content: "s" },
      { role: "user" as const, content: "u" },
      { role: "assistant" as const, content: "", tool_calls: [{ fn: "x".repeat(500) }] },
      { role: "user" as const, content: "m1" },
      { role: "assistant" as const, content: "m2" },
    ];
    expect(compactMessages(msgs, 200, 1)).toBe(true);
    expect(buildClaudeArgs("hi", "sonnet", undefined, { effort: "high" })).toContain("--effort");
  });

  it("rejects non-allowlisted dev preview ports safely (A-081)", async () => {
    const res = await fetchDevPreview(22, "/", "10.0.0.7");
    expect(res.ok).toBe(false);
    expect(res.status).toBe(403);
  });
});
