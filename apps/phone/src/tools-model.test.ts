import { describe, expect, it } from "vitest";
import {
  TOOL_ACTIONS,
  astKey,
  buildToolQueryMessage,
  isAstPreviewText,
  isWriteAction,
  needsConfirm,
  validateToolQuery,
} from "../www/tools-model.js";

// Repo tools sent from the phone as tool_query (A-006, A-008, A-010, A-013, A-015, A-016).
describe("repo tools query model", () => {
  it("lists the ten actions the host accepts", () => {
    expect(TOOL_ACTIONS).toEqual([
      "notebook_read",
      "notebook_edit_cell",
      "notebook_add_cell",
      "notebook_delete_cell",
      "semantic_search",
      "repo_map",
      "ast_preview",
      "ast_apply",
      "doc_inspect",
      "image_diff",
    ]);
  });

  it("refuses an action the host does not know", () => {
    expect(validateToolQuery({ action: "shell" })).toEqual({ ok: false, error: "Pick an action." });
  });

  describe("notebook cells", () => {
    it("needs a .ipynb path to read a notebook", () => {
      expect(validateToolQuery({ action: "notebook_read", path: "notes.txt" })).toEqual({
        ok: false,
        error: "Enter a notebook path ending in .ipynb.",
      });
      expect(validateToolQuery({ action: "notebook_read", path: " nb/demo.ipynb " })).toEqual({
        ok: true,
        query: { action: "notebook_read", path: "nb/demo.ipynb" },
      });
    });

    it("needs a whole-number cell to edit or delete, and keeps the source of an edit", () => {
      expect(
        validateToolQuery({
          action: "notebook_edit_cell",
          path: "a.ipynb",
          cellIndex: "",
          source: "x",
        }),
      ).toEqual({
        ok: false,
        error: "Enter a cell number.",
      });
      expect(
        validateToolQuery({ action: "notebook_delete_cell", path: "a.ipynb", cellIndex: "1.5" }),
      ).toEqual({
        ok: false,
        error: "Enter a cell number.",
      });
      expect(
        validateToolQuery({ action: "notebook_delete_cell", path: "a.ipynb", cellIndex: "-1" }),
      ).toEqual({
        ok: false,
        error: "Enter a cell number.",
      });
      expect(
        validateToolQuery({
          action: "notebook_edit_cell",
          path: "a.ipynb",
          cellIndex: "2",
          source: "",
        }),
      ).toEqual({
        ok: true,
        query: { action: "notebook_edit_cell", path: "a.ipynb", cellIndex: 2, source: "" },
      });
    });

    it("leaves the cell number out of an add when none is given, and keeps only markdown or code as the type", () => {
      expect(
        validateToolQuery({
          action: "notebook_add_cell",
          path: "a.ipynb",
          cellIndex: "",
          cellType: "markdown",
          source: "Hi",
        }),
      ).toEqual({
        ok: true,
        query: { action: "notebook_add_cell", path: "a.ipynb", cellType: "markdown", source: "Hi" },
      });
      expect(
        validateToolQuery({
          action: "notebook_add_cell",
          path: "a.ipynb",
          cellIndex: "",
          cellType: "raw",
          source: "",
        }),
      ).toEqual({
        ok: true,
        query: { action: "notebook_add_cell", path: "a.ipynb", cellType: "code", source: "" },
      });
    });
  });

  describe("semantic search and repo map", () => {
    it("needs a query under 200 characters", () => {
      expect(validateToolQuery({ action: "semantic_search", query: "   " })).toEqual({
        ok: false,
        error: "Enter a search query.",
      });
      expect(validateToolQuery({ action: "semantic_search", query: " greet user " })).toEqual({
        ok: true,
        query: { action: "semantic_search", query: "greet user" },
      });
      expect(validateToolQuery({ action: "semantic_search", query: "x".repeat(201) })).toEqual({
        ok: false,
        error: "Keep the query under 200 characters.",
      });
    });

    it("needs no fields for the repo map", () => {
      expect(validateToolQuery({ action: "repo_map", path: "ignored" })).toEqual({
        ok: true,
        query: { action: "repo_map" },
      });
    });
  });

  describe("AST rewrite", () => {
    it("needs a TypeScript or JavaScript file and plain callee and replacement names", () => {
      expect(
        validateToolQuery({
          action: "ast_preview",
          path: "calls.py",
          callee: "print",
          replacement: "log",
        }),
      ).toEqual({ ok: false, error: "The AST rewrite works on TypeScript and JavaScript files." });
      expect(
        validateToolQuery({
          action: "ast_preview",
          path: "calls.ts",
          callee: "a b",
          replacement: "log",
        }),
      ).toEqual({ ok: false, error: "Callee must be a plain name such as console.log." });
      expect(
        validateToolQuery({
          action: "ast_preview",
          path: "calls.ts",
          callee: "console.log",
          replacement: "",
        }),
      ).toEqual({ ok: false, error: "Replacement must be a plain name such as logger.info." });
    });

    it("accepts the same fields for a preview and for an apply", () => {
      const fields = { path: " src/a.tsx ", callee: "console.log", replacement: "logger.info" };
      expect(validateToolQuery({ action: "ast_preview", ...fields })).toEqual({
        ok: true,
        query: {
          action: "ast_preview",
          path: "src/a.tsx",
          callee: "console.log",
          replacement: "logger.info",
        },
      });
      expect(validateToolQuery({ action: "ast_apply", ...fields })).toEqual({
        ok: true,
        query: {
          action: "ast_apply",
          path: "src/a.tsx",
          callee: "console.log",
          replacement: "logger.info",
        },
      });
    });

    it("keys a preview by its file and names, so Apply can check it is the same rewrite", () => {
      const preview = validateToolQuery({
        action: "ast_preview",
        path: "a.ts",
        callee: "f",
        replacement: "g",
      }).query;
      const apply = validateToolQuery({
        action: "ast_apply",
        path: "a.ts",
        callee: "f",
        replacement: "g",
      }).query;
      expect(astKey(preview)).toBe(astKey(apply));
      expect(astKey({ ...apply, replacement: "h" })).not.toBe(astKey(apply));
    });

    it("recognises a preview reply by its first words", () => {
      expect(
        isAstPreviewText(
          "Preview: 2 call(s) to f in a.ts would become g. Run again with apply true to write them.",
        ),
      ).toBe(true);
      expect(isAstPreviewText("Rewrote 2 call(s) to g in a.ts.")).toBe(false);
    });
  });

  describe("document and image inspect", () => {
    it("needs a file path to inspect a document", () => {
      expect(validateToolQuery({ action: "doc_inspect", path: "  " })).toEqual({
        ok: false,
        error: "Enter a file path.",
      });
      expect(validateToolQuery({ action: "doc_inspect", path: "deck.pptx" })).toEqual({
        ok: true,
        query: { action: "doc_inspect", path: "deck.pptx" },
      });
    });

    it("needs two image files for an image diff", () => {
      expect(validateToolQuery({ action: "image_diff", path: "a.png", comparePath: "" })).toEqual({
        ok: false,
        error: "Image diff needs two image files (png, jpg, gif, bmp or webp).",
      });
      expect(
        validateToolQuery({ action: "image_diff", path: "a.png", comparePath: "b.JPG" }),
      ).toEqual({
        ok: true,
        query: { action: "image_diff", path: "a.png", comparePath: "b.JPG" },
      });
    });
  });

  it("builds the tool_query message with only the fields its action uses", () => {
    expect(buildToolQueryMessage({ action: "repo_map" })).toEqual({
      type: "tool_query",
      action: "repo_map",
    });
    expect(
      buildToolQueryMessage({
        action: "notebook_edit_cell",
        path: "a.ipynb",
        cellIndex: 1,
        source: "x",
      }),
    ).toEqual({
      type: "tool_query",
      action: "notebook_edit_cell",
      path: "a.ipynb",
      cellIndex: 1,
      source: "x",
    });
  });

  it("marks the actions that write a file, and the ones that ask first", () => {
    expect(isWriteAction("ast_apply")).toBe(true);
    expect(isWriteAction("notebook_edit_cell")).toBe(true);
    expect(isWriteAction("notebook_add_cell")).toBe(true);
    expect(isWriteAction("notebook_delete_cell")).toBe(true);
    expect(isWriteAction("ast_preview")).toBe(false);
    expect(isWriteAction("notebook_read")).toBe(false);
    expect(needsConfirm("notebook_delete_cell")).toBe(true);
    expect(needsConfirm("notebook_edit_cell")).toBe(false);
  });
});
