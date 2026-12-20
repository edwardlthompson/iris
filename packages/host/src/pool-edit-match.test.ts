import { describe, expect, it } from "vitest";
import { applyEditPairs, silentRemovals } from "./pool-edit-match.js";

describe("applyEditPairs", () => {
  it("replaces one exact unique match", () => {
    expect(applyEditPairs("a\nb\nc\n", [{ target: "b", replacement: "B" }])).toEqual({
      ok: true,
      text: "a\nB\nc\n",
      replacements: 1,
    });
  });

  it("matches an LF target against a CRLF file and keeps CRLF on write", () => {
    expect(
      applyEditPairs("one\r\ntwo\r\nthree\r\n", [{ target: "one\ntwo", replacement: "1\n2" }]),
    ).toEqual({ ok: true, text: "1\r\n2\r\nthree\r\n", replacements: 1 });
  });

  it("matches a single line that differs only in whitespace, and keeps the file's indentation", () => {
    const r = applyEditPairs("  if (x) {\n    run();\n  }\n", [
      { target: "if (x) {  ", replacement: "if (y) {" },
    ]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.text).toBe("  if (y) {\n    run();\n  }\n");
  });

  it("refuses a target that matches more than once and changes nothing", () => {
    const r = applyEditPairs("}\n}\n}\n", [{ target: "}", replacement: "end" }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/3 places/);
  });

  it("reports a missing target as not found", () => {
    const r = applyEditPairs("alpha\nbeta\n", [{ target: "gamma", replacement: "x" }]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/not found/);
  });

  it("applies several pairs in order, each to the result of the one before", () => {
    expect(
      applyEditPairs("x = 1\ny = x\n", [
        { target: "x = 1", replacement: "x = 2" },
        { target: "y = x", replacement: "y = x + 1" },
      ]),
    ).toEqual({ ok: true, text: "x = 2\ny = x + 1\n", replacements: 2 });
  });

  it("refuses an empty target", () => {
    expect(applyEditPairs("abc", [{ target: "", replacement: "x" }]).ok).toBe(false);
  });
});

describe("silentRemovals", () => {
  it("names identifiers the edit removes and does not put back (the 10I LAN save loss)", () => {
    const old = '        lanHub.configure(pass)\n        status = "LAN saved"';
    const next = '        status = "LAN saved"';
    expect(silentRemovals(old, next)).toEqual(expect.arrayContaining(["lanHub", "configure"]));
  });

  it("is empty when the replacement keeps every identifier", () => {
    expect(silentRemovals("val total = count", "val total = count + 0")).toEqual([]);
  });
});
