import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const css = readFileSync(join(www, "css", "remote-a.css"), "utf8");
const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
const tools = readFileSync(join(www, "tools-ui.js"), "utf8");
const shell = readFileSync(join(www, "shell.js"), "utf8");
const importSheet = readFileSync(join(www, "import-sheet.js"), "utf8");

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

  it("leaves the settings sheet to openSheet, which makes every sheet full", () => {
    expect(settings).not.toMatch(/wideScreen/);
    expect(shell).toMatch(/sheet\.classList\.add\("full", "open"\)/);
  });

  it("gives the usage sheet the full class on every screen", () => {
    expect(tools).not.toMatch(/wide \? "top"/);
    expect(tools).toMatch(/classList\.add\("full"\)/);
  });

  it("scrolls a long list inside the sheet", () => {
    expect(ruleOf("#sheet")).toMatch(/overflow-y:\s*auto/);
  });
});

describe("every popup fills the window", () => {
  it("pins the base sheet to all four edges with no height cap", () => {
    const base = ruleOf("#sheet");
    expect(base).toMatch(/top:\s*0/);
    expect(base).toMatch(/bottom:\s*0/);
    expect(base).toMatch(/max-height:\s*none/);
    expect(base).not.toMatch(/75dvh/);
  });

  it("keeps scrolling inside the sheet instead of the page behind it", () => {
    expect(ruleOf("#sheet")).toMatch(/overscroll-behavior:\s*contain/);
  });

  it("no longer opts sheets into the full class one by one", () => {
    expect(importSheet).not.toMatch(/min-width: 1280px/);
  });
});
