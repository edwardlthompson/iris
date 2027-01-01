import { describe, expect, it } from "vitest";
import { narratedRuntime, tapAssistantTexts, turnRecord } from "./claude-record.js";

/** A run the way Claude Code streams it: a list, a tool call, then a short closing message. */
async function* claudeRun() {
  yield { type: "session" };
  yield { type: "assistant", text: "Here is the top 10:\n1. Focus peaking" };
  yield { type: "tool_use" };
  yield { type: "assistant", text: "Checks are done." };
  yield { type: "result", text: "Checks are done." };
}

describe("tapAssistantTexts", () => {
  it("keeps every assistant message in order and passes every event through", async () => {
    const kept: string[] = [];
    const types: string[] = [];
    for await (const event of tapAssistantTexts(claudeRun(), kept)) types.push(event.type);
    expect(types).toEqual(["session", "assistant", "tool_use", "assistant", "result"]);
    expect(kept).toEqual(["Here is the top 10:\n1. Focus peaking", "Checks are done."]);
  });

  it("ignores empty assistant messages", async () => {
    async function* blank() {
      yield { type: "assistant", text: "   " };
      yield { type: "result", text: "" };
    }
    const kept: string[] = [];
    for await (const _ of tapAssistantTexts(blank(), kept)) void _;
    expect(kept).toEqual([]);
  });
});

describe("narratedRuntime", () => {
  it("wraps a runtime so its query keeps the assistant messages it streams", async () => {
    const kept: string[] = [];
    const base = { query: () => claudeRun() } as never;
    const runtime = narratedRuntime(base, kept);
    const types: string[] = [];
    for await (const event of runtime.query("prompt")) types.push(event.type);
    expect(types).toHaveLength(5);
    expect(kept).toEqual(["Here is the top 10:\n1. Focus peaking", "Checks are done."]);
  });
});

describe("turnRecord", () => {
  it("keeps the streamed messages and does not repeat the closing text", () => {
    expect(turnRecord(["list", "Checks are done."], ["Checks are done."])).toEqual([
      "list",
      "Checks are done.",
    ]);
  });

  it("adds a closing text that was not streamed, and skips a blank one", () => {
    expect(turnRecord(["list"], ["Final answer.", "  "])).toEqual(["list", "Final answer."]);
    expect(turnRecord([], [])).toEqual([]);
  });
});
