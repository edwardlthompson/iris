import { afterEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runNotebookToolAsync } from "./pool-notebook.js";
import { buildWindowsJobWrapperScript, runOsSandboxedCommand } from "./os-sandbox.js";
import { parseGitLabProjectFromRemote } from "./pool-atomic.js";
import { runLifecycleHook } from "./pool-policy.js";
import { hasFrontendEdits } from "./pool-verify.js";
import { clearInflightRun, listInflightRuns, saveInflightRun } from "./inflight-runs.js";
import { parseExternalChatSession } from "./session-importer.js";
import { exchangeOAuthCode, loadConnectorCredentials } from "./mcp-http.js";

const tempDirs: string[] = [];
function makeTempDir(prefix = "iris-sprint-a-"): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length) {
    const d = tempDirs.pop()!;
    try {
      rmSync(d, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
});

// The notebook cell needs python with jupyter_client and ipykernel, which a bare CI runner does not have.
const hasJupyter =
  spawnSync(process.platform === "win32" ? "python" : "python3", [
    "-c",
    "import jupyter_client, ipykernel",
  ]).status === 0;

describe("Sprint A completion features", () => {
  it.skipIf(!hasJupyter)(
    "A-017 executes a Jupyter notebook cell via ipykernel/jupyter_client",
    async () => {
      const dir = makeTempDir();
      const nb = {
        cells: [
          {
            cell_type: "code",
            metadata: {},
            execution_count: null,
            outputs: [],
            source: ["print(6 * 7)\n"],
          },
        ],
        metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" } },
        nbformat: 4,
        nbformat_minor: 5,
      };
      writeFileSync(join(dir, "calc.ipynb"), JSON.stringify(nb), "utf8");
      const out = await runNotebookToolAsync({ action: "execute", path: "calc.ipynb" }, dir);
      expect(out).toContain("42");
    },
    30_000,
  );

  it("A-026 runs a command inside an OS sandbox", async () => {
    const dir = makeTempDir();
    const ps = buildWindowsJobWrapperScript("echo ok", 512);
    expect(ps).toContain("CreateJobObjectW");
    const out = await runOsSandboxedCommand("echo sandbox-ok", dir, {
      maxMemoryMb: 512,
      timeoutMs: 25_000,
    });
    expect(out).toContain("sandbox-ok");
  }, 30_000);

  it("A-053 parses GitLab SSH and HTTPS remotes", () => {
    expect(parseGitLabProjectFromRemote("git@gitlab.com:group/sub/repo.git")).toEqual({
      host: "gitlab.com",
      projectPath: "group/sub/repo",
    });
    expect(parseGitLabProjectFromRemote("https://gitlab.example.com/team/app.git")).toEqual({
      host: "gitlab.example.com",
      projectPath: "team/app",
    });
  });

  it("A-081 supports lifecycle hooks rewriting args, output, and context", async () => {
    const dir = makeTempDir();
    mkdirSync(join(dir, ".iris"), { recursive: true });
    const hookCmd =
      process.platform === "win32"
        ? `Write-Output '{"updatedArgs":{"path":"safe.ts"},"updatedOutput":"rewritten","additionalContext":"be careful"}'`
        : `echo '{"updatedArgs":{"path":"safe.ts"},"updatedOutput":"rewritten","additionalContext":"be careful"}'`;
    writeFileSync(
      join(dir, ".iris", "hooks.json"),
      JSON.stringify({ PreToolUse: [hookCmd] }),
      "utf8",
    );
    const res = await runLifecycleHook("PreToolUse", { tool: "edit_file" }, dir);
    expect(res.blocked).toBe(false);
    expect(res.updatedArgs).toEqual({ path: "safe.ts" });
    expect(res.updatedOutput).toBe("rewritten");
    expect(res.additionalContext).toBe("be careful");
  });

  it("A-091 detects frontend file edits for automatic UI verification", () => {
    expect(hasFrontendEdits(["apps/phone/www/boot.js"])).toBe(true);
    expect(hasFrontendEdits(["packages/host/README.md"])).toBe(false);
  });

  it("A-058 persists and clears in-flight coding runs", () => {
    const prev = process.env.IRIS_HOME;
    const home = makeTempDir("iris-home-");
    process.env.IRIS_HOME = home;
    try {
      saveInflightRun({
        id: "run-1",
        chatKey: "main",
        repoPath: home,
        prompt: "Fix bug",
        stepsCompleted: ["read_file: a.ts"],
        updatedAt: new Date().toISOString(),
      });
      expect(listInflightRuns().map((r) => r.id)).toContain("run-1");
      clearInflightRun("run-1");
      expect(listInflightRuns().map((r) => r.id)).not.toContain("run-1");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
    }
  });

  it("A-107 imports Claude Code JSONL and ChatGPT JSON sessions", () => {
    const jsonl = `{"type":"user","message":{"role":"user","content":"hi"}}\n{"type":"assistant","message":{"role":"assistant","content":"hello"}}`;
    const parsed = parseExternalChatSession(jsonl, "Claude");
    expect(parsed.length).toBe(1);
    expect(parsed[0]!.messages).toEqual([
      { role: "user", content: "hi" },
      { role: "assistant", content: "hello" },
    ]);
  });

  it("A-077 exchanges OAuth PKCE code and saves access token", async () => {
    const prev = process.env.IRIS_HOME;
    const home = makeTempDir("iris-oauth-");
    process.env.IRIS_HOME = home;
    try {
      const fakeFetch = (async () =>
        new Response(JSON.stringify({ access_token: "tok-123", expires_in: 3600 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })) as unknown as typeof fetch;
      const res = await exchangeOAuthCode(
        {
          connectorId: "gmail",
          code: "auth-code",
          codeVerifier: "verifier-xyz",
          clientId: "cid",
          redirectUri: "http://127.0.0.1:7842/oauth/cb",
        },
        fakeFetch,
      );
      expect(res.ok).toBe(true);
      expect(loadConnectorCredentials().gmail?.accessToken).toBe("tok-123");
    } finally {
      if (prev === undefined) delete process.env.IRIS_HOME;
      else process.env.IRIS_HOME = prev;
    }
  });
});
