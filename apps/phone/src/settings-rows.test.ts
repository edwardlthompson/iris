import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const css = ["css/remote-a.css", "css/remote-b.css"]
  .map((f) => readFileSync(join(www, f), "utf8"))
  .join("\n");
const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");

/** The declarations of the first rule in `text` whose selector is exactly `selector`, starting its own line. Empty when none. */
function declarationsIn(text: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`^\\s*${escaped}\\s*\\{([^}]*)\\}`, "m").exec(text);
  return match ? match[1] : "";
}

const declarationsOf = (selector: string): string => declarationsIn(css, selector);

/** The text inside every `@media <query> { ... }` block in the stylesheets, found by matching braces. */
function mediaBlocks(query: string): string[] {
  const head = `@media ${query}`;
  const blocks: string[] = [];
  for (let from = css.indexOf(head); from >= 0; from = css.indexOf(head, from + head.length)) {
    const open = css.indexOf("{", from);
    let depth = 0;
    for (let i = open; i < css.length; i++) {
      if (css[i] === "{") depth++;
      if (css[i] === "}" && --depth === 0) {
        blocks.push(css.slice(open + 1, i));
        break;
      }
    }
  }
  return blocks;
}

/** The declarations of `selector` inside the first `@media <query>` block that has it. Empty when none. */
function declarationsInMedia(query: string, selector: string): string {
  for (const block of mediaBlocks(query)) {
    const found = declarationsIn(block, selector);
    if (found) return found;
  }
  return "";
}

// The settings sheet writes each row as row("act", "Label", "hint").
const labels = [...settings.matchAll(/row\("\w+",\s*"([^"]+)"/g)].map((m) => m[1]);
// Rows carry no hint since row 73: what each row does is in the guide block, one line per item.
const guideLines = [...settings.matchAll(/\["[^"]+", "([^"]+)", /g)].map((m) => m[1]);
const rowHints = [...settings.matchAll(/row\("\w+",\s*"[^"]+",\s*"([^"]+)"\)/g)].map((m) => m[1]);

const LANDSCAPE = "(orientation: landscape)";
const PORTRAIT = "(orientation: portrait)";
const NARROW = "(max-width: 359px)";

describe("settings rows read at a glance", () => {
  it("gives every row a name of one or two words", () => {
    expect(labels.length).toBeGreaterThanOrEqual(8);
    for (const label of labels) expect(label.split(/\s+/).length).toBeLessThanOrEqual(2);
  });

  it("keeps every guide line under 40 characters, and gives the rows no hint", () => {
    expect(guideLines.length).toBeGreaterThanOrEqual(4);
    for (const line of guideLines) expect(line.length).toBeLessThan(40);
    expect(rowHints).toEqual([]);
  });

  it("marks each row so the settings layout does not reach the other sheets", () => {
    expect(settings).toMatch(/menuRowHtml\(/);
    const prim = readFileSync(join(www, "ui-primitives.js"), "utf8");
    expect(prim).toMatch(/opt setRow uxMenuRow/);
  });

  it("keeps each row a 44 px touch target", () => {
    expect(declarationsOf(".setRow")).toMatch(/min-height:\s*44px/);
  });

  it("lets the sheet fill the window width", () => {
    expect(declarationsOf("#sheet")).not.toMatch(/max-width/);
  });
});

describe("in landscape the hint sits on the name's row", () => {
  it("puts the name and the hint side by side", () => {
    expect(declarationsInMedia(LANDSCAPE, ".setRow:has(> .hint)")).toMatch(/flex-direction:\s*row/);
  });

  it("right-aligns the hint on one line and ellipses it when it is too long", () => {
    const hint = declarationsInMedia(LANDSCAPE, ".setRow:has(> .hint) > .hint");
    expect(hint).toMatch(/text-align:\s*right/);
    expect(hint).toMatch(/white-space:\s*nowrap/);
    expect(hint).toMatch(/overflow:\s*hidden/);
    expect(hint).toMatch(/text-overflow:\s*ellipsis/);
  });
});

describe("in portrait the hint is smaller and sits under the name", () => {
  it("sets the hint at 12 px", () => {
    expect(declarationsInMedia(PORTRAIT, ".setRow:has(> .hint) > .hint")).toMatch(
      /font-size:\s*12px/,
    );
  });
});

describe("under 360 px the hint is dropped so the name keeps the row", () => {
  it("hides the settings hints", () => {
    expect(declarationsInMedia(NARROW, ".setRow:has(> .hint) > .hint")).toMatch(/display:\s*none/);
  });
});
