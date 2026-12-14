import { describe, expect, it } from "vitest";
import {
  buildQueryMessage,
  isRenamePreview,
  previewKey,
  validateQuery,
} from "../www/code-intel-model.js";

describe("code intelligence query model", () => {
  it("accepts a hover with a trimmed path and a 1-based position", () => {
    const r = validateQuery({ action: "hover", path: " src/app.ts ", line: "2", column: "22" });
    expect(r).toEqual({
      ok: true,
      query: { action: "hover", path: "src/app.ts", line: 2, column: 22, newName: "" },
    });
  });

  it("refuses a missing path, a position below 1, a fraction, and an unknown action", () => {
    expect(validateQuery({ action: "hover", path: "  ", line: 1, column: 1 }).ok).toBe(false);
    expect(validateQuery({ action: "hover", path: "a.ts", line: 0, column: 1 }).ok).toBe(false);
    expect(validateQuery({ action: "hover", path: "a.ts", line: 1.5, column: 1 }).ok).toBe(false);
    expect(validateQuery({ action: "hover", path: "a.ts", line: "", column: 1 }).ok).toBe(false);
    expect(validateQuery({ action: "fly", path: "a.ts", line: 1, column: 1 }).ok).toBe(false);
  });

  it("requires a valid identifier for a rename, and keeps a name only for a rename", () => {
    expect(
      validateQuery({ action: "rename_symbol", path: "a.ts", line: 1, column: 1, newName: "1 bad" })
        .ok,
    ).toBe(false);
    const ok = validateQuery({
      action: "rename_symbol",
      path: "a.ts",
      line: 1,
      column: 1,
      newName: " helloUser ",
    });
    expect(ok).toEqual({
      ok: true,
      query: { action: "rename_symbol", path: "a.ts", line: 1, column: 1, newName: "helloUser" },
    });
    const hover = validateQuery({
      action: "hover",
      path: "a.ts",
      line: 1,
      column: 1,
      newName: "x",
    });
    expect(hover.ok && hover.query.newName).toBe("");
  });

  it("builds the lsp_query message and sends apply: true only when asked", () => {
    const q = { action: "rename_symbol", path: "a.ts", line: 3, column: 4, newName: "x1" };
    expect(buildQueryMessage(q)).toEqual({
      type: "lsp_query",
      action: "rename_symbol",
      path: "a.ts",
      line: 3,
      column: 4,
      newName: "x1",
      apply: false,
    });
    expect(buildQueryMessage(q, { apply: true }).apply).toBe(true);
    const hover = { action: "hover", path: "a.ts", line: 3, column: 4, newName: "" };
    expect(buildQueryMessage(hover)).not.toHaveProperty("newName");
  });

  it("keys a preview by its whole query, so Apply is offered only for that same rename", () => {
    const q = { action: "rename_symbol", path: "a.ts", line: 1, column: 1, newName: "helloUser" };
    expect(previewKey({ ...q })).toBe(previewKey(q));
    expect(previewKey({ ...q, newName: "other" })).not.toBe(previewKey(q));
    expect(previewKey({ ...q, line: 2 })).not.toBe(previewKey(q));
  });

  it("recognises a rename preview and tells it apart from an applied rename", () => {
    expect(
      isRenamePreview("Would rename to helloUser across 2 file(s) (3 occurrence(s)):\nsrc/a.ts ×2"),
    ).toBe(true);
    expect(isRenamePreview("Renamed symbol to helloUser across 1 file(s) (1 occurrence(s)).")).toBe(
      false,
    );
    expect(isRenamePreview(undefined)).toBe(false);
  });
});
