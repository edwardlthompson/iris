import { describe, expect, it } from "vitest";
import { renderRichMarkdown } from "../www/rich-markdown.js";

describe("rich-markdown", () => {
  it("renders GFM pipe tables, headings, callouts, task lists, and bold inline text", () => {
    const md = [
      "### Ranking",
      "",
      "| Vehicle | Seats | Notes |",
      "| :--- | :---: | ---: |",
      "| **Sprinter** | 12 | `diesel` |",
      "",
      "> [!TIP] Ready",
      "> Check tire wear.",
      "",
      "- [x] Inspected",
      "- [ ] Purchased",
    ].join("\n");

    const html = renderRichMarkdown(md);
    expect(html).toContain('<h3 class="mdH3">Ranking</h3>');
    expect(html).toContain('<table class="mdTable">');
    expect(html).toContain("<strong>Sprinter</strong>");
    expect(html).toContain("<code>diesel</code>");
    expect(html).toContain("mdCallout-tip");
    expect(html).toContain('mdCheck isChecked"');
  });

  it("renders exotic fenced HTML and SVG blocks", () => {
    const html = renderRichMarkdown('```svg\n<svg viewBox="0 0 10 10"></svg>\n```');
    expect(html).toContain('<div class="botRichMedia"><svg viewBox="0 0 10 10"></svg></div>');
  });

  it("renders Mermaid flowcharts, inline/block math, and code copy buttons", () => {
    const html = renderRichMarkdown(
      "```mermaid\nA[Start] --> B[End]\n```\n\nInline $x^2 + \\alpha$ and $$\\frac{a}{b}$$\n\n```js\nconst x = 1;\n```",
    );
    expect(html).toContain("mdMermaidSvg");
    expect(html).toContain("mdMath");
    expect(html).toContain("mdFrac");
    expect(html).toContain("data-copy-code");
  });
});
