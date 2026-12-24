import { describe, expect, it } from "vitest";
import { applyEditPairs } from "./pool-edit-match.js";

// Rule R-09 (docs/IRIS_RULES.md): an edit matches the text the model sees, whatever the file's line endings, and the
// file keeps its own endings. Windows checkouts are CRLF; a model writes LF. A mismatch here pushes the model into a
// whole-file rewrite, which is the path that lost updater.rs in the Continuum run.

describe("edits keep the file's line endings", () => {
  it("matches an LF target inside a CRLF file, and writes CRLF back", () => {
    const out = applyEditPairs("a\r\nb\r\nc\r\n", [{ target: "b\nc", replacement: "B\nC" }]);
    expect(out).toMatchObject({ ok: true, text: "a\r\nB\r\nC\r\n" });
  });

  it("matches a CRLF target inside a CRLF file", () => {
    const out = applyEditPairs("a\r\nb\r\n", [{ target: "a\r\nb", replacement: "x\r\ny" }]);
    expect(out).toMatchObject({ ok: true, text: "x\r\ny\r\n" });
  });

  it("keeps an LF file as LF", () => {
    const out = applyEditPairs("a\nb\n", [{ target: "b", replacement: "B" }]);
    expect(out).toMatchObject({ ok: true, text: "a\nB\n" });
  });
});
