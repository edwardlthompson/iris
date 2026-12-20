import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const tab = readFileSync(join(www, "images-tab.js"), "utf8");
const studioUi = readFileSync(join(www, "image-studio-ui.js"), "utf8");
const css = readFileSync(join(www, "css", "images-tab.css"), "utf8");

// The static markup the tab draws into its root: from the template's start to its closing backtick.
const template = (() => {
  const start = tab.indexOf("root.innerHTML = `");
  expect(start).toBeGreaterThan(-1);
  const end = tab.indexOf("`;", start);
  expect(end).toBeGreaterThan(start);
  return tab.slice(start, end);
})();

describe("the Images tab's upper part", () => {
  it("is grouped into cards: a header, the prompt, the generate controls and a disclosure for the rest", () => {
    expect(template).toContain('class="imgHead"');
    expect(template.match(/class="imgCard/g)?.length ?? 0).toBeGreaterThanOrEqual(3);
    expect(template).toMatch(/<details class="imgCard imgMore" id="imgMore">/);
  });

  it("moves the reference picture, the recipes and the Studio controls into that disclosure", () => {
    const disclosure = template.slice(template.indexOf('<details class="imgCard imgMore"'));
    expect(disclosure).toMatch(/id="imgRefFile"[\s\S]*id="imgRecipe"/);
    expect(disclosure.indexOf("</details>")).toBeGreaterThan(disclosure.indexOf('id="imgRecipe"'));
  });

  it("keeps every element id the tab reads, so no control goes missing", () => {
    const read = [...tab.matchAll(/\$\("([A-Za-z0-9_-]+)"\)/g)].map((m) => m[1]);
    const missing = [...new Set(read)].filter(
      (id) => !template.includes(`id="${id}"`) && !studioUi.includes(`id="${id}"`),
    );
    expect(missing).toEqual([]);
  });

  it("gives the steps field a clear default, since an empty field asks the engine for its own", () => {
    expect(template).toContain('id="imgSteps"');
    expect(template).toContain('placeholder="Default"');
  });

  it("puts the Generate button in its own card, full width", () => {
    expect(template).toMatch(/<section class="imgCard" aria-label="Generate">[\s\S]*id="imgGo"/);
    expect(css).toMatch(/\.imgWide\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/);
  });

  it("keeps the 44px tap targets, and styles the cards and the disclosure", () => {
    expect(css).toMatch(/\.imgCard\s*\{/);
    expect(css).toMatch(/\.imgMore\s+summary\s*\{[^}]*min-height:\s*44px/);
  });

  it("keeps every card inside the phone's width, so its textarea and dropdowns cannot run off the right edge", () => {
    expect(css).toMatch(/\.imgCard\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)/);
    expect(css).toMatch(/\.imgCard textarea\s*\{[^}]*max-width:\s*100%/);
    expect(css).toMatch(/\.imgTools select\s*\{[^}]*min-width:\s*0/);
  });
});
