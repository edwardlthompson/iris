import {
  CHART_BG,
  CHART_FG,
  CHART_MUTED,
  chartHeader,
  esc,
  PALETTE,
  svgFrame,
} from "./chart-parts.js";
import type { ChartSpec } from "./spec-blocks.js";

const CX = 380;
const CY = 410;
const R = 250;

/** A pie chart of the first series. Each slice is labelled in the legend with its share of the total. */
export function pieSvg(chart: ChartSpec): string {
  const values = chart.series[0]?.values ?? [];
  const total = values.reduce((sum, v) => sum + v, 0);
  const parts: string[] = [chartHeader(chart.title, [])];
  if (total <= 0) {
    parts.push(
      `<text x="${CX}" y="${CY}" text-anchor="middle" font-size="32" fill="${CHART_MUTED}">No data</text>`,
    );
    return svgFrame(parts.join(""));
  }
  let angle = -Math.PI / 2;
  values.forEach((v, i) => {
    const color = PALETTE[i % PALETTE.length];
    if (v >= total) {
      parts.push(`<circle cx="${CX}" cy="${CY}" r="${R}" fill="${color}"/>`);
    } else if (v > 0) {
      const next = angle + (v / total) * Math.PI * 2;
      const large = next - angle > Math.PI ? 1 : 0;
      const [x0, y0] = [CX + R * Math.cos(angle), CY + R * Math.sin(angle)];
      const [x1, y1] = [CX + R * Math.cos(next), CY + R * Math.sin(next)];
      parts.push(
        `<path d="M${CX} ${CY} L${x0} ${y0} A${R} ${R} 0 ${large} 1 ${x1} ${y1} Z" fill="${color}" stroke="${CHART_BG}" stroke-width="2"/>`,
      );
      angle = next;
    }
    const share = Math.round((v / total) * 1000) / 10;
    const row = 200 + i * 56;
    parts.push(`<rect x="720" y="${row - 18}" width="22" height="22" fill="${color}"/>`);
    parts.push(
      `<text x="756" y="${row}" font-size="24" fill="${CHART_FG}">${esc(chart.labels[i] ?? "")}: ${share}%</text>`,
    );
  });
  return svgFrame(parts.join(""));
}
