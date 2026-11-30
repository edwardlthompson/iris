import { describe, expect, it } from "vitest";
import type { ClaudeMessage, ClaudeRuntime } from "./runtime.js";
import { ClaudeSession } from "./session.js";
import { StubClaudeRuntime } from "./stub.js";

const allowEverything = { request: async () => true };

describe("ClaudeSession run result", () => {
  it("counts the tool calls a run made", async () => {
    const runtime = new StubClaudeRuntime({ toolName: "Bash" });
    const run = await new ClaudeSession({ runtime, approvals: allowEverything }).run("do it");
    expect(run.toolUses).toBe(1);
    expect(run.stopReason).toBe("end_turn");
  });

  it("reports no tool calls for a plain reply", async () => {
    const run = await new ClaudeSession({ runtime: new StubClaudeRuntime() }).run("say hi");
    expect(run.toolUses).toBe(0);
  });

  it("keeps the token usage the run reported", async () => {
    const reporting: ClaudeRuntime = {
      async *query(): AsyncIterable<ClaudeMessage> {
        yield {
          type: "result",
          stopReason: "submitted",
          text: "ok",
          usage: { inputTokens: 1002, outputTokens: 50 },
        };
      },
    };
    const run = await new ClaudeSession({ runtime: reporting }).run("hi");
    expect(run.usage).toEqual({ inputTokens: 1002, outputTokens: 50 });
  });

  it("keeps the refusal text and reports no tool calls when the model refuses at once", async () => {
    const refusal: ClaudeRuntime = {
      async *query(): AsyncIterable<ClaudeMessage> {
        yield {
          type: "result",
          stopReason: "error:success",
          text: "Fable 5.2 requires usage credits.",
        };
      },
    };
    const run = await new ClaudeSession({ runtime: refusal }).run("hi");
    expect(run.stopReason).toBe("error:success");
    expect(run.texts).toEqual(["Fable 5.2 requires usage credits."]);
    expect(run.toolUses).toBe(0);
  });
});
