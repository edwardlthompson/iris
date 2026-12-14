import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POOL_TOOLS } from "./pool-tools.js";
import { handleCodeIntelMessage } from "./control-code-intel.js";

describe("lsp_query code actions from the phone and desktop", () => {
  let dir = "";
  const mainPath = () => join(dir, "src", "main.ts");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-control-actions-"));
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
      join(dir, "src", "util.ts"),
      'export function greet(name: string): string { return "hi " + name; }\n',
      "utf8",
    );
    writeFileSync(mainPath(), "export const out = greet;\n", "utf8");
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const query = (extra: Record<string, unknown>) => ({
    type: "lsp_query",
    action: "code_actions",
    path: "src/main.ts",
    line: 1,
    column: 20,
    ...extra,
  });

  /** Lists the fixes through the handler and returns the number and title of the import fix. */
  async function importFix(): Promise<{ index: number; title: string }> {
    const send = vi.fn();
    await handleCodeIntelMessage(query({ index: 0 }), send, dir);
    const text = String(send.mock.calls[0]?.[0]?.text ?? "");
    for (const m of text.matchAll(/^(\d+)\. (.+)$/gm)) {
      if (/^Add import from/.test(m[2] ?? ""))
        return { index: Number(m[1] ?? 0), title: m[2] ?? "" };
    }
    throw new Error(`no import fix in: ${text}`);
  }

  it("answers a list request with the fixes at the position, and writes nothing", async () => {
    const send = vi.fn();
    const before = readFileSync(mainPath(), "utf8");
    await expect(handleCodeIntelMessage(query({ index: 0 }), send, dir)).resolves.toBe(true);
    expect(send).toHaveBeenCalledWith({
      type: "lsp_query_result",
      text: expect.stringContaining("Code actions at src/main.ts:1:20"),
    });
    expect(readFileSync(mainPath(), "utf8")).toBe(before);
  }, 60_000);

  it("previews a fix unless apply is exactly true", async () => {
    const { index } = await importFix();
    const send = vi.fn();
    const before = readFileSync(mainPath(), "utf8");
    await handleCodeIntelMessage(query({ index }), send, dir);
    expect(send).toHaveBeenLastCalledWith({
      type: "lsp_query_result",
      text: expect.stringMatching(/^Would apply fix \d+: Add import from/),
    });
    await handleCodeIntelMessage(query({ index, apply: "yes" }), send, dir);
    expect(send).toHaveBeenLastCalledWith({
      type: "lsp_query_result",
      text: expect.stringMatching(/^Would apply fix \d+: Add import from/),
    });
    expect(readFileSync(mainPath(), "utf8")).toBe(before);
  }, 60_000);

  it("applies the fix when apply is true and the previewed title still matches", async () => {
    const { index, title } = await importFix();
    const send = vi.fn();
    await handleCodeIntelMessage(query({ index, apply: true, expect: title }), send, dir);
    expect(send).toHaveBeenLastCalledWith({
      type: "lsp_query_result",
      text: expect.stringMatching(/^Applied fix \d+: Add import from/),
    });
    expect(readFileSync(mainPath(), "utf8")).toMatch(/^import \{ greet \} from ["']\.\/util["'];/m);
  }, 60_000);

  it("refuses to apply when the title no longer matches the fix at that number", async () => {
    const { index } = await importFix();
    const send = vi.fn();
    const before = readFileSync(mainPath(), "utf8");
    await handleCodeIntelMessage(
      query({ index, apply: true, expect: 'Add import from "./elsewhere"' }),
      send,
      dir,
    );
    expect(send).toHaveBeenLastCalledWith({
      type: "lsp_query_result",
      text: expect.stringContaining("changed since the preview"),
    });
    expect(readFileSync(mainPath(), "utf8")).toBe(before);
  }, 60_000);

  it("asks for a whole fix number when the one sent is not a number", async () => {
    const send = vi.fn();
    await handleCodeIntelMessage(query({ index: "two" }), send, dir);
    expect(send).toHaveBeenLastCalledWith({
      type: "lsp_query_result",
      text: "Enter a fix number from the list.",
    });
  }, 60_000);

  it("the agent's lsp_symbol tool offers code_actions and a fix number", () => {
    const tool = POOL_TOOLS.find(
      (t) => (t as { function?: { name?: string } }).function?.name === "lsp_symbol",
    ) as
      | {
          function: {
            parameters: { properties: Record<string, { enum?: string[]; type?: string }> };
          };
        }
      | undefined;
    const props = tool?.function.parameters.properties ?? {};
    expect(props.action?.enum).toContain("code_actions");
    expect(props.index?.type).toBe("number");
  });
});
