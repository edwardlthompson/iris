import { describe, expect, it } from "vitest";
import { flowBlocks, sheetsFor, slidesFor } from "./flatten.js";
import { parseDocumentSpec, type DocumentSpec } from "./spec.js";

function specOf(input: unknown): DocumentSpec {
  const r = parseDocumentSpec(input);
  if (!r.ok) throw new Error(r.error);
  return r.spec;
}

const CHART = { labels: ["A"], series: [{ name: "s", values: [1] }] };

describe("document spec", () => {
  it("accepts a sheet with a chart", () => {
    const r = parseDocumentSpec({
      kind: "xlsx",
      title: "Sales",
      sheets: [{ name: "Q1", columns: ["Item", "Units"], rows: [["Apples", 3]], charts: [CHART] }],
    });
    expect(r.ok).toBe(true);
  });

  it("names the field that is wrong, so the model can fix it", () => {
    const r = parseDocumentSpec({ kind: "exe", title: "x" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("kind");
  });

  it("refuses negative chart values, which a bar or slice cannot show", () => {
    const r = parseDocumentSpec({
      kind: "docx",
      title: "x",
      blocks: [{ type: "chart", chart: { labels: ["A"], series: [{ name: "s", values: [-1] }] } }],
    });
    expect(r.ok).toBe(false);
  });

  it("caps the table size so one file cannot exhaust memory", () => {
    const rows = Array.from({ length: 501 }, () => [1]);
    const r = parseDocumentSpec({
      kind: "csv",
      title: "x",
      blocks: [{ type: "table", columns: ["n"], rows }],
    });
    expect(r.ok).toBe(false);
  });

  it("needs a title", () => {
    expect(parseDocumentSpec({ kind: "md", title: "" }).ok).toBe(false);
  });
});

describe("document layout", () => {
  it("gives each table a sheet named after the heading above it, with the text on a Notes sheet", () => {
    const spec = specOf({
      kind: "xlsx",
      title: "Report",
      blocks: [
        { type: "heading", text: "Costs" },
        { type: "paragraph", text: "Q1 notes" },
        { type: "table", columns: ["A", "B"], rows: [[1, 2]] },
        { type: "chart", chart: CHART },
      ],
    });
    const sheets = sheetsFor(spec);
    expect(sheets.map((s) => s.name)).toEqual(["Notes", "Costs"]);
    expect(sheets[1]?.charts).toHaveLength(1);
  });

  it("names an unnamed table, and keeps sheet names unique and Excel-safe", () => {
    const spec = specOf({
      kind: "xlsx",
      title: "Report",
      blocks: [
        { type: "table", columns: ["A"], rows: [[1]] },
        { type: "table", columns: ["A"], rows: [[2]] },
        { type: "heading", text: "a/b:c*?" },
        { type: "table", columns: ["A"], rows: [[3]] },
      ],
    });
    const names = sheetsFor(spec).map((s) => s.name);
    // The heading also goes on the Notes sheet, which comes first.
    expect(names).toEqual(["Notes", "Table 1", "Table 2", "a b c"]);
  });

  it("splits a deck at each level one or two heading", () => {
    const spec = specOf({
      kind: "pptx",
      title: "Plan",
      blocks: [
        { type: "paragraph", text: "Intro" },
        { type: "heading", text: "Budget", level: 1 },
        { type: "bullets", items: ["one"] },
        { type: "heading", text: "Detail", level: 3 },
        { type: "paragraph", text: "kept on the Budget slide" },
      ],
    });
    const slides = slidesFor(spec);
    expect(slides.map((s) => s.title)).toEqual(["Plan", "Budget"]);
    expect(slides[1]?.blocks).toHaveLength(3);
  });

  it("flows a spreadsheet into headings, tables and charts for the text formats", () => {
    const spec = specOf({
      kind: "md",
      title: "Report",
      sheets: [{ name: "Q1", columns: ["x"], rows: [[1]], charts: [CHART] }],
    });
    expect(flowBlocks(spec).map((b) => b.type)).toEqual(["heading", "table", "chart"]);
  });
});
