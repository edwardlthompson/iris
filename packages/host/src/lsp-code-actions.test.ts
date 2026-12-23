import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runLspTool } from "./pool-lsp.js";
import { closeWarmLspSessions } from "./pool-lsp-client.js";

// main.ts uses `greet` without importing it, so TypeScript offers "Add import from ...".
// clean.ts has nothing to fix. lint.js has a `var`, which the repo's ESLint config (no-var) flags.
const ESLINT_CONFIG = 'export default [{ files: ["**/*.js"], rules: { "no-var": "error" } }];\n';

/** Finds the numbered line in a code-action list whose title matches `pattern`. */
function findFix(listText: string, pattern: RegExp): { index: number; title: string } {
  for (const m of listText.matchAll(/^(\d+)\. (.+)$/gm)) {
    const title = m[2] ?? "";
    if (pattern.test(title)) return { index: Number(m[1] ?? 0), title };
  }
  throw new Error(`no fix matches ${pattern}:\n${listText}`);
}

describe("LSP code actions: TypeScript fixes and ESLint lint fixes", () => {
  let dir = "";
  const mainPath = () => join(dir, "src", "main.ts");

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-actions-"));
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "commonjs", target: "ES2022", strict: true, allowJs: true },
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
    writeFileSync(join(dir, "src", "clean.ts"), "export const fine = 1;\n", "utf8");
    writeFileSync(join(dir, "src", "lint.js"), "var count = 1;\nexport { count };\n", "utf8");
    writeFileSync(join(dir, "eslint.config.mjs"), ESLINT_CONFIG, "utf8");
  });

  afterEach(async () => {
    // A warm language server keeps the folder locked on Windows, so stop the servers before the delete.
    await closeWarmLspSessions();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  const list = (path: string, line: number, column: number) =>
    runLspTool({ action: "code_actions", path, line, column, index: 0 }, dir);

  it("lists the import that fixes a missing name, and writes nothing", async () => {
    const before = readFileSync(mainPath(), "utf8");
    const out = await list("src/main.ts", 1, 20);
    expect(out).toMatch(/^Code actions at src\/main\.ts:1:20 \(\d+\):/);
    expect(out).toMatch(/^\d+\. Add import from .*util/m);
    expect(readFileSync(mainPath(), "utf8")).toBe(before);
  }, 60_000);

  it("previews the chosen fix as the files it would change, and writes nothing", async () => {
    const before = readFileSync(mainPath(), "utf8");
    const { index } = findFix(await list("src/main.ts", 1, 20), /^Add import from .*util/);
    const out = await runLspTool(
      { action: "code_actions", path: "src/main.ts", line: 1, column: 20, index, apply: false },
      dir,
    );
    expect(out).toMatch(/^Would apply fix \d+: Add import from .*util/);
    expect(out).toContain("src/main.ts ×1");
    expect(readFileSync(mainPath(), "utf8")).toBe(before);
  }, 60_000);

  it("applies the chosen fix and writes the import", async () => {
    const { index, title } = findFix(await list("src/main.ts", 1, 20), /^Add import from .*util/);
    const out = await runLspTool(
      {
        action: "code_actions",
        path: "src/main.ts",
        line: 1,
        column: 20,
        index,
        apply: true,
        expect: title,
      },
      dir,
    );
    expect(out).toMatch(/^Applied fix \d+: Add import from/);
    expect(readFileSync(mainPath(), "utf8")).toMatch(/^import \{ greet \} from ["']\.\/util["'];/m);
  }, 60_000);

  it("refuses to apply when the fix at that number is not the one previewed", async () => {
    const before = readFileSync(mainPath(), "utf8");
    const { index } = findFix(await list("src/main.ts", 1, 20), /^Add import from .*util/);
    const out = await runLspTool(
      {
        action: "code_actions",
        path: "src/main.ts",
        line: 1,
        column: 20,
        index,
        apply: true,
        expect: 'Add import from "./elsewhere"',
      },
      dir,
    );
    expect(out).toContain("changed since the preview");
    expect(readFileSync(mainPath(), "utf8")).toBe(before);
  }, 60_000);

  it("says so when no fix has that number", async () => {
    const out = await runLspTool(
      { action: "code_actions", path: "src/main.ts", line: 1, column: 20, index: 9, apply: false },
      dir,
    );
    expect(out).toMatch(/^No code action 9 at src\/main\.ts:1:20/);
  }, 60_000);

  it("lists nothing where there is nothing to fix", async () => {
    expect(await list("src/clean.ts", 1, 14)).toBe("No code actions at src/clean.ts:1:14");
  }, 60_000);

  it("never writes for a list, even when apply is set", async () => {
    const before = readFileSync(mainPath(), "utf8");
    const out = await runLspTool(
      { action: "code_actions", path: "src/main.ts", line: 1, column: 20, index: 0, apply: true },
      dir,
    );
    expect(out).toMatch(/^Code actions at /);
    expect(readFileSync(mainPath(), "utf8")).toBe(before);
  }, 60_000);

  // Python, Rust and Go have language servers now, so this uses a file type that has none.
  it("says so for a file type with no code-action support", async () => {
    writeFileSync(join(dir, "src", "notes.txt"), "plain text\n", "utf8");
    const out = await runLspTool(
      { action: "code_actions", path: "src/notes.txt", line: 1, column: 1, index: 0 },
      dir,
    );
    expect(out).toBe("No code actions for .txt: src/notes.txt");
  }, 60_000);

  it("lists and applies an ESLint fix for a JavaScript file", async () => {
    const { index, title } = findFix(await list("src/lint.js", 1, 1), /^Fix no-var:/);
    const out = await runLspTool(
      {
        action: "code_actions",
        path: "src/lint.js",
        line: 1,
        column: 1,
        index,
        apply: true,
        expect: title,
      },
      dir,
    );
    expect(out).toMatch(/^Applied fix \d+: Fix no-var:/);
    const text = readFileSync(join(dir, "src", "lint.js"), "utf8");
    expect(text).not.toMatch(/\bvar count\b/);
    expect(text).toMatch(/^(let|const) count = 1;/m);
  }, 60_000);

  it("has no lint fixes when the repo has no ESLint config", async () => {
    rmSync(join(dir, "eslint.config.mjs"));
    const out = await list("src/lint.js", 1, 1);
    expect(out).not.toContain("Fix no-var");
  }, 60_000);
});
