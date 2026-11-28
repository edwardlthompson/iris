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

  it("skips banners, blank lines and partial JSON", () => {
    expect(parseStreamOutput("no stdin data received\n\n{not json\n")).toEqual([]);
  });
});
