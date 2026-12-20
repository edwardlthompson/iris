import { describe, expect, it } from "vitest";
import {
  hasMalformedTextToolCall,
  parseTextToolCalls,
  repairToolCallArguments,
  stripStrayToolMarkup,
} from "./pool-tool-repair.js";

describe("parseTextToolCalls (DSML / tool_call fallback)", () => {
  it("extracts DSML invoke blocks from DeepSeek plain-text output", () => {
    const raw = `<｜DSML｜ calls>
<｜DSML｜ invoke name="list_files">
<｜DSML｜ parameter name="repo" string="true">Argus-public</｜DSML｜ parameter>
<｜DSML｜ parameter name="path" string="true">.</｜DSML｜ parameter>
</｜DSML｜ invoke>
<｜DSML｜ invoke name="list_files">
<｜DSML｜ parameter name="repo" string="true">argus-runner</｜DSML｜ parameter>
<｜DSML｜ parameter name="path" string="true">argus</｜DSML｜ parameter>
</｜DSML｜ invoke>
</｜DSML｜ calls>`;
    const { calls, stripped } = parseTextToolCalls(raw);
    expect(calls).toHaveLength(2);
    expect(calls[0]!.function.name).toBe("list_files");
    expect(JSON.parse(calls[0]!.function.arguments)).toEqual({ repo: "Argus-public", path: "." });
    expect(JSON.parse(calls[1]!.function.arguments)).toEqual({
      repo: "argus-runner",
      path: "argus",
    });
    expect(stripped).toBe("");
    expect(hasMalformedTextToolCall(stripped)).toBe(false);
  });

  it("parses non-string DSML parameters as JSON and flags unclosed DSML", () => {
    const raw = `Checking...\n<｜DSML｜ invoke name="read_file"><｜DSML｜ parameter name="startLine" string="false">10</｜DSML｜ parameter></｜DSML｜ invoke>`;
    const { calls, stripped } = parseTextToolCalls(raw);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0]!.function.arguments)).toEqual({ startLine: 10 });
    expect(stripped).toBe("Checking...");
    expect(hasMalformedTextToolCall("<｜DSML｜ calls><｜DSML｜ invoke")).toBe(true);
  });

  it("detects and strips stray closing tool_call tags leaked by MiMo", () => {
    expect(hasMalformedTextToolCall("</tool_call>")).toBe(true);
    expect(hasMalformedTextToolCall("</tool_call></tool_call>")).toBe(true);
    expect(stripStrayToolMarkup("</tool_call></tool_call>")).toBe("");
    expect(stripStrayToolMarkup("All checks passed.\n</tool_call>")).toBe("All checks passed.");
  });

  it("repairs stray leading braces/commas in tool arguments and path", () => {
    expect(repairToolCallArguments('},{"path":"BUILD_PLAN.md","mode":"rewrite"}')).toEqual({
      path: "BUILD_PLAN.md",
      mode: "rewrite",
    });
    expect(repairToolCallArguments('{"path":"},HUMAN_BACKLOG.md"}')).toEqual({
      path: "HUMAN_BACKLOG.md",
    });
  });
});
