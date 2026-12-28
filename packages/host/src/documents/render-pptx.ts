import PptxModule from "pptxgenjs";
import { chartSvg } from "./chart-svg.js";
import { slidesFor } from "./flatten.js";
import { svgToPng } from "./raster.js";
import type { Block } from "./spec-blocks.js";
import type { DocumentSpec } from "./spec.js";

// pptxgenjs exports its class as the default export, but its types load as CommonJS here, so the class is cast once.
const PptxGenJS = PptxModule as unknown as typeof import("pptxgenjs").default;
type Slide = ReturnType<InstanceType<typeof PptxGenJS>["addSlide"]>;

const CONTENT_W = 12.1;
const SLIDE_BOTTOM = 6.8;
const MAX_TABLE_ROWS = 12;

/** A 16:9 deck: a cover, then one slide per heading. Charts are placed as PNG pictures. */
export async function renderPptx(spec: DocumentSpec): Promise<Buffer> {
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";
  pres.title = spec.title;
  pres.author = "Iris";
  const cover = pres.addSlide();
  cover.background = { color: "0B1020" };
  cover.addText(spec.title, {
    x: 0.8,
    y: 2.8,
    w: CONTENT_W,
    h: 1.4,
    fontSize: 40,
    bold: true,
    color: "E7EEFC",
  });
  for (const s of slidesFor(spec)) {
    const slide = pres.addSlide();
    slide.background = { color: "0B1020" };
    slide.addText(s.title, {
      x: 0.6,
      y: 0.35,
      w: CONTENT_W,
      h: 0.9,
      fontSize: 28,
      bold: true,
      color: "E7EEFC",
    });
    let y = 1.45;
    for (const b of s.blocks ?? []) y = await placeBlock(slide, b, y);
  }
  const out = await pres.write({ outputType: "nodebuffer" });
  return Buffer.from(out as Uint8Array);
}

async function placeBlock(slide: Slide, b: Block, y: number): Promise<number> {
  if (y > SLIDE_BOTTOM) return y;
  switch (b.type) {
    case "heading":
      slide.addText(b.text, {
        x: 0.6,
        y,
        w: CONTENT_W,
        h: 0.5,
        fontSize: 20,
        bold: true,
        color: "E7EEFC",
      });
      return y + 0.6;
    case "paragraph": {
      const h = Math.min(2.5, 0.4 + Math.ceil(b.text.length / 110) * 0.35);
      slide.addText(b.text, {
        x: 0.6,
        y,
        w: CONTENT_W,
        h,
        fontSize: 18,
        valign: "top",
        color: "CBD5E1",
      });
      return y + h + 0.1;
    }
    case "bullets": {
      const h = b.items.length * 0.45 + 0.2;
      slide.addText(
        b.items.map((text) => ({ text, options: { bullet: true, breakLine: true } })),
        { x: 0.6, y, w: CONTENT_W, h, fontSize: 18, valign: "top", color: "CBD5E1" },
      );
      return y + h;
    }
    case "table": {
      const shown = b.rows.slice(0, MAX_TABLE_ROWS);
      const head = b.columns.map((text) => ({
        text,
        options: { bold: true, color: "E7EEFC", fill: { color: "15203B" } },
      }));
      const body = shown.map((r) =>
        r.map((v) => ({
          text: v == null ? "" : String(v),
          options: { color: "CBD5E1", fill: { color: "11182C" } },
        })),
      );
      const rows = b.columns.length ? [head, ...body] : body;
      slide.addTable(rows, {
        x: 0.6,
        y,
        w: CONTENT_W,
        fontSize: 14,
        border: { type: "solid", pt: 0.5, color: "24314F" },
      });
      return y + rows.length * 0.42 + 0.2;
    }
    case "chart": {
      const png = await svgToPng(chartSvg(b.chart), 1600);
      const w = 8.6;
      const h = (w * 700) / 1200;
      slide.addImage({ data: `image/png;base64,${png.toString("base64")}`, x: 0.6, y, w, h });
      return y + h + 0.2;
    }
  }
}
