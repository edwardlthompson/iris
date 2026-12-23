import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runLspTool } from "./pool-lsp.js";
import { closeWarmLspSessions, serverAvailable } from "./pool-lsp-client.js";
import { POOL_TOOLS } from "./pool-tools.js";

// Real language servers for the Python, Rust and Go cases. Each block is skipped only when its server is not installed.
const HAS_PYRIGHT = serverAvailable("pyright", ["--version"]);
const HAS_RUST_ANALYZER = serverAvailable("rust-analyzer", ["--version"]);
const HAS_GOPLS = serverAvailable("gopls", ["version"]);

/** Every whole-word use of `name` in one file, as "file:line:column". Read from the text, so the test does not rely on Iris to find them. */
function usesOf(dir: string, file: string, name: string): string[] {
  const out: string[] = [];
  readFileSync(join(dir, file), "utf8")
    .split(/\r?\n/)
    .forEach((text, i) => {
      for (const m of text.matchAll(new RegExp(`\\b${name}\\b`, "g"))) {
        out.push(`${file}:${i + 1}:${(m.index ?? 0) + 1}`);
      }
    });
  return out;
}

/** The "file:line:column" at the start of each reference line in an answer (the first line is the header). */
function sitesIn(answer: string): string[] {
  return answer
    .split("\n")
    .slice(1)
    .map((line) => line.split(" ")[0] ?? "");
}

describe("LSP find references: TypeScript, across the repo", () => {
  let dir = "";
  const files = ["src/lib.ts", "src/use.ts", "scripts/extra.ts"];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-refs-"));
    mkdirSync(join(dir, "src"), { recursive: true });
    mkdirSync(join(dir, "scripts"), { recursive: true });
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: { module: "commonjs", target: "ES2022", strict: true },
        include: ["src"],
      }),
      "utf8",
    );
    writeFileSync(
      join(dir, "src", "lib.ts"),
      'export function hello(name: string): string { return "hi " + name; }\n',
      "utf8",
    );
    writeFileSync(
      join(dir, "src", "use.ts"),
      'import { hello } from "./lib";\nexport const a = hello("a");\nexport const b = hello("b");\n',
      "utf8",
    );
    // Outside the tsconfig's include, so only a search of the whole repo reaches it.
    writeFileSync(
      join(dir, "scripts", "extra.ts"),
      'import { hello } from "../src/lib";\nexport const c = hello("c");\n',
      "utf8",
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  it("lists every use of the symbol in the repo, and writes nothing", async () => {
    const before = files.map((f) => readFileSync(join(dir, f), "utf8"));
    const expected = files.flatMap((f) => usesOf(dir, f, "hello"));
    const out = await runLspTool(
      { action: "find_references", path: "src/lib.ts", line: 1, column: 17 },
      dir,
    );
    expect(out.split("\n")[0]).toBe(`References at src/lib.ts:1:17 (${expected.length}):`);
    expect(sitesIn(out).sort()).toEqual([...expected].sort());
    expect(files.map((f) => readFileSync(join(dir, f), "utf8"))).toEqual(before);
  });

  it("says so when the position is not a symbol", async () => {
    // Column 60 is the + sign in the body. TypeScript maps the `export` keyword (column 1) to the function, so it is not a case of "no symbol".
    const out = await runLspTool(
      { action: "find_references", path: "src/lib.ts", line: 1, column: 60 },
      dir,
    );
    expect(out).toBe("No references found at src/lib.ts:1:60");
  });

  it("lists at most 100 references, and says how many more there are", async () => {
    // 105 more uses in one extra file, so the list has to stop at the cap.
    const body = Array.from({ length: 105 }, (_, i) => `export const v${i} = hello("x");`).join(
      "\n",
    );
    writeFileSync(join(dir, "src", "many.ts"), `import { hello } from "./lib";\n${body}\n`, "utf8");
    const total = [...files, "src/many.ts"].reduce((n, f) => n + usesOf(dir, f, "hello").length, 0);
    const out = await runLspTool(
      { action: "find_references", path: "src/lib.ts", line: 1, column: 17 },
      dir,
    );
    const lines = out.split("\n");
    expect(lines[0]).toBe(`References at src/lib.ts:1:17 (${total}):`);
    expect(lines).toHaveLength(1 + 100 + 1);
    expect(lines[lines.length - 1]).toBe(`${total - 100} more not shown`);
  });

  it("the agent's lsp_symbol tool offers find_references", () => {
    const tool = POOL_TOOLS.find(
      (t) => (t as { function?: { name?: string } }).function?.name === "lsp_symbol",
    ) as
      { function: { parameters: { properties: Record<string, { enum?: string[] }> } } } | undefined;
    expect(tool?.function.parameters.properties.action?.enum).toContain("find_references");
  });
});

describe.skipIf(!HAS_PYRIGHT)("LSP find references via pyright (Python)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-refs-py-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    writeFileSync(join(dir, "mod.py"), "def greet_user(name):\n    return name\n", "utf8");
    writeFileSync(
      join(dir, "use.py"),
      "from mod import greet_user\n\nmsg = greet_user('hi')\n",
      "utf8",
    );
  });

  afterEach(async () => {
    // A warm language server keeps the folder locked on Windows, so stop the servers before the retried delete.
    await closeWarmLspSessions();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  it("lists the definition and the call in the other file", async () => {
    const out = await runLspTool(
      { action: "find_references", path: "mod.py", line: 1, column: 5 },
      dir,
    );
    expect(out).toMatch(/^References at mod\.py:1:5 \(\d+\):/);
    expect(out).toContain("mod.py:1:5 ");
    expect(out).toContain("use.py:3:7 ");
  }, 120_000);
});

describe.skipIf(!HAS_RUST_ANALYZER)("LSP find references via rust-analyzer (Rust)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-refs-rs-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "Cargo.toml"),
      '[package]\nname = "lspfix"\nversion = "0.1.0"\nedition = "2021"\n',
      "utf8",
    );
    writeFileSync(
      join(dir, "src", "lib.rs"),
      'pub fn greet_user(name: &str) -> String {\n    name.to_string()\n}\n\npub fn caller() -> String {\n    greet_user("hi")\n}\n',
      "utf8",
    );
  });

  afterEach(async () => {
    await closeWarmLspSessions();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  it("lists the definition and the call in the same file", async () => {
    const out = await runLspTool(
      { action: "find_references", path: "src/lib.rs", line: 1, column: 8 },
      dir,
    );
    expect(out).toContain("src/lib.rs:1:8 ");
    expect(out).toContain("src/lib.rs:6:5 ");
  }, 180_000);
});

describe.skipIf(!HAS_GOPLS)("LSP find references via gopls (Go)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-refs-go-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    writeFileSync(join(dir, "go.mod"), "module lspfix\n\ngo 1.22\n", "utf8");
    writeFileSync(
      join(dir, "main.go"),
      'package main\n\nfunc main() {\n\t_ = greetUser("hi")\n}\n',
      "utf8",
    );
    writeFileSync(
      join(dir, "util.go"),
      "package main\n\nfunc greetUser(name string) string {\n\treturn name\n}\n",
      "utf8",
    );
  });

  afterEach(async () => {
    await closeWarmLspSessions();
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  });

  it("lists the definition and the call in the other file", async () => {
    const out = await runLspTool(
      { action: "find_references", path: "util.go", line: 3, column: 6 },
      dir,
    );
    expect(out).toContain("util.go:3:6 ");
    expect(out).toContain("main.go:4:6 ");
  }, 180_000);
});
