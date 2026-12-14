import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleCodeIntelMessage } from "./control-code-intel.js";

type Reply = Record<string, unknown>;

describe("control: lsp_query (phone and desktop code intelligence)", () => {
  let dir = "";

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iris-codeintel-"));
    execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
    mkdirSync(join(dir, "src"), { recursive: true });
    writeFileSync(
      join(dir, "src", "lib.ts"),
      "export function greetUser(name: string): string { return name; }\n",
      "utf8",
    );
    writeFileSync(
      join(dir, "src", "app.ts"),
      "import { greetUser } from './lib.js';\nexport const msg = greetUser('hi');\n",
      "utf8",
    );
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  it("answers a hover with the type text, as an lsp_query_result", async () => {
    const replies: Reply[] = [];
    const handled = await handleCodeIntelMessage(
      { type: "lsp_query", action: "hover", path: "src/app.ts", line: 2, column: 22 },
      (p) => replies.push(p),
      dir,
    );
    expect(handled).toBe(true);
    expect(replies).toHaveLength(1);
    expect(replies[0]?.type).toBe("lsp_query_result");
    expect(String(replies[0]?.text)).toContain("greetUser");
  }, 60_000);

  it("previews a rename when apply is missing, and writes nothing", async () => {
    const before = readFileSync(join(dir, "src", "app.ts"), "utf8");
    const replies: Reply[] = [];
    await handleCodeIntelMessage(
      {
        type: "lsp_query",
        action: "rename_symbol",
        path: "src/lib.ts",
        line: 1,
        column: 17,
        newName: "helloUser",
      },
      (p) => replies.push(p),
      dir,
    );
    expect(String(replies[0]?.text)).toContain("Would rename to helloUser");
    expect(String(replies[0]?.text)).toContain("src/app.ts");
    expect(readFileSync(join(dir, "src", "app.ts"), "utf8")).toBe(before);
  }, 60_000);

  it("writes a rename only when the phone sends apply: true", async () => {
    const replies: Reply[] = [];
    await handleCodeIntelMessage(
      {
        type: "lsp_query",
        action: "rename_symbol",
        path: "src/lib.ts",
        line: 1,
        column: 17,
        newName: "helloUser",
        apply: true,
      },
      (p) => replies.push(p),
      dir,
    );
    expect(String(replies[0]?.text)).toContain("Renamed symbol to helloUser");
    expect(readFileSync(join(dir, "src", "app.ts"), "utf8")).toContain("helloUser");
  }, 60_000);

  it("refuses a bad position, an unknown action, a bad name, or a path outside the repo", async () => {
    const bad: Array<Record<string, unknown>> = [
      { action: "hover", path: "src/app.ts", line: 0, column: 1 },
      { action: "hover", path: "src/app.ts", line: 1.5, column: 1 },
      { action: "fly", path: "src/app.ts", line: 1, column: 1 },
      { action: "hover", path: "   ", line: 1, column: 1 },
      { action: "rename_symbol", path: "src/lib.ts", line: 1, column: 17, newName: "1 bad" },
      { action: "hover", path: "../outside.ts", line: 1, column: 1 },
    ];
    for (const b of bad) {
      const replies: Reply[] = [];
      await handleCodeIntelMessage({ type: "lsp_query", ...b }, (p) => replies.push(p), dir);
      expect(replies).toHaveLength(1);
      expect(String(replies[0]?.text).length).toBeGreaterThan(0);
    }
    const outside: Reply[] = [];
    await handleCodeIntelMessage(
      { type: "lsp_query", action: "hover", path: "../outside.ts", line: 1, column: 1 },
      (p) => outside.push(p),
      dir,
    );
    expect(String(outside[0]?.text)).toContain("Rejected");
  }, 60_000);

  it("ignores messages that are not lsp_query", async () => {
    const replies: Reply[] = [];
    const handled = await handleCodeIntelMessage(
      { type: "tasks_list" },
      (p) => replies.push(p),
      dir,
    );
    expect(handled).toBe(false);
    expect(replies).toHaveLength(0);
  });
});
