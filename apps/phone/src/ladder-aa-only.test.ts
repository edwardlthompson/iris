import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const read = (file: string) => readFileSync(resolve(here, "../www", file), "utf8");

// The ladder is AA only. CursorBench may appear as a labelled reference, but it never sets the default chart, the
// starting rows, or the model order.
describe("model ladder uses the Artificial Analysis ladder, not CursorBench", () => {
  const chart = read("ladder-view.js");

  it("starts the chart empty, so no CursorBench rows show before the AA ladder loads", () => {
    expect(chart).toContain("let cards = [];");
    expect(chart).not.toMatch(/let cards = baseCards;/);
  });

  it("opens on the AA coding ladder even when a CursorBench category was saved", () => {
    expect(chart).toContain('savedPrefs.category !== "cursorbench"');
    expect(chart).toContain('"aa_coding_agent"');
  });

  it("labels CursorBench as a reference in the category list", () => {
    expect(chart).toContain('["cursorbench", "CursorBench 4.0 (reference only)"]');
  });

  it("shows a loading note, not CursorBench rows, while the AA ladder loads", () => {
    expect(chart).toContain("Loading the Artificial Analysis ladder");
  });

  it("keeps CursorBench scores out of the phone's fallback Grok list", () => {
    const tools = read("tools-ui.js");
    const start = tools.indexOf("export const GROK_MODELS");
    const end = tools.indexOf("];", start);
    const list = tools.slice(start, end);
    expect(list).not.toMatch(/score:/);
    expect(list).not.toMatch(/rank:/);
  });

  it("states the preset price bands the way the AA chart draws them", () => {
    const tools = read("tools-ui.js");
    expect(tools).toContain("Under $1.50 per M output tokens (AA)");
    expect(tools).toContain("$5.00 and up per M output tokens (AA)");
    expect(tools).not.toContain("Through $1.58");
  });
});
