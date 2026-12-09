import { describe, expect, it } from "vitest";
import { botSkillsFieldHtml, readSkillChoices } from "../www/bots-tab-form.js";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const skills = [
  { name: "repo-map", description: "Map the repo" },
  { name: "csv-export", description: "Write CSV files" },
];

describe("botSkillsFieldHtml", () => {
  it("renders nothing when there are no skills", () => {
    expect(botSkillsFieldHtml([], ["repo-map"])).toBe("");
  });

  it("offers a Select all switch above one chip per skill", () => {
    const html = botSkillsFieldHtml(skills, []);
    expect(html).toContain('id="btSkillsAll"');
    expect(html).toContain("Select all");
    expect(html.match(/data-bt-skill="/g)).toHaveLength(2);
  });

  it("ticks only the skills the bot already has", () => {
    const html = botSkillsFieldHtml(skills, ["csv-export"]);
    expect(html).toMatch(/data-bt-skill="csv-export" checked/);
    expect(html).not.toMatch(/data-bt-skill="repo-map" checked/);
    expect(html).not.toMatch(/id="btSkillsAll" checked/);
  });

  it("ticks Select all when every skill is on", () => {
    const html = botSkillsFieldHtml(skills, ["repo-map", "csv-export"]);
    expect(html).toMatch(/id="btSkillsAll" checked/);
  });

  it("keeps the skill name as the chip's value", () => {
    const html = botSkillsFieldHtml([{ name: 'a"b', description: "" }], []);
    expect(html).toContain('data-bt-skill="a&quot;b"');
  });
});

/** A minimal form root: the skill grid is present only when `grid` is true, and `ticked` names the checked chips. */
function fakeForm({ grid, ticked }: { grid: boolean; ticked: string[] }) {
  const chips = skills.map((sk) => ({
    checked: ticked.includes(sk.name),
    getAttribute: (attr: string) => (attr === "data-bt-skill" ? sk.name : null),
  }));
  return {
    querySelector: (sel: string) => (sel === "#btSkillsField" && grid ? {} : null),
    querySelectorAll: (sel: string) =>
      sel === "[data-bt-skill]:checked" ? chips.filter((c) => c.checked) : chips,
  };
}

describe("readSkillChoices", () => {
  it("returns the ticked skills when the grid is on screen", () => {
    expect(readSkillChoices(fakeForm({ grid: true, ticked: ["csv-export"] }))).toEqual([
      "csv-export",
    ]);
  });

  it("returns an empty list when every chip was unticked on screen (a real choice)", () => {
    expect(readSkillChoices(fakeForm({ grid: true, ticked: [] }))).toEqual([]);
  });

  it("returns undefined when no grid is on screen, so a save keeps the saved skills", () => {
    expect(readSkillChoices(fakeForm({ grid: false, ticked: [] }))).toBeUndefined();
  });
});

describe("bots menus", () => {
  it("paints dropdown options dark so their text stays readable", () => {
    const css = readFileSync(
      fileURLToPath(new URL("../www/css/bots-tab.css", import.meta.url)),
      "utf8",
    );
    expect(css).toMatch(/\.botsForm select,\s*\.botsSortSel\s*\{\s*color-scheme: dark;/);
    expect(css).toMatch(
      /\.botsForm select option,\s*\.botsSortSel option\s*\{[^}]*background: var\(--panel/,
    );
  });
});
