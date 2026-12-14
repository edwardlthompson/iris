import { describe, expect, it } from "vitest";
import {
  CODE_INTEL_ACTIONS,
  buildQueryMessage,
  fixTitleFromPreview,
  isFixPreview,
  previewKey,
  validateQuery,
} from "../www/code-intel-model.js";

describe("code actions in the code-intelligence model", () => {
  it("includes code_actions among the actions", () => {
    expect(CODE_INTEL_ACTIONS).toContain("code_actions");
  });

  it("asks for the list when no fix number is typed, and takes a whole fix number otherwise", () => {
    expect(
      validateQuery({ action: "code_actions", path: "src/a.ts", line: 1, column: 20, fix: "" }),
    ).toEqual({
      ok: true,
      query: {
        action: "code_actions",
        path: "src/a.ts",
        line: 1,
        column: 20,
        newName: "",
        index: 0,
      },
    });
    const pick = validateQuery({
      action: "code_actions",
      path: "src/a.ts",
      line: 1,
      column: 20,
      fix: " 2 ",
    });
    expect(pick.ok && pick.query.index).toBe(2);
  });

  it("refuses a fix number that is zero, negative, a fraction or a word", () => {
    for (const fix of ["0", "-1", "1.5", "two"]) {
      expect(
        validateQuery({ action: "code_actions", path: "a.ts", line: 1, column: 1, fix }),
      ).toEqual({
        ok: false,
        error: "Enter the fix number from the list.",
      });
    }
  });

  it("builds the list request with index 0 and no title, and sends the title only with an apply", () => {
    const list = {
      action: "code_actions",
      path: "a.ts",
      line: 3,
      column: 4,
      newName: "",
      index: 0,
    };
    expect(buildQueryMessage(list)).toEqual({
      type: "lsp_query",
      action: "code_actions",
      path: "a.ts",
      line: 3,
      column: 4,
      apply: false,
      index: 0,
    });
    const pick = { ...list, index: 2 };
    expect(buildQueryMessage(pick, { apply: true, expect: 'Add import from "./util"' })).toEqual({
      type: "lsp_query",
      action: "code_actions",
      path: "a.ts",
      line: 3,
      column: 4,
      apply: true,
      index: 2,
      expect: 'Add import from "./util"',
    });
    expect(buildQueryMessage(pick)).not.toHaveProperty("expect");
  });

  it("keys a preview by its fix number too, so Apply needs the same fix that was previewed", () => {
    const q = { action: "code_actions", path: "a.ts", line: 1, column: 1, newName: "", index: 1 };
    expect(previewKey({ ...q })).toBe(previewKey(q));
    expect(previewKey({ ...q, index: 2 })).not.toBe(previewKey(q));
  });

  it("recognises a fix preview, and reads the title from it", () => {
    const preview = 'Would apply fix 1: Add import from "./util"\nsrc/main.ts ×1 (1 edit(s))';
    expect(isFixPreview(preview)).toBe(true);
    expect(isFixPreview("Applied fix 1: Add import from ...")).toBe(false);
    expect(fixTitleFromPreview(preview)).toBe('Add import from "./util"');
    expect(fixTitleFromPreview("Code actions at a.ts:1:1 (0):")).toBe("");
  });
});
