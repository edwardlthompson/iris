/** Rasterizes an SVG to a dark-blue Iris-themed PNG by default. resvg loads only when a chart is actually drawn. */
export async function svgToPng(svg: string, width = 1200, background = "#0b1020"): Promise<Buffer> {
  const { Resvg } = await import("@resvg/resvg-js");
  const png = new Resvg(svg, { fitTo: { mode: "width", value: width }, background })
    .render()
    .asPng();
  return Buffer.from(png);
}
