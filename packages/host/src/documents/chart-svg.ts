import {
  CHART_FG,
  CHART_GRID,
  CHART_H,
  CHART_MUTED,
  CHART_W,
  chartHeader,
  esc,
  PALETTE,
  svgFrame,
} from "./chart-parts.js";
import { pieSvg } from "./chart-pie.js";
import type { ChartSpec } from "./spec-blocks.js";

const LEFT = 110;
const RIGHT = 50;
const TOP = 140;
const BOTTOM = 110;

/** A round top and step for the value axis, so the gridlines land on tidy numbers. */
export function niceScale(max: number): { top: number; step: number } {
  const raw = (max > 0 ? max : 1) / 5;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? mag * 10;
  return { top: Math.ceil((max > 0 ? max : 1) / step) * step, step };
}

const shortLabel = (label: string) => (label.length > 18 ? `${label.slice(0, 17)}…` : label);

/** One chart as SVG. Bar and line charts share axes; a pie chart uses its first series. */
export function chartSvg(chart: ChartSpec): string {
  return chart.kind === "pie" ? pieSvg(chart) : cartesianSvg(chart);
}

function cartesianSvg(chart: ChartSpec): string {
  const plotW = CHART_W - LEFT - RIGHT;
  const plotH = CHART_H - TOP - BOTTOM;
  const { top: axisTop, step } = niceScale(Math.max(0, ...chart.series.flatMap((s) => s.values)));
  const y = (v: number) => TOP + plotH - (v / axisTop) * plotH;
  const groupW = plotW / chart.labels.length;
  const parts: string[] = [
    chartHeader(
      chart.title,
      chart.series.map((s) => s.name),
    ),
  ];
  const ticks = Math.round(axisTop / step);
  for (let i = 0; i <= ticks; i += 1) {
    const v = i * step;
    parts.push(
      `<line x1="${LEFT}" x2="${CHART_W - RIGHT}" y1="${y(v)}" y2="${y(v)}" stroke="${CHART_GRID}"/>`,
    );
    parts.push(
      `<text x="${LEFT - 12}" y="${y(v) + 7}" text-anchor="end" font-size="20" fill="${CHART_MUTED}">${Number(v.toFixed(2))}</text>`,
    );
  }
  chart.labels.forEach((label, li) => {
    const cx = LEFT + groupW * (li + 0.5);
    parts.push(
      `<text x="${cx}" y="${TOP + plotH + 36}" text-anchor="middle" font-size="20" fill="${CHART_FG}">${esc(shortLabel(label))}</text>`,
    );
  });
  chart.series.forEach((s, si) => {
    const color = PALETTE[si % PALETTE.length];
    if (chart.kind === "line") {
      const pts = s.values
        .slice(0, chart.labels.length)
        .map((v, li) => ({ x: LEFT + groupW * (li + 0.5), y: y(v) }));
      parts.push(
        `<polyline points="${pts.map((p) => `${p.x},${p.y}`).join(" ")}" fill="none" stroke="${color}" stroke-width="4"/>`,
      );
      for (const p of pts) parts.push(`<circle cx="${p.x}" cy="${p.y}" r="6" fill="${color}"/>`);
      return;
    }
    const barW = (groupW * 0.8) / chart.series.length;
    s.values.slice(0, chart.labels.length).forEach((v, li) => {
      const x = LEFT + li * groupW + groupW * 0.1 + si * barW;
      parts.push(
        `<rect x="${x}" y="${y(v)}" width="${barW}" height="${TOP + plotH - y(v)}" fill="${color}"/>`,
      );
    });
  });
  parts.push(
    `<line x1="${LEFT}" x2="${CHART_W - RIGHT}" y1="${TOP + plotH}" y2="${TOP + plotH}" stroke="#475569" stroke-width="2"/>`,
  );
  return svgFrame(parts.join(""));
}
