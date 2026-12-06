import { describe, expect, it } from "vitest";
import { chartSvg, niceScale } from "./chart-svg.js";
import { PALETTE } from "./chart-parts.js";
import type { ChartSpec } from "./spec-blocks.js";

const count = (svg: string, token: string) => svg.split(token).length - 1;

describe("charts", () => {
  it("rounds the value axis to tidy steps", () => {
    expect(niceScale(87)).toEqual({ top: 100, step: 20 });
    expect(niceScale(0).top).toBeCloseTo(1);
  });

  it("draws one bar per value, after the background and the legend swatch", () => {
    const chart: ChartSpec = {
      kind: "bar",
      title: "Sales",
      labels: ["Apples", "Pears"],
      series: [{ name: "Units", values: [2, 4] }],
    };
    const svg = chartSvg(chart);
    expect(count(svg, "<rect")).toBe(4); // background, legend swatch, two bars
    expect(svg).toContain(`fill="${PALETTE[0]}"`);
    expect(svg).toContain("Sales");
    expect(svg).toContain("Apples");
  });

  it("draws a line chart as one polyline with a point per value", () => {
    const svg = chartSvg({
      kind: "line",
      labels: ["Mon", "Tue", "Wed"],
      series: [{ name: "Temp", values: [3, 5, 4] }],
    });
    expect(count(svg, "<polyline")).toBe(1);
    expect(count(svg, "<circle")).toBe(3);
  });

  it("draws a pie with a slice per value and a percentage in the legend", () => {
    const svg = chartSvg({
      kind: "pie",
      labels: ["Yes", "No"],
      series: [{ name: "Votes", values: [1, 3] }],
    });
    expect(count(svg, "<path")).toBe(2);
    expect(svg).toContain("Yes: 25%");
    expect(svg).toContain("No: 75%");
  });

  it("says so when a pie has nothing to show", () => {
    const svg = chartSvg({ kind: "pie", labels: ["A"], series: [{ name: "s", values: [0] }] });
    expect(svg).toContain("No data");
  });

  it("escapes labels, so a label cannot inject markup", () => {
    const svg = chartSvg({
      kind: "bar",
      labels: ["<b>x</b>"],
      series: [{ name: "s", values: [1] }],
    });
    expect(svg).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(svg).not.toContain("<b>x</b>");
  });
});
