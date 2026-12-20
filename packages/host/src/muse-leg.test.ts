import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  MUSE_BUNDLED_CATALOG,
  buildMuseExecArgs,
  hasMuseCredentials,
  museSpec,
  parseMuseJsonLine,
} from "./muse-leg.js";
import { cliConfigFor } from "./cli-leg-specs.js";
import { ladderInventory } from "./model-ladder.js";
import { CLI_LEG_LABELS } from "./cli-leg-registry.js";

describe("Muse Code headless CLI leg (#116)", () => {
  it("registers Muse Code spec, label, and approval-level mode mapping", () => {
    expect(CLI_LEG_LABELS.muse).toBe("Muse Code");
    const spec = museSpec("muse");
    expect(spec.id).toBe("muse");
    expect(spec.args).toEqual(["exec", "--json"]);
    expect(spec.modeFor("ask")).toBe("plan");
    expect(spec.modeFor("ultra")).toBe("plan");
    expect(spec.modeFor("auto")).toBe("accept-edits");
    expect(spec.modeFor("turbo")).toBe("auto");
  });

  it("builds safe argv without shell expansion", () => {
    expect(
      buildMuseExecArgs({
        prompt: "Fix bug $(echo nope)",
        model: "muse-spark-1.3",
        workspace: "/repo",
        level: "ask",
      }),
    ).toEqual([
      "exec",
      "--json",
      "--model",
      "muse-spark-1.3",
      "--workspace",
      "/repo",
      "--max-model-steps",
      "4",
      "Fix bug $(echo nope)",
    ]);
  });

  it("parses JSONL output lines emitted by muse exec --json", () => {
    expect(parseMuseJsonLine('{"session_id":"s1"}')).toEqual({ kind: "session", sessionId: "s1" });
    expect(parseMuseJsonLine('{"type":"delta","delta":"hello"}')).toEqual({
      kind: "text",
      text: "hello",
    });
    expect(parseMuseJsonLine('{"type":"tool_call","title":"read_file"}')).toEqual({
      kind: "tool",
      title: "read_file",
    });
    expect(parseMuseJsonLine('{"type":"done","stop_reason":"end_turn"}')).toEqual({
      kind: "done",
      stopReason: "end_turn",
    });
    expect(parseMuseJsonLine('{"type":"error","error":"rate limit"}')).toEqual({
      kind: "error",
      message: "rate limit",
    });
    expect(parseMuseJsonLine("not json")).toEqual({ kind: "ignored" });
  });

  it("detects credentials from env, ~/.iris/litellm.env, or ~/.muse without logging values", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-muse-"));
    try {
      expect(hasMuseCredentials({}, dir, dir)).toBe(false);
      expect(hasMuseCredentials({ META_API_KEY: "test" }, dir, dir)).toBe(true);
      writeFileSync(join(dir, "litellm.env"), "# META_API_KEY=\n", "utf8");
      expect(hasMuseCredentials({}, dir, dir)).toBe(false);
      writeFileSync(join(dir, "litellm.env"), "META_API_KEY=present\n", "utf8");
      expect(hasMuseCredentials({}, dir, dir)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("maps picker labels to Muse slugs and adds funded Muse ladder rows when museOn is true", () => {
    const pick = cliConfigFor("muse", { pickerLabel: "Muse Spark 1.3" })({});
    expect(pick).toEqual([{ configId: "model", value: "muse-spark-1.3" }]);
    expect(MUSE_BUNDLED_CATALOG.length).toBeGreaterThanOrEqual(6);

    const off = ladderInventory({
      cursorLeft: null,
      groups: {},
      claudeOn: false,
      antiOn: false,
      museOn: false,
    }).filter((m) => m.leg === "muse");
    const on = ladderInventory({
      cursorLeft: null,
      groups: {},
      claudeOn: false,
      antiOn: false,
      museOn: true,
    }).filter((m) => m.leg === "muse");
    expect(off.length).toBe(6);
    expect(off.every((m) => m.remainingPct === 0)).toBe(true);
    expect(on.every((m) => m.remainingPct === 100)).toBe(true);
  });
});
