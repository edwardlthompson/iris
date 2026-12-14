import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runLspTool } from "./pool-lsp.js";

// The symbol lives in pkg-a, whose nearest tsconfig.json covers only pkg-a/src.
// The importer in pkg-b is outside that project, so a project-only rename misses it.
describe("LSP workspace rename (TypeScript)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-lsp-ws-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    mkdirSync(join(dir, "pkg-a", "src"), { recursive: true });
    mkdirSync(join(dir, "pkg-b", "src"), { recursive: true });
    writeFileSync(
      join(dir, "pkg-a", "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          module: "NodeNext",
          moduleResolution: "NodeNext",
          target: "ES2022",
          strict: true,
        },
        include: ["src"],
      }),
      "utf8",
    );
    writeFileSync(
      join(dir, "pkg-a", "src", "lib.ts"),
      "export function greetUser(name: string): string { return name; }\n",
      "utf8",
    );
    writeFileSync(
      join(dir, "pkg-b", "src", "use.ts"),
      "import { greetUser } from '../../pkg-a/src/lib.js';\nexport const msg = greetUser('hi');\n",
      "utf8",
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("renames a symbol in a sibling package that the nearest tsconfig does not include", async () => {
    const out = await runLspTool(
      {
        action: "rename_symbol",
        path: "pkg-a/src/lib.ts",
        line: 1,
        column: 17,
        newName: "helloUser",
        apply: true,
      },
      dir,
    );
    expect(out).toContain("Renamed symbol to helloUser");
    expect(readFileSync(join(dir, "pkg-b", "src", "use.ts"), "utf8")).toContain("helloUser");
  }, 60_000);

  it("previews a rename, listing the files it would touch, without writing any file", async () => {
    const before = readFileSync(join(dir, "pkg-b", "src", "use.ts"), "utf8");
    const out = await runLspTool(
      {
        action: "rename_symbol",
        path: "pkg-a/src/lib.ts",
        line: 1,
        column: 17,
        newName: "helloUser",
        apply: false,
      },
      dir,
    );
    expect(out).toContain("Would rename to helloUser");
    expect(out).toContain("pkg-b/src/use.ts");
    expect(readFileSync(join(dir, "pkg-b", "src", "use.ts"), "utf8")).toBe(before);
    expect(readFileSync(join(dir, "pkg-a", "src", "lib.ts"), "utf8")).toContain("greetUser");
  }, 60_000);
});
