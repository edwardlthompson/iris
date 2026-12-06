import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { renderDocument } from "./render.js";
import { parseDocumentSpec, type DocumentSpec } from "./spec.js";

function specOf(input: unknown): DocumentSpec {
  const r = parseDocumentSpec(input);
  if (!r.ok) throw new Error(r.error);
  return r.spec;
}

const CHART = {
  kind: "bar",
  title: "Units",
  labels: ["Apples"],
  series: [{ name: "Units", values: [3] }],
};

async function entries(bytes: Buffer): Promise<{ zip: JSZip; names: string[] }> {
  const zip = await JSZip.loadAsync(bytes);
  return { zip, names: Object.keys(zip.files) };
}

async function text(zip: JSZip, path: string): Promise<string> {
  return (await zip.file(path)?.async("string")) ?? "";
}

// The first render loads each office library, which can pass the 5s default on a loaded machine.
describe("document renderers", { timeout: 30_000 }, () => {
  it("writes a spreadsheet with a sheet per table and each chart as a picture", async () => {
    const bytes = await renderDocument(
      specOf({
        kind: "xlsx",
        title: "Sales",
        sheets: [
          { name: "Q1", columns: ["Item", "Units"], rows: [["Apples", 3]], charts: [CHART] },
        ],
      }),
    );
    const { zip, names } = await entries(bytes);
    expect(await text(zip, "xl/workbook.xml")).toContain('name="Q1"');
    expect(await text(zip, "xl/sharedStrings.xml")).toContain("Apples");
    expect(names.some((n) => n.startsWith("xl/media/"))).toBe(true);
  });

  it("writes a Word document with the title, headings and an embedded chart", async () => {
    const bytes = await renderDocument(
      specOf({
        kind: "docx",
        title: "Board Note",
        blocks: [
          { type: "heading", text: "Budget", level: 1 },
          { type: "bullets", items: ["Rent is fixed"] },
          { type: "chart", chart: CHART },
        ],
      }),
    );
    const { zip, names } = await entries(bytes);
    const body = await text(zip, "word/document.xml");
    expect(body).toContain("Board Note");
    expect(body).toContain("Budget");
    expect(names.some((n) => n.startsWith("word/media/"))).toBe(true);
  });

  it("writes a slide deck with a cover, one slide per heading, and charts as pictures", async () => {
    const bytes = await renderDocument(
      specOf({
        kind: "pptx",
        title: "Q1 Review",
        blocks: [
          { type: "heading", text: "Revenue", level: 1 },
          { type: "chart", chart: CHART },
        ],
      }),
    );
    const { zip, names } = await entries(bytes);
    expect(await text(zip, "ppt/slides/slide2.xml")).toContain("Revenue");
    expect(names.some((n) => n.startsWith("ppt/media/"))).toBe(true);
  });

  it("writes a PDF with the PDF header and trailer", async () => {
    const bytes = await renderDocument(
      specOf({
        kind: "pdf",
        title: "Summary",
        blocks: [
          { type: "paragraph", text: "Everything is on track." },
          { type: "table", columns: ["Item", "Units"], rows: [["Apples", 3]] },
          { type: "chart", chart: CHART },
        ],
      }),
    );
    expect(bytes.subarray(0, 5).toString("latin1")).toBe("%PDF-");
    expect(bytes.toString("latin1")).toContain("%%EOF");
  });

  it("writes CSV from the first table, and keeps a leading = from becoming a formula", async () => {
    const bytes = await renderDocument(
      specOf({
        kind: "csv",
        title: "Items",
        sheets: [
          {
            name: "S",
            columns: ["Item", "Note"],
            rows: [
              ["Apples", "=HYPERLINK(1)"],
              ["Pears, green", 'say "hi"'],
            ],
          },
        ],
      }),
    );
    expect(bytes.toString("utf8")).toBe(
      'Item,Note\nApples,\'=HYPERLINK(1)\n"Pears, green","say ""hi"""\n',
    );
  });

  it("writes Markdown with a table, and escapes pipes inside cells", async () => {
    const bytes = await renderDocument(
      specOf({
        kind: "md",
        title: "Notes",
        blocks: [
          { type: "heading", text: "Costs", level: 1 },
          { type: "table", columns: ["Item", "Cost"], rows: [["a|b", 2]] },
        ],
      }),
    );
    const md = bytes.toString("utf8");
    expect(md).toContain("# Notes");
    expect(md).toContain("## Costs");
    expect(md).toContain("| Item | Cost |");
    expect(md).toContain("a\\|b");
  });

  it("writes plain text with a title underline", async () => {
    const bytes = await renderDocument(
      specOf({ kind: "txt", title: "Hello", blocks: [{ type: "paragraph", text: "Hi." }] }),
    );
    expect(bytes.toString("utf8")).toBe("Hello\n=====\n\nHi.\n");
  });

  it("writes a standalone HTML page with a table and an inline chart", async () => {
    const bytes = await renderDocument(
      specOf({
        kind: "html",
        title: "Page <One>",
        blocks: [
          { type: "table", columns: ["Item"], rows: [["Apples"]] },
          { type: "chart", chart: CHART },
        ],
      }),
    );
    const html = bytes.toString("utf8");
    expect(html).toContain("<title>Page &lt;One&gt;</title>");
    expect(html).toContain("<table>");
    expect(html).toContain("<svg");
    expect(html).not.toContain("<script");
  });
});
