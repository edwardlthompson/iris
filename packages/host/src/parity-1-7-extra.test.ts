import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { editLockedFileEdits } from "./pool-agent-tools.js";
import { outlineLockedFile } from "./pool-outline.js";
import { applySelfBenchToLadders, recordHarnessScore } from "./self-bench.js";

describe("iris agent parity extra 1-7", () => {
  it("extracts function/class/arrow outlines with line numbers", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-out-"));
    fs.writeFileSync(
      path.join(dir, "mod.ts"),
      "export class Widget {\n  render() {}\n}\nexport async function runTask(x: number) {\n  return x;\n}\nconst helper = (a: string) => a;\n",
      "utf8",
    );
    const out = await outlineLockedFile("mod.ts", dir);
    expect(out).toContain("L1: export class Widget");
    expect(out).toContain("L4: export async function runTask");
    expect(out).toContain("L7: const helper =");
  });

  it("applies unique whitespace-trimmed fallback edit cleanly", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "iris-ws-"));
    fs.writeFileSync(
      path.join(dir, "file.js"),
      "function demo() {\n    const a = 1;\n    return a;\n}\n",
      "utf8",
    );
    const res = await editLockedFileEdits(
      "file.js",
      [{ target: "  const a = 1;\n  return a;", replacement: "    const a = 2;\n    return a;" }],
      dir,
    );
    expect(res).toContain("Edited file.js (1 replacement).");
    expect(fs.readFileSync(path.join(dir, "file.js"), "utf8")).toContain("const a = 2;");
  });

  it("adjusts benchmark ladders from empirical self-bench scores", () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "iris-lad-")), "bench.json");
    for (let i = 0; i < 3; i += 1) {
      recordHarnessScore("venice/qwen3-5", true, 3, 0.05, file);
      recordHarnessScore("venice/bad-model", false, 12, 0.5, file);
    }
    const adjusted = applySelfBenchToLadders(
      { aa_coding_agent: { "qwen3-5": 70, "bad-model": 70 } },
      file,
    );
    expect(adjusted?.aa_coding_agent?.["qwen3-5"]).toBe(76);
    expect(adjusted?.aa_coding_agent?.["bad-model"]).toBe(58);
  });
});
