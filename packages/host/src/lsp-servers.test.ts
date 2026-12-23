import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runLspTool } from "./pool-lsp.js";
import { closeWarmLspSessions, serverAvailable } from "./pool-lsp-client.js";

// Real language servers. Each block is skipped only when its server is not installed.
// Probe the CLI (`pyright --version`): pyright-langserver only starts when given --stdio.
const HAS_PYRIGHT = serverAvailable("pyright", ["--version"]);
const HAS_RUST_ANALYZER = serverAvailable("rust-analyzer", ["--version"]);
const HAS_GOPLS = serverAvailable("gopls", ["version"]);

describe.skipIf(!HAS_PYRIGHT)("LSP via pyright (Python)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-py-"));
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

  it("hovers, jumps to the definition, and renames across files", async () => {
    const hover = await runLspTool({ action: "hover", path: "use.py", line: 3, column: 8 }, dir);
    expect(hover).toContain("greet_user");

    const def = await runLspTool(
      { action: "go_to_definition", path: "use.py", line: 3, column: 8 },
      dir,
    );
    expect(def).toContain("mod.py:1");

    const preview = await runLspTool(
      {
        action: "rename_symbol",
        path: "mod.py",
        line: 1,
        column: 5,
        newName: "hello_user",
        apply: false,
      },
      dir,
    );
    expect(preview).toContain("Would rename to hello_user");
    expect(readFileSync(join(dir, "use.py"), "utf8")).toContain("greet_user");

    const applied = await runLspTool(
      {
        action: "rename_symbol",
        path: "mod.py",
        line: 1,
        column: 5,
        newName: "hello_user",
        apply: true,
      },
      dir,
    );
    expect(applied).toContain("Renamed symbol to hello_user");
    expect(readFileSync(join(dir, "use.py"), "utf8")).toContain("hello_user");
    expect(readFileSync(join(dir, "mod.py"), "utf8")).toContain("def hello_user");
  }, 120_000);
});

describe.skipIf(!HAS_RUST_ANALYZER)("LSP via rust-analyzer (Rust)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-rs-"));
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

  it("hovers, jumps to the definition, and renames every use", async () => {
    const hover = await runLspTool(
      { action: "hover", path: "src/lib.rs", line: 6, column: 5 },
      dir,
    );
    expect(hover).toContain("fn greet_user");

    const def = await runLspTool(
      { action: "go_to_definition", path: "src/lib.rs", line: 6, column: 5 },
      dir,
    );
    expect(def).toContain("lib.rs:1");

    const applied = await runLspTool(
      {
        action: "rename_symbol",
        path: "src/lib.rs",
        line: 1,
        column: 8,
        newName: "hello_user",
        apply: true,
      },
      dir,
    );
    expect(applied).toContain("Renamed symbol to hello_user");
    const text = readFileSync(join(dir, "src", "lib.rs"), "utf8");
    expect(text).toContain("pub fn hello_user");
    expect(text).toContain('hello_user("hi")');
  }, 180_000);
});

describe.skipIf(!HAS_GOPLS)("LSP via gopls (Go)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-go-"));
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

  it("hovers, jumps to the definition, and renames across files", async () => {
    const hover = await runLspTool({ action: "hover", path: "main.go", line: 4, column: 6 }, dir);
    expect(hover).toContain("greetUser");

    const def = await runLspTool(
      { action: "go_to_definition", path: "main.go", line: 4, column: 6 },
      dir,
    );
    expect(def).toContain("util.go:3");

    const preview = await runLspTool(
      {
        action: "rename_symbol",
        path: "util.go",
        line: 3,
        column: 6,
        newName: "helloUser",
        apply: false,
      },
      dir,
    );
    expect(preview).toContain("Would rename to helloUser");
    expect(readFileSync(join(dir, "main.go"), "utf8")).toContain("greetUser");

    const applied = await runLspTool(
      {
        action: "rename_symbol",
        path: "util.go",
        line: 3,
        column: 6,
        newName: "helloUser",
        apply: true,
      },
      dir,
    );
    expect(applied).toContain("Renamed symbol to helloUser");
    expect(readFileSync(join(dir, "main.go"), "utf8")).toContain('helloUser("hi")');
    expect(readFileSync(join(dir, "util.go"), "utf8")).toContain("func helloUser");
  }, 180_000);
});
