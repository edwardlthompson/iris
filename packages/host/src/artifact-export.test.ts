import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import JSZip from "jszip";
import { afterEach, describe, expect, it } from "vitest";
import {
  exportReplyArtifact,
  extractChartTableRows,
  extractSvgFromContent,
} from "./artifact-export.js";

const origIrisHome = process.env.IRIS_HOME;
let tempDir = "";

function useTempIrisHome(): void {
  tempDir = mkdtempSync(join(tmpdir(), "iris-export-"));
  process.env.IRIS_HOME = tempDir;
}

afterEach(() => {
  if (origIrisHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = origIrisHome;
  if (tempDir) {
    rmSync(tempDir, { recursive: true, force: true });
    tempDir = "";
  }
});

const SAMPLE_SVG = `<svg viewBox="0 0 400 180" xmlns="http://www.w3.org/2000/svg">
  <rect width="400" height="180" fill="#fafafa"/>
  <rect x="120" y="30" width="200" height="24" fill="#c0392b"/>
  <text x="110" y="47" text-anchor="end" fill="#111">Manufacturing</text>
  <text x="328" y="47" fill="#111">44.2%</text>
  <rect x="120" y="70" width="80" height="24" fill="#2980b9"/>
  <text x="110" y="87" text-anchor="end" fill="#111">Services</text>
  <text x="208" y="87" fill="#111">16.9%</text>
</svg>`;

const SAMPLE_REPLY = `Puerto Rico FY 2024 GDP breakdown:\n\n${SAMPLE_SVG}\n\n- **Rum & beverages**\n- **Electronics**`;

describe("artifact-export chart/table exports", { timeout: 30_000 }, () => {
  it("extracts inline SVG and chart label/value rows cleanly", () => {
    expect(extractSvgFromContent(SAMPLE_REPLY)).toContain("<svg");
    const chartRows = extractChartTableRows(SAMPLE_REPLY, SAMPLE_SVG);
    expect(chartRows?.rows).toEqual([
      ["Manufacturing", "44.2%"],
      ["Services", "16.9%"],
    ]);
  });

  it("exports an inline SVG chart to SVG, PNG, PDF, PPTX (embedded image), XLSX (data + image), and CSV", async () => {
    useTempIrisHome();

    const svgOut = await exportReplyArtifact({
      format: "svg",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(svgOut.ok).toBe(true);
    expect(Buffer.from(svgOut.dataBase64, "base64").toString("utf8")).toContain("<svg");

    const pngOut = await exportReplyArtifact({
      format: "png",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(pngOut.ok).toBe(true);
    const pngBuf = Buffer.from(pngOut.dataBase64, "base64");
    expect(pngBuf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");

    const pdfOut = await exportReplyArtifact({
      format: "pdf",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(pdfOut.ok).toBe(true);
    const pdfBuf = Buffer.from(pdfOut.dataBase64, "base64");
    expect(pdfBuf.subarray(0, 5).toString("latin1")).toBe("%PDF-");

    const pptxOut = await exportReplyArtifact({
      format: "pptx",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(pptxOut.ok).toBe(true);
    const pptxZip = await JSZip.loadAsync(Buffer.from(pptxOut.dataBase64, "base64"));
    expect(Object.keys(pptxZip.files).some((n) => n.startsWith("ppt/media/"))).toBe(true);

    const xlsxOut = await exportReplyArtifact({
      format: "xlsx",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(xlsxOut.ok).toBe(true);
    const xlsxZip = await JSZip.loadAsync(Buffer.from(xlsxOut.dataBase64, "base64"));
    expect(Object.keys(xlsxZip.files).some((n) => n.startsWith("xl/media/"))).toBe(true);
    expect(await xlsxZip.file("xl/sharedStrings.xml")?.async("string")).toContain("Manufacturing");

    const csvOut = await exportReplyArtifact({
      format: "csv",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(csvOut.ok).toBe(true);
    const csvText = Buffer.from(csvOut.dataBase64, "base64").toString("utf8");
    expect(csvText).toContain('"Manufacturing","44.2%"');

    const docxOut = await exportReplyArtifact({
      format: "docx",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(docxOut.ok).toBe(true);
    const docxZip = await JSZip.loadAsync(Buffer.from(docxOut.dataBase64, "base64"));
    expect(Object.keys(docxZip.files)).toContain("word/document.xml");

    const htmlOut = await exportReplyArtifact({
      format: "html",
      title: "PR GDP",
      content: SAMPLE_REPLY,
    });
    expect(htmlOut.ok).toBe(true);
    const htmlText = Buffer.from(htmlOut.dataBase64, "base64").toString("utf8");
    expect(htmlText).toContain("<svg");
    expect(htmlText).toContain("background:#0b1020");
    expect(htmlText).toContain("color:#e7eefc");
  });

  it("adds a dark-blue Iris backdrop when exporting a transparent-background light-text SVG to PNG", async () => {
    useTempIrisHome();
    const transparentSvg = `<svg viewBox="0 0 200 80" xmlns="http://www.w3.org/2000/svg"><text x="10" y="40" fill="#e7eefc">Light text</text></svg>`;
    const svgOut = await exportReplyArtifact({
      format: "svg",
      title: "Dark Check",
      content: transparentSvg,
    });
    expect(svgOut.ok).toBe(true);
    const savedSvg = Buffer.from(svgOut.dataBase64, "base64").toString("utf8");
    expect(savedSvg).toContain('fill="#0b1020"');
    const pngOut = await exportReplyArtifact({
      format: "png",
      title: "Dark Check",
      content: transparentSvg,
    });
    expect(pngOut.ok).toBe(true);
    expect(Buffer.from(pngOut.dataBase64, "base64").subarray(0, 8).toString("hex")).toBe(
      "89504e470d0a1a0a",
    );
  });
});
