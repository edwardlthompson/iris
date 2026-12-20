import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { handleToolQueryMessage } from "./control-tools.js";

// `tool_query` from the phone's Repo tools sheet. Each action runs the same function the bot tool runs:
// notebook cells (A-016), semantic search (A-010), repo map (A-008), AST rewrite (A-006), document and image inspect (A-013, A-015).
describe("tool_query from the phone: repo tools", () => {
  let root: string;
  let sent: Record<string, unknown>[];
  const send = (payload: Record<string, unknown>) => {
    sent.push(payload);
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "iris-tools-"));
    sent = [];
  });
  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** Sends one tool_query and returns the text the host replied with. */
  async function ask(msg: Record<string, unknown>): Promise<string> {
    const handled = await handleToolQueryMessage({ type: "tool_query", ...msg }, send, root);
    expect(handled).toBe(true);
    expect(sent.at(-1)?.type).toBe("tool_query_result");
    return String(sent.at(-1)?.text ?? "");
  }

  /** The repo map and the semantic search both read the git index, so the test folder must be a repo with its files added. */
  function indexRepo(): void {
    execFileSync("git", ["init", "-q"], { cwd: root });
    execFileSync("git", ["add", "-A"], { cwd: root });
  }

  it("leaves other message types to the rest of the control chain", async () => {
    expect(await handleToolQueryMessage({ type: "lsp_query", action: "hover" }, send, root)).toBe(
      false,
    );
    expect(sent).toEqual([]);
  });

  it("refuses an unknown action", async () => {
    expect(await ask({ action: "delete_repo" })).toBe("Unknown tool action.");
  });

  describe("notebook cells (A-016)", () => {
    const NOTEBOOK = {
      cells: [
        {
          cell_type: "code",
          source: ["print('one')\n"],
          metadata: {},
          outputs: [],
          execution_count: null,
        },
        { cell_type: "markdown", source: ["# Title"], metadata: {} },
      ],
      metadata: {},
      nbformat: 4,
      nbformat_minor: 5,
    };

    function notebook(name: string): string {
      writeFileSync(join(root, name), JSON.stringify(NOTEBOOK), "utf8");
      return name;
    }

    function savedCells(name: string): { cell_type: string; source: string[] | string }[] {
      return (
        JSON.parse(readFileSync(join(root, name), "utf8")) as {
          cells: { cell_type: string; source: string[] | string }[];
        }
      ).cells;
    }

    it("reads every cell", async () => {
      const text = await ask({ action: "notebook_read", path: notebook("demo.ipynb") });
      expect(text).toContain("[Cell 0 · code]");
      expect(text).toContain("print('one')");
      expect(text).toContain("[Cell 1 · markdown]");
    });

    it("edits one cell and writes the file", async () => {
      const path = notebook("edit.ipynb");
      expect(
        await ask({ action: "notebook_edit_cell", path, cellIndex: "0", source: "print('two')" }),
      ).toBe("Updated cell 0 in edit.ipynb.");
      expect(savedCells(path)[0]!.source).toEqual(["print('two')"]);
    });

    it("adds a markdown cell at an index, then deletes a cell", async () => {
      const path = notebook("cells.ipynb");
      expect(
        await ask({
          action: "notebook_add_cell",
          path,
          cellIndex: 1,
          cellType: "markdown",
          source: "Notes",
        }),
      ).toBe("Inserted markdown cell at index 1 in cells.ipynb.");
      expect(savedCells(path).map((c) => c.cell_type)).toEqual(["code", "markdown", "markdown"]);
      expect(await ask({ action: "notebook_delete_cell", path, cellIndex: 2 })).toBe(
        "Deleted cell 2 from cells.ipynb.",
      );
      expect(savedCells(path).length).toBe(2);
    });

    it("refuses a cell number that is not a whole number, and one that is out of range", async () => {
      const path = notebook("bad.ipynb");
      expect(await ask({ action: "notebook_edit_cell", path, cellIndex: "x", source: "" })).toBe(
        "Enter a cell number.",
      );
      expect(await ask({ action: "notebook_delete_cell", path, cellIndex: -1 })).toBe(
        "Enter a cell number.",
      );
      expect(await ask({ action: "notebook_delete_cell", path, cellIndex: 9 })).toBe(
        "Cell index 9 out of range.",
      );
    });

    it("refuses a file that is not a notebook, and a path outside the repo", async () => {
      writeFileSync(join(root, "notes.txt"), "hi", "utf8");
      expect(await ask({ action: "notebook_read", path: "notes.txt" })).toBe(
        "Rejected: target file must end with .ipynb.",
      );
      expect(await ask({ action: "notebook_read", path: "../elsewhere.ipynb" })).toBe(
        "Rejected: path must stay inside the locked repo.",
      );
    });

    it("needs a path", async () => {
      expect(await ask({ action: "notebook_read", path: "  " })).toBe("A file path is required.");
    });
  });

  describe("semantic search and repo map (A-010, A-008)", () => {
    it("refuses a query with no descriptive term", async () => {
      expect(await ask({ action: "semantic_search", query: "a of" })).toBe(
        "Rejected: query needs at least one descriptive term.",
      );
    });

    it("says so when the folder is not a git repo", async () => {
      expect(await ask({ action: "semantic_search", query: "greet user" })).toBe(
        "Semantic search unavailable (not a git repo).",
      );
    });

    it("finds the file whose words match the query", async () => {
      writeFileSync(
        join(root, "greet.ts"),
        "export function greetUser(name: string) {\n  return `hi ${name}`;\n}\n",
        "utf8",
      );
      writeFileSync(join(root, "unrelated.ts"), "export const total = 1;\n", "utf8");
      indexRepo();
      expect(await ask({ action: "semantic_search", query: "greet user" })).toContain("greet.ts");
    });

    it("maps the symbols of the files in the repo", async () => {
      writeFileSync(
        join(root, "greet.ts"),
        "export function greetUser(name: string) {\n  return name;\n}\n",
        "utf8",
      );
      indexRepo();
      expect(await ask({ action: "repo_map" })).toContain("greetUser");
    });
  });

  describe("AST rewrite (A-006)", () => {
    it("previews a call rename, and writes it only when applied", async () => {
      writeFileSync(join(root, "calls.ts"), "console.log('a');\n", "utf8");
      const args = { path: "calls.ts", callee: "console.log", replacement: "logger.info" };
      expect(await ask({ action: "ast_preview", ...args })).toContain(
        "Preview: 1 call(s) to console.log in calls.ts would become logger.info.",
      );
      expect(readFileSync(join(root, "calls.ts"), "utf8")).toBe("console.log('a');\n");
      expect(await ask({ action: "ast_apply", ...args })).toContain(
        "Rewrote 1 call(s) to logger.info in calls.ts.",
      );
      expect(readFileSync(join(root, "calls.ts"), "utf8")).toContain("logger.info('a');");
    });

    it("refuses a callee that is not a plain name", async () => {
      writeFileSync(join(root, "calls.ts"), "x();\n", "utf8");
      expect(
        await ask({ action: "ast_preview", path: "calls.ts", callee: "a(); b", replacement: "c" }),
      ).toBe("Rejected: callee must be a plain name such as console.log.");
    });
  });

  describe("document and image inspect (A-013, A-015)", () => {
    it("reports a missing document", async () => {
      expect(await ask({ action: "doc_inspect", path: "missing.pptx" })).toBe(
        "File not found: missing.pptx",
      );
    });

    it("needs two image files for an image diff", async () => {
      writeFileSync(join(root, "a.txt"), "x", "utf8");
      expect(await ask({ action: "image_diff", path: "a.txt", comparePath: "b.txt" })).toBe(
        "Image diff needs two image files (png, jpg, gif, bmp or webp).",
      );
    });
  });
});
