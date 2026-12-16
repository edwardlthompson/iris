import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleCodeIntelMessage } from "./control-code-intel.js";

// Fixtures sit under the repo's git-ignored out/ folder, so the repo's own TypeScript and tsconfig rules apply.
const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

describe("control: lsp_query diagnostics (A-018, check one file from the phone)", () => {
  let rel = "";
  let abs = "";
  let replies: Record<string, unknown>[] = [];

  beforeEach(() => {
    rel = `out/diag-ctrl-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    abs = join(repoRoot, rel);
    mkdirSync(abs, { recursive: true });
    replies = [];
  });

  afterEach(() => {
    rmSync(abs, { recursive: true, force: true });
  });

  /** Runs one diagnostics query through the control handler and returns the text it sent back. */
  async function check(path: string): Promise<string> {
    await handleCodeIntelMessage(
      { type: "lsp_query", action: "diagnostics", path },
      (p) => replies.push(p),
      repoRoot,
    );
    expect(replies.at(-1)?.type).toBe("lsp_query_result");
    return String(replies.at(-1)?.text ?? "");
  }

  it("sends the TypeScript errors of one file back as an lsp_query_result", async () => {
    writeFileSync(
      join(abs, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { strict: true, noEmit: true, target: "es2022", module: "es2022" },
        include: ["*.ts"],
      }),
    );
    writeFileSync(join(abs, "bad.ts"), 'export const n: number = "x";\n');
    const text = await check(`${rel}/bad.ts`);
    expect(text).toContain("TypeScript diagnostics");
    expect(text).toContain("error TS2322");
  }, 60_000);

  it("says a clean JavaScript file has no diagnostics", async () => {
    writeFileSync(join(abs, "ok.js"), "export const a = 1;\n");
    expect(await check(`${rel}/ok.js`)).toBe(`No diagnostics for ${rel}/ok.js`);
  });

  it("reports a Python syntax error in the file", async () => {
    writeFileSync(join(abs, "bad.py"), "def f(:\n    pass\n");
    expect(await check(`${rel}/bad.py`)).toContain("Python syntax check failed");
  });

  it("says a file type with no check has none", async () => {
    writeFileSync(join(abs, "notes.md"), "# notes\n");
    expect(await check(`${rel}/notes.md`)).toBe(`No diagnostics check for .md: ${rel}/notes.md`);
  });

  it("rejects a path outside the locked repo", async () => {
    expect(await check("../outside.ts")).toBe("Rejected: path must stay inside the locked repo.");
  });

  it("reports a file that does not exist", async () => {
    expect(await check(`${rel}/missing.ts`)).toBe(`File not found: ${rel}/missing.ts`);
  });

  it("asks for a path when none is given", async () => {
    expect(await check("   ")).toBe("A file path is required.");
  });
});
