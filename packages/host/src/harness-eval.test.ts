import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compactMessages, type CompactableMessage } from "./pool-compact.js";
import { compressToolOutput } from "./pool-output.js";
import { detectFastVerifyCommand } from "./pool-verify.js";

const evalState = vi.hoisted(() => ({
  repoDir: "",
  step: 0,
}));

vi.mock("./workspace-lock.js", () => ({
  lockedRepo: () => ({ path: evalState.repoDir, name: "eval-repo" }),
}));

vi.mock("./pool-stream.js", () => ({
  postPoolStream: vi.fn(async () => {
    evalState.step += 1;
    if (evalState.step === 1) {
      return {
        ok: true,
        content: "Searching with regex...",
        toolCalls: [
          {
            id: "c1",
            type: "function",
            function: { name: "grep_search", arguments: JSON.stringify({ query: "foo|bar" }) },
          },
        ],
        finishReason: "tool_calls",
        inputTokens: 100,
        outputTokens: 30,
        costUsd: 0.002,
      };
    }
    if (evalState.step === 2) {
      return {
        ok: true,
        content: "Applying parallel edits across a.js and b.js...",
        toolCalls: [
          {
            id: "c2",
            type: "function",
            function: {
              name: "edit_file",
              arguments: JSON.stringify({
                path: "a.js",
                edits: [{ target: "const foo = 1;", replacement: "const foo = 2;" }],
              }),
            },
          },
          {
            id: "c3",
            type: "function",
            function: {
              name: "edit_file",
              arguments: JSON.stringify({
                path: "b.js",
                target: "const bar = 1;",
                replacement: "const bar = 3;",
              }),
            },
          },
        ],
        finishReason: "tool_calls",
        inputTokens: 120,
        outputTokens: 40,
        costUsd: 0.003,
      };
    }
    return {
      ok: true,
      content: "Updated a.js and b.js cleanly in 2 tool steps.",
      toolCalls: [],
      finishReason: "stop",
      inputTokens: 80,
      outputTokens: 20,
      costUsd: 0.001,
    };
  }),
}));

import { editLockedFileEdits } from "./pool-agent-tools.js";
import { runPoolTurn } from "./pool-runtime.js";

// The pool config is written here, so the suite never reads the developer's ~/.iris or a Venice key from the shell.
let savedHome: string | undefined;
let savedVenice: string | undefined;
beforeEach(() => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "iris-harness-home-"));
  fs.writeFileSync(
    path.join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: "http://127.0.0.1:9",
      defaultModel: "venice/qwen3-5",
    }),
  );
  fs.writeFileSync(path.join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-harness-test\n");
  savedHome = process.env.IRIS_HOME;
  savedVenice = process.env.VENICE_API_KEY;
  process.env.IRIS_HOME = home;
  delete process.env.VENICE_API_KEY;
});
afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  if (savedVenice === undefined) delete process.env.VENICE_API_KEY;
  else process.env.VENICE_API_KEY = savedVenice;
});

describe("iris agent harness eval suite", () => {
  it("completes regex grep + parallel distinct-file edits in 3 steps", async () => {
    evalState.repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-eval-"));
    evalState.step = 0;
    execFileSync("git", ["init"], { cwd: evalState.repoDir, windowsHide: true });
    fs.writeFileSync(path.join(evalState.repoDir, "a.js"), "const foo = 1;\n", "utf8");
    fs.writeFileSync(path.join(evalState.repoDir, "b.js"), "const bar = 1;\n", "utf8");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ data: [{ id: "venice/qwen3-5" }] }),
      })),
    );
    const out = await runPoolTurn("Update foo and bar", "pool:venice/qwen3-5", {
      turbo: true,
      cwd: evalState.repoDir,
    });
    vi.unstubAllGlobals();

    expect(out.steps).toHaveLength(3);
    expect(out.usage.costUsd).toBeLessThan(0.02);
    expect(fs.readFileSync(path.join(evalState.repoDir, "a.js"), "utf8")).toContain(
      "const foo = 2;",
    );
    expect(fs.readFileSync(path.join(evalState.repoDir, "b.js"), "utf8")).toContain(
      "const bar = 3;",
    );
  });

  it("returns closest snippet on edit_file miss", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-eval-miss-"));
    fs.writeFileSync(
      path.join(dir, "sample.js"),
      "const a = 1;\nconst targetLine = 42;\nconst b = 2;\n",
      "utf8",
    );
    const res = await editLockedFileEdits(
      "sample.js",
      [{ target: "const targetLine = 999;", replacement: "const targetLine = 100;" }],
      dir,
    );
    expect(res).toContain("Closest match in sample.js:");
    expect(res).toContain("const targetLine = 42;");
  });

  it("compresses noisy command logs while preserving error lines", () => {
    const noisy = [
      "\u001b[32mStarting build...\u001b[0m",
      ...Array.from({ length: 120 }, (_, i) => `compiling chunk ${i}`),
      "ERROR: TypeScript failed at line 42",
      ...Array.from({ length: 60 }, (_, i) => `cleanup step ${i}`),
    ].join("\n");
    const out = compressToolOutput("propose_command", noisy, 1200);
    expect(out).not.toContain("\u001b[32m");
    expect(out).toContain("ERROR: TypeScript failed at line 42");
    expect(out).toContain("omitted");
  });

  it("compacts old messages structurally while preserving system, prompt, and tail", () => {
    const msgs: CompactableMessage[] = [
      { role: "system", content: "sys" },
      { role: "user", content: "prompt" },
      { role: "tool", content: "Edited app.js (1 replacement)." },
      { role: "tool", content: "x".repeat(2000) },
      { role: "assistant", content: "tail1" },
      { role: "user", content: "tail2" },
    ];
    const changed = compactMessages(msgs, 500, 2);
    expect(changed).toBe(true);
    expect(msgs[0]?.content).toBe("sys");
    expect(msgs[1]?.content).toBe("prompt");
    expect(String(msgs[2]?.content)).toContain("Files modified: app.js");
    expect(msgs.at(-1)?.content).toBe("tail2");
  });

  it("selects scoped eslint verify command for changed JS files", () => {
    const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
    const cmd = detectFastVerifyCommand(["apps/phone/www/boot.js"], repoRoot);
    expect(cmd).toContain("eslint");
    expect(cmd).toContain("apps/phone/www/boot.js");
  });
});
