import { describe, expect, it } from "vitest";
import { CODE_INTEL_ACTIONS, buildQueryMessage, validateQuery } from "../www/code-intel-model.js";

describe("code-intelligence model: find references", () => {
  it("includes find_references among the actions", () => {
    expect(CODE_INTEL_ACTIONS).toContain("find_references");
  });

  it("checks a references query without a new name or a fix number", () => {
    const r = validateQuery({
      action: "find_references",
      path: "src/a.ts",
      line: "2",
      column: "5",
      newName: "ignored",
      fix: "3",
    });
    expect(r).toEqual({
      ok: true,
      query: { action: "find_references", path: "src/a.ts", line: 2, column: 5, newName: "" },
    });
  });

  it("asks for a file path first", () => {
    expect(validateQuery({ action: "find_references", path: " ", line: 1, column: 1 })).toEqual({
      ok: false,
      error: "Enter a file path inside the repo.",
    });
  });

  it("builds a preview-only lsp_query message", () => {
    const { query } = validateQuery({
      action: "find_references",
      path: "src/a.ts",
      line: 2,
      column: 5,
    });
    expect(buildQueryMessage(query)).toEqual({
      type: "lsp_query",
      action: "find_references",
      path: "src/a.ts",
      line: 2,
      column: 5,
      apply: false,
    });
  });
});
