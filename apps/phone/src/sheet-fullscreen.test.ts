import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const css = readFileSync(join(www, "css", "remote-a.css"), "utf8");
const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
const tools = readFileSync(join(www, "tools-ui.js"), "utf8");

function ruleOf(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
}

describe("settings and usage sheets on the phone (Sprint 36, row 72)", () => {
  it("rises from the bottom edge to the top of the screen, with no height cap", () => {
    const full = ruleOf("#sheet.full");
    expect(full).toMatch(/top:\s*0/);
    expect(full).toMatch(/bottom:\s*0/);
    expect(full).toMatch(/max-height:\s*none/);
    expect(ruleOf("#sheet.full")).not.toMatch(/translateY\(-/);
    expect(css).toMatch(/#sheet\.full\.open \{ transform: none; \}/);
  });

  it("keeps the top-attached usage sheet at full height on desktop, not 92 %", () => {
    expect(css).toContain("@media (min-width: 1280px) {\n    #sheet.top { max-height: 100dvh;");
    expect(css).not.toContain("max-height: 92dvh");
  });

  it("gives the settings sheet the full class on the phone", () => {
    expect(settings).toMatch(/classList\.add\(["']full["']\)/);
  });

  it("gives the usage sheet the full class on the phone, and top on desktop", () => {
    expect(tools).toMatch(/classList\.add\(wide \? "top" : "full"\)/);
  });

  it("scrolls a long list inside the sheet", () => {
    expect(ruleOf("#sheet")).toMatch(/overflow-y:\s*auto/);
  });
});
