/** Rasterizes an SVG to a white-background PNG. resvg loads only when a chart is actually drawn. */
export async function svgToPng(svg: string, width = 1200): Promise<Buffer> {
  const { Resvg } = await import("@resvg/resvg-js");
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width }, background: "#ffffff" })
    .render()
    .asPng();
  return Buffer.from(png);
}
