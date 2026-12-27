import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Dec 2026: on a phone the bots composer's icon row ran past the right edge, so Send was off screen and the page scrolled
 * sideways to reach it. On a phone the extras (dictate, photo, file, sources, deep research) now sit in a tray opened by
 * the ＋ button, and the row keeps only ＋, Stop and Send. A wide screen keeps the same pills in the row.
 */
const js = readFileSync(new URL("../www/bots-tab.js", import.meta.url), "utf8");
const css = readFileSync(new URL("../www/css/bots-tab.css", import.meta.url), "utf8");

/** The text inside the first @media block with this query, or "". */
function mediaBlock(query: string): string {
  const start = css.indexOf(`@media (${query})`);
  if (start < 0) return "";
  const open = css.indexOf("{", start);
  let depth = 0;
  for (let i = open; i < css.length; i += 1) {
    if (css[i] === "{") depth += 1;
    if (css[i] === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(open + 1, i);
    }
  }
  return "";
}

describe("the bots composer keeps its row on the screen", () => {
  it("puts the extras in one tray behind the ＋ button, between the text box and Send", () => {
    expect(js).toMatch(
      /data-bt="extras"[\s\S]*?id="botsExtras"[\s\S]*?data-bt="mic"[\s\S]*?data-bt="toggleDeepResearch"[\s\S]*?botsPrimaryBtn">Send<\/button>/,
    );
  });

  it("keeps Stop and Send in the row, so a busy bot can still be stopped", () => {
    expect(js).toMatch(/data-bt="stop"[\s\S]*?botsPrimaryBtn">Send<\/button>/);
  });

  it("lets the row wrap rather than run past the right edge", () => {
    const rule = /\.botsComposerActions \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/flex-wrap:\s*wrap/);
  });

  it("opens the tray on a phone, and shows the extras in the row on a wide screen", () => {
    const phone = mediaBlock("max-width: 600px");
    expect(phone).toMatch(/\.botsExtras \{[^}]*display:\s*none/);
    expect(phone).toMatch(/\.botsExtras\.open \{[^}]*display:\s*flex/);
    expect(phone).toMatch(/\.botsExtrasBtn \{[^}]*display:\s*inline-flex/);
    expect(css).toMatch(/\.botsExtras \{\s*display:\s*contents;?\s*\}/);
    expect(css).toMatch(/\.botsExtrasBtn \{\s*display:\s*none;?\s*\}/);
  });

  it("opens and closes the tray in place, and closes it when one of its items is used", () => {
    expect(js).toMatch(/act === "extras"/);
    expect(js).toMatch(
      /EXTRAS_ITEMS = new Set\(\["mic", "photo", "attachFile", "toggleSourcesOnly", "toggleDeepResearch"\]\)/,
    );
    expect(js).toMatch(/function syncExtras\(\)/);
  });
});
