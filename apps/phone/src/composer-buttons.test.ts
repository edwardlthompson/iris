import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const html = readFileSync(join(www, "index.html"), "utf8");
const css = readFileSync(join(www, "css", "remote-a.css"), "utf8");

/** The declarations of the first rule whose selector is exactly `selector`. */
function declarationsOf(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) return "";
  return css.slice(start, css.indexOf("}", start));
}

describe("composer action row (Sprint 35, row 71)", () => {
  const actions = html.slice(html.indexOf('<div class="composer-actions">'));

  it("puts the microphone in the action row, right of the sliders and before Send", () => {
    const dictate = actions.indexOf('id="dictate"');
    expect(dictate).toBeGreaterThan(-1);
    expect(dictate).toBeGreaterThan(actions.indexOf('id="sendMode"'));
    expect(dictate).toBeLessThan(actions.indexOf('id="send"'));
  });

  it("no longer draws the microphone beside the text box", () => {
    const box = html.slice(0, html.indexOf('<div class="composer-actions">'));
    expect(box).not.toContain('id="dictate"');
  });

  it("keeps the #dictate id, so desktop dictation still binds", () => {
    expect(html.match(/id="dictate"/g)?.length).toBe(1);
  });

  it("sizes every action button at 36 by 36 px", () => {
    expect(css).toMatch(/\.composer-actions > button \{[^}]*width:\s*36px[^}]*height:\s*36px/);
    expect(declarationsOf("#sendMode")).toMatch(/width:\s*36px/);
    expect(declarationsOf("#sendMode")).toMatch(/height:\s*36px/);
    expect(declarationsOf("#send")).toMatch(/height:\s*36px/);
  });

  it("leaves a 6 px gap between the usage dials and the composer panel", () => {
    expect(declarationsOf("#composerDock")).toMatch(/margin-top:\s*6px/);
  });
});
