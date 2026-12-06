import type { DocumentSpec } from "./spec.js";

/** Renders a checked spec to file bytes. Each format's library loads only when that format is asked for. */
export async function renderDocument(spec: DocumentSpec): Promise<Buffer> {
  switch (spec.kind) {
    case "xlsx":
      return (await import("./render-xlsx.js")).renderXlsx(spec);
    case "docx":
      return (await import("./render-docx.js")).renderDocx(spec);
    case "pptx":
      return (await import("./render-pptx.js")).renderPptx(spec);
    case "pdf":
      return (await import("./render-pdf.js")).renderPdf(spec);
    case "html":
      return Buffer.from((await import("./render-html.js")).renderHtml(spec), "utf8");
    case "csv":
    case "md":
    case "txt":
      return Buffer.from((await import("./render-text.js")).renderText(spec), "utf8");
  }
}
