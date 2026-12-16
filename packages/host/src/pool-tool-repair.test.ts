import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  formatCommandDiagnostic,
  nearestMatchHint,
  repairToolCallArguments,
} from "./pool-tool-repair.js";

describe("pool-tool-repair (#61, #63)", () => {
  it("repairs fenced JSON and trailing commas in tool arguments", () => {
    const out = repairToolCallArguments('```json\n{"path": "a.ts", "line": 3,}\n```');
    expect(out).toEqual({ path: "a.ts", line: 3 });

    const xmlOut = repairToolCallArguments('<arguments>{"query": "hello",}</arguments>');
    expect(xmlOut).toEqual({ query: "hello" });
  });

  it("returns nearest matching lines when edit_file target misses", () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-hint-"));
    try {
      const f = join(dir, "sample.ts");
      writeFileSync(f, "const a = 1;\nfunction greetUser(name: string) {\n  return name;\n}\n", "utf8");
      const hint = nearestMatchHint(f, "function greetUser(userName: string) {");
      expect(hint).toContain("L1-L5");
      expect(hint).toContain("function greetUser(name: string)");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("formats structured command diagnostics with recovery hints", () => {
    const diag = formatCommandDiagnostic({
      cmd: "node server.js",
      cwd: "C:/repo",
      exitCode: 1,
      durationMs: 412,
      stdout: "",
      stderr: "Error: listen EADDRINUSE: address already in use 0.0.0.0:7842",
    });
    expect(diag).toContain("[exit=1 duration=412ms cwd=C:/repo]");
    expect(diag).toContain("HINT: Port in use");
  });
});
