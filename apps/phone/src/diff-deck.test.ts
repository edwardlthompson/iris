import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  deckHtml,
  hunkCardHtml,
  keepHunk,
  pendingHunks,
  resetKept,
  swipeDecision,
} from "../www/diff-deck-model.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const hunk = (id: string) => ({
  id,
  path: "a.ts",
  index: 0,
  added: 1,
  removed: 1,
  lines: ["-old <b>", "+new"],
  truncated: false,
});

describe("the swipeable diff deck", () => {
  it("decides keep, revert or nothing from a drag", () => {
    expect(swipeDecision(200, 5, 300)).toBe("keep");
    expect(swipeDecision(-200, 5, 300)).toBe("revert");
    expect(swipeDecision(40, 0, 300)).toBeNull();
    expect(swipeDecision(120, 300, 300)).toBeNull();
  });

  it("escapes code and shows position and revert/keep buttons", () => {
    const html = hunkCardHtml(hunk("a"), 1, 3);
    expect(html).toContain("&lt;b&gt;");
    expect(html).not.toContain("<b>old");
    expect(html).toContain("1/3");
    expect(html).toContain("data-revert");
    expect(html).toContain("data-keep");
  });

  it("skips kept hunks and reports when all are reviewed", () => {
    resetKept();
    keepHunk("a");
    expect(pendingHunks([hunk("a"), hunk("b")]).map((h) => h.id)).toEqual(["b"]);
    keepHunk("b");
    expect(deckHtml([hunk("a"), hunk("b")])).toContain("All changes reviewed");
    resetKept();
  });

  it("is cached by the service worker and linked from the diff sheet and boot", () => {
    expect(readFileSync(join(www, "sw.js"), "utf8")).toContain('"./diff-deck.js"');
    expect(readFileSync(join(www, "diff-sheet.js"), "utf8")).toContain("data-deck");
    expect(readFileSync(join(www, "boot.js"), "utf8")).toContain("diff_revert_hunk");
  });
});
