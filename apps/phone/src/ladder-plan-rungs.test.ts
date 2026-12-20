import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const page = readFileSync(join(www, "ladder-plan-view.js"), "utf8");
const css = readFileSync(join(www, "css", "ux-elements.css"), "utf8");

describe("the Routing ladder page's rung types", () => {
  it("picks the rung type from a dropdown, not a row of chips that stacks on a phone", () => {
    expect(page).toContain('<select id="lpRungType"');
    expect(page).not.toContain('class="lpChip"');
    expect(page).not.toContain("lpChips");
    expect(css).not.toContain(".lpChip");
  });

  it("marks the chosen rung type as selected, so a redraw keeps it", () => {
    expect(page).toMatch(
      /<option value="\$\{esc\(b\.key\)\}"\$\{b\.key === chosen\.key \? " selected" : ""\}>/,
    );
  });

  it("repaints the page from the dropdown, and keeps focus on it", () => {
    expect(page).toMatch(/lpRungType[\s\S]{0,260}selectedRungCategory = box\.value/);
    expect(page).toMatch(/lpRungType[\s\S]{0,320}focus\?\.\(\)/);
  });
});
