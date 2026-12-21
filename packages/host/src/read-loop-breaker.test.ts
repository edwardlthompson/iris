import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  calls: 0,
  repoDir: "",
}));

vi.mock("./workspace-lock.js", () => ({
  lockedRepo: () => ({ path: hoisted.repoDir, name: "test-repo" }),
}));

vi.mock("./pool-stream.js", () => ({
  postPoolStream: vi.fn(async (args: { tools?: boolean }) => {
    hoisted.calls += 1;
    if (!args.tools) {
      return {
        ok: true,
        content: "Stopped after read-only loop.",
        toolCalls: [],
        finishReason: "stop",
        inputTokens: 10,
        outputTokens: 5,
        costUsd: 0.001,
      };
    }
    return {
      ok: true,
      content: "Reading one more file...",
      toolCalls: [
        {
          id: `call-${hoisted.calls}`,
          type: "function",
          function: { name: "read_file", arguments: JSON.stringify({ path: "README.md" }) },
        },
      ],
      finishReason: "tool_calls",
      inputTokens: 10,
      outputTokens: 5,
      costUsd: 0.001,
    };
  }),
}));

import { runPoolTurn } from "./pool-runtime.js";

// The pool config is written under a temp IRIS_HOME, so the suite never depends on ~/.iris or a Venice key.
let savedHome: string | undefined;
let savedVenice: string | undefined;
beforeEach(() => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "iris-read-loop-home-"));
  fs.writeFileSync(
    path.join(home, "pool.json"),
    JSON.stringify({
      enabled: true,
      proxyUrl: "http://127.0.0.1:9",
      defaultModel: "venice/qwen3-5",
    }),
  );
  fs.writeFileSync(path.join(home, "litellm.env"), "LITELLM_MASTER_KEY=sk-iris-read-loop-test\n");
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

describe("pool-runtime read-loop breaker", () => {
  // Turbo warns at 12 read steps and stops at 24 (raised from 12 in e8613c7).
  it("breaks out of a 24-step consecutive read-only loop in Turbo mode", async () => {
    hoisted.repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-read-loop-"));
    fs.writeFileSync(path.join(hoisted.repoDir, "README.md"), "# Test\n", "utf8");
    hoisted.calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        json: async () => ({ data: [{ id: "venice/qwen3-5" }] }),
      })),
    );

    const notes: string[] = [];
    const out = await runPoolTurn("Refactor the UI", "pool:venice/qwen3-5", {
      turbo: true,
      cwd: hoisted.repoDir,
      onEvent: (ev) => {
        if (ev.kind === "note" && typeof ev.text === "string") notes.push(ev.text);
      },
    });

    vi.unstubAllGlobals();
    // StuckDetector (5-class loop guard, #165) stops identical read_file loops at 3–4 steps
    // instead of burning 24 redundant read calls.
    expect(out.steps.length).toBeLessThanOrEqual(5);
    expect(out.stopReason).toBe("guardian_stop");
    expect(out.text).toMatch(/loop guard|repeat_action_obs/i);
  });
});
