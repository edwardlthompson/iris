import { describe, expect, it } from "vitest";
import {
  buildBanner,
  buildEventBlock,
  buildStreamLine,
  editVerb,
  esc,
} from "../www/live-feed-blocks.js";

describe("live feed blocks", () => {
  it("escapes file names and code so the feed cannot inject markup", () => {
    const html = buildEventBlock({
      id: 1,
      at: 0,
      file: "<img src=x>.ts",
      add: 1,
      del: 0,
      more: 0,
      lines: [{ k: "+", n: 1, s: "<script>alert(1)</script>" }],
    });
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img src=x>");
    expect(html).toContain("&lt;img src=x&gt;.ts");
  });

  it("lists changed lines in order with a sign and a line number", () => {
    const html = buildEventBlock({
      id: 2,
      at: 0,
      file: "src/a.ts",
      add: 1,
      del: 1,
      more: 0,
      lines: [
        { k: "-", n: 4, s: "old" },
        { k: "+", n: 4, s: "new" },
      ],
    });
    const del = html.indexOf('class="fx-ln del"');
    const add = html.indexOf('class="fx-ln add"');
    expect(del).toBeGreaterThan(-1);
    expect(add).toBeGreaterThan(del);
    expect(html).toContain("fx-verb");
    expect(html).toContain("REWRITE");
    expect(html).toContain("+1");
    expect(html).toContain("−1");
  });

  it("reports lines held back past the per-block cap", () => {
    const html = buildEventBlock({
      id: 3,
      at: 0,
      file: "b.ts",
      add: 9,
      del: 0,
      more: 5,
      lines: [],
    });
    expect(html).toContain("5 more changed lines");
  });

  it("always names the edited file, even when the host omits it", () => {
    const html = buildEventBlock({
      id: 4,
      at: 0,
      add: 1,
      del: 1,
      lines: [
        { k: "-", n: 2, s: "old" },
        { k: "+", n: 2, s: "new" },
      ],
    });
    expect(html).toContain('data-file="unknown file"');
    expect(html).toContain("unknown file");
    expect(html).toContain("old");
    expect(html).toContain("new");
  });

  it("reads changed lines from host diff objects and falls back to plain text", () => {
    const html = buildEventBlock({
      id: 5,
      at: 0,
      file: "src/b.ts",
      add: 1,
      del: 0,
      lines: [{ k: "+", n: 7, text: "const b = 2" }, "plain line"],
    });
    expect(html).toContain("const b = 2");
    expect(html).toContain("plain line");
    expect(html).toContain("src/b.ts");
  });

  it("picks a verb from what the edit did", () => {
    expect(editVerb(3, 0)).toBe("APPEND");
    expect(editVerb(0, 2)).toBe("PURGE");
    expect(editVerb(1, 1)).toBe("REWRITE");
  });

  it("builds stream lines and the banner with escaped text", () => {
    expect(buildStreamLine("Read <x>", "14:02:11", "op")).toContain("Read &lt;x&gt;");
    expect(buildBanner(true)).toContain("agent is typing");
    expect(esc(`"'&`)).toBe("&quot;&#39;&amp;");
  });
});
