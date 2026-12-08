import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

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

describe("pool-runtime read-loop breaker", () => {
  it("breaks out of a 12-step consecutive read-only loop in Turbo mode", async () => {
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
    expect(out.steps).toHaveLength(12);
    expect(out.text).toContain("Stopped after read-only loop");
    expect(
      notes.some((n) => n.includes("Stopped read-only loop after 12 consecutive read steps")),
    ).toBe(true);
  });
});
