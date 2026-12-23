import { describe, expect, it } from "vitest";
import { parseStreamLine, parseStreamOutput } from "./stream-json.js";

describe("parseStreamOutput (claude -p --output-format stream-json)", () => {
  it("turns assistant text and tool_use blocks into ordered messages", () => {
    const stdout = [
      JSON.stringify({
        type: "assistant",
        message: {
          content: [
            { type: "text", text: "Reading the file." },
            { type: "tool_use", id: "t1", name: "Edit", input: { file_path: "a.ts" } },
          ],
        },
      }),
      JSON.stringify({ type: "result", subtype: "success", is_error: false, result: "Done." }),
    ].join("\n");
    expect(parseStreamOutput(stdout)).toEqual([
      { type: "assistant", text: "Reading the file." },
      { type: "tool_use", toolUseID: "t1", name: "Edit", input: { file_path: "a.ts" } },
      { type: "result", stopReason: "submitted", text: "Done." },
    ]);
  });

  it("keeps earlier_results (Claude Code 2.1.353+) ahead of the last answer", () => {
    const line = JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      result: "Background tests passed.",
      earlier_results: ["Started the test run.", { result: "Fixed the import." }],
    });
    expect(parseStreamLine(line)).toEqual([
      {
        type: "result",
        stopReason: "submitted",
        text: "Started the test run.\n\nFixed the import.\n\nBackground tests passed.",
      },
    ]);
  });

  it("drops the other actions planned in the same reply when Claude asks a question", () => {
    const line = JSON.stringify({
      type: "assistant",
      message: {
        content: [
          { type: "text", text: "Which database?" },
          { type: "tool_use", id: "q1", name: "AskUserQuestion", input: { question: "Which?" } },
          { type: "tool_use", id: "t2", name: "Bash", input: { command: "rm -rf build" } },
        ],
      },
    });
    expect(parseStreamLine(line)).toEqual([
      { type: "assistant", text: "Which database?" },
      { type: "tool_use", toolUseID: "q1", name: "AskUserQuestion", input: { question: "Which?" } },
    ]);
  });

  it("keeps the planned actions of a reply that asks no question", () => {
    const line = JSON.stringify({
      type: "assistant",
      message: {
        content: [
          { type: "tool_use", id: "t1", name: "Edit", input: {} },
          { type: "tool_use", id: "t2", name: "Bash", input: {} },
        ],
      },
    });
    expect(parseStreamLine(line).map((m) => m.type)).toEqual(["tool_use", "tool_use"]);
  });

  it("reports an error result instead of a silent success", () => {
    const line = JSON.stringify({
      type: "result",
      subtype: "error_max_turns",
      is_error: true,
      result: "",
    });
    expect(parseStreamLine(line)).toEqual([
      { type: "result", stopReason: "error:error_max_turns", text: "" },
    ]);
  });

  it("reads the token usage a run reports on its closing result", () => {
    const line = JSON.stringify({
      type: "result",
      subtype: "success",
      is_error: false,
      result: "Done.",
      usage: {
        input_tokens: 2,
        cache_creation_input_tokens: 100,
        cache_read_input_tokens: 900,
        output_tokens: 50,
      },
    });
    expect(parseStreamLine(line)).toEqual([
      {
        type: "result",
        stopReason: "submitted",
        text: "Done.",
        usage: { inputTokens: 1002, outputTokens: 50, cacheReadTokens: 900, cacheWriteTokens: 100 },
      },
    ]);
  });

  it("skips banners, blank lines and partial JSON", () => {
    expect(parseStreamOutput("no stdin data received\n\n{not json\n")).toEqual([]);
  });
});
