import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { runLspTool } from "./pool-lsp.js";
import { buildRepoMap } from "./pool-repomap.js";
import { runNotebookTool } from "./pool-notebook.js";
import {
  checkFileGuard,
  clearFileReadTracker,
  loadScopedRules,
  recordFileRead,
} from "./pool-rules.js";
import { atomicCrossFileEdit, editFileLineRange } from "./pool-atomic.js";

describe("P1-1 to P1-3 tools", () => {
  it("runs LSP hover, go_to_definition, rename_symbol, notebook_edit, and PageRank repo map", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-p1-"));
    try {
      execFileSync("git", ["init"], { cwd: dir, windowsHide: true });
      writeFileSync(
        join(dir, "lib.ts"),
        "export function greetUser(name: string): string { return name; }\n",
        "utf8",
      );
      writeFileSync(
        join(dir, "app.ts"),
        "import { greetUser } from './lib.js';\nexport const msg = greetUser('hi');\n",
        "utf8",
      );
      writeFileSync(
        join(dir, "nb.ipynb"),
        JSON.stringify({
          nbformat: 4,
          nbformat_minor: 5,
          metadata: {},
          cells: [
            {
              cell_type: "code",
              metadata: {},
              source: ["x = 1\n"],
              outputs: [],
              execution_count: null,
            },
          ],
        }),
        "utf8",
      );
      execFileSync("git", ["add", "-A"], { cwd: dir, windowsHide: true });

      const hover = await runLspTool({ action: "hover", path: "app.ts", line: 2, column: 22 }, dir);
      expect(hover).toContain("greetUser");

      const def = await runLspTool(
        { action: "go_to_definition", path: "app.ts", line: 2, column: 22 },
        dir,
      );
      expect(def).toContain("lib.ts:1:");

      const ren = await runLspTool(
        { action: "rename_symbol", path: "lib.ts", line: 1, column: 17, newName: "helloUser" },
        dir,
      );
      expect(ren).toContain("Renamed symbol to helloUser");
      expect(readFileSync(join(dir, "app.ts"), "utf8")).toContain("helloUser");

      const map = await buildRepoMap(dir, 10);
      expect(map).toContain("lib.ts");
      expect(map).toContain("helloUser");

      expect(runNotebookTool({ action: "read", path: "nb.ipynb" }, dir)).toContain("x = 1");
      expect(
        runNotebookTool(
          { action: "edit_cell", path: "nb.ipynb", cellIndex: 0, source: "x = 42" },
          dir,
        ),
      ).toContain("Updated cell 0");
      expect(runNotebookTool({ action: "read", path: "nb.ipynb" }, dir)).toContain("x = 42");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    // Cold TypeScript loading plus LSP and repo-map work take more than the 5 s default on this PC.
  }, 60_000);

  it("enforces glob-scoped .iris/rules/*.mdc, stale-mtime guard, line-range edits, and atomic cross-file rollback", async () => {
    const dir = mkdtempSync(join(tmpdir(), "iris-p1-rules-"));
    clearFileReadTracker();
    try {
      mkdirSync(join(dir, ".iris", "rules"), { recursive: true });
      writeFileSync(
        join(dir, ".iris", "rules", "ts.mdc"),
        "---\nglobs: src/**/*.ts\n---\nAlways use strict types.",
        "utf8",
      );
      mkdirSync(join(dir, "src"), { recursive: true });
      const f1 = join(dir, "src", "a.ts");
      const f2 = join(dir, "src", "b.ts");
      writeFileSync(f1, "line1\nline2\nline3\n", "utf8");
      writeFileSync(f2, "const x = 1;\n", "utf8");

      expect(loadScopedRules(dir, ["src/a.ts"])).toContain("Always use strict types");

      expect(checkFileGuard(f1, { root: dir, requirePriorRead: true })).toContain(
        "Read-before-edit guard",
      );
      recordFileRead(f1);
      expect(checkFileGuard(f1, { root: dir, requirePriorRead: true })).toBeNull();
      const future = new Date(Date.now() + 5000);
      utimesSync(f1, future, future);
      expect(checkFileGuard(f1, { root: dir })).toContain("Stale-file guard");

      expect(editFileLineRange("src/a.ts", 2, 2, "LINE_TWO", dir)).toContain("Replaced lines 2-2");
      expect(readFileSync(f1, "utf8")).toContain("LINE_TWO");

      const rollback = await atomicCrossFileEdit(
        [
          { path: "src/b.ts", target: "const x = 1;", replacement: "const x = 2;" },
          { path: "src/a.ts", target: "MISSING_TARGET", replacement: "NOPE" },
        ],
        dir,
      );
      expect(rollback.ok).toBe(false);
      expect(readFileSync(f2, "utf8")).toContain("const x = 1;");
    } finally {
      clearFileReadTracker();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
