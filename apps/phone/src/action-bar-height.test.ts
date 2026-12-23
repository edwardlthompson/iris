import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (...parts: string[]) => readFileSync(join(www, ...parts), "utf8");

/** One CSS rule's text, from its selector to its closing brace. Empty when the selector is missing. */
function ruleOf(css: string, selector: string): string {
  const at = css.indexOf(selector);
  if (at < 0) return "";
  return css.slice(at, css.indexOf("}", at) + 1);
}

describe("the coding chat's action bar and the Live view's action bar are one height", () => {
  it("both rest at the shared foot height, with the same padding", () => {
    const remoteA = read("css", "remote-a.css");
    const remoteB = read("css", "remote-b.css");
    expect(remoteB).toMatch(/--foot-bar-h: 53px;/);
    const queue = ruleOf(remoteA, "#queueBar {");
    expect(queue).toContain("box-sizing: border-box");
    expect(queue).toContain("min-height: var(--foot-bar-h)");
    expect(queue).toContain("padding: 4px 10px");
    const foot = ruleOf(remoteB, "#paneLiveView .leFoot {");
    expect(foot).toContain("min-height: var(--foot-bar-h)");
    expect(foot).toContain("padding: 4px 10px");
  });

  it("the Turn options button and the Live view's Show all pill are both 44px tall", () => {
    expect(ruleOf(read("css", "ux-elements.css"), ".turnOptionsBtn {")).toMatch(/min-height: 44px/);
    expect(ruleOf(read("css", "remote-b.css"), "#paneLiveView .leShowAll {")).toMatch(
      /height: 44px/,
    );
  });

  it("the bar's status text stays on one line, so a long line cannot make the bar taller", () => {
    const css = read("css", "remote-a.css");
    const text = ruleOf(css, "#queueBar .run span:not([style]) {");
    expect(text).toContain("white-space: nowrap");
    expect(text).toContain("overflow: hidden");
    expect(text).toContain("text-overflow: ellipsis");
  });

  it("the Turn options button's wrapper is not clipped, so its keyboard focus ring still shows", () => {
    const wrapper = ruleOf(read("css", "remote-a.css"), "#queueBar .run span {");
    expect(wrapper).not.toContain("overflow");
    expect(wrapper).not.toContain("white-space");
  });

  it("the Turn options button sits at the right end of the bar, the way the Live view's Show all button does", () => {
    const remoteA = read("css", "remote-a.css");
    const remoteB = read("css", "remote-b.css");
    expect(ruleOf(remoteA, "#queueBar .run > span[style] {")).toContain("flex: none");
    expect(ruleOf(remoteB, "#paneLiveView .leFoot {")).toContain("justify-content: flex-end");
  });
});
