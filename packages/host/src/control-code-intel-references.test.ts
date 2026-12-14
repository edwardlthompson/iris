import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleCodeIntelMessage } from "./control-code-intel.js";

describe("lsp_query: find_references", () => {
  let dir = "";
  const libPath = () => join(dir, "src", "lib.ts");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-ci-refs-"));
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "commonjs", target: "ES2022", strict: true },
        include: ["src"],
      }),
      "utf8",
    );
    writeFileSync(
      libPath(),
      "export function hello(name: string): string { return name; }\n",
      "utf8",
    );
    writeFileSync(
      join(dir, "src", "use.ts"),
      'import { hello } from "./lib";\nexport const a = hello("a");\n',
      "utf8",
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  /** Runs one lsp_query through the control handler and returns the text it sent back. */
  const ask = async (msg: Record<string, unknown>): Promise<string> => {
    const send = vi.fn();
    await handleCodeIntelMessage({ type: "lsp_query", ...msg }, send, dir);
    return String((send.mock.calls[0]?.[0] as { text?: unknown } | undefined)?.text ?? "");
  };

  it("answers with every use of the symbol, and writes nothing", async () => {
    const before = readFileSync(libPath(), "utf8");
    const text = await ask({ action: "find_references", path: "src/lib.ts", line: 1, column: 17 });
    expect(text).toMatch(/^References at src\/lib\.ts:1:17 \(\d+\):/);
    expect(text).toContain("src/use.ts:2:18 ");
    expect(readFileSync(libPath(), "utf8")).toBe(before);
  }, 60_000);

  it("ignores apply, because a list never writes", async () => {
    const before = readFileSync(libPath(), "utf8");
    const text = await ask({
      action: "find_references",
      path: "src/lib.ts",
      line: 1,
      column: 17,
      apply: true,
    });
    expect(text).toMatch(/^References at src\/lib\.ts:1:17 \(\d+\):/);
    expect(readFileSync(libPath(), "utf8")).toBe(before);
  }, 60_000);

  it("refuses a line of 0", async () => {
    expect(await ask({ action: "find_references", path: "src/lib.ts", line: 0, column: 17 })).toBe(
      "Line and column must be whole numbers from 1.",
    );
  });
});
