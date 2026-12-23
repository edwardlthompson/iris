import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const read = (...parts: string[]) => readFileSync(join(www, ...parts), "utf8");

describe("the coding chat's down arrow shows the unread count", () => {
  it("has a badge in its markup, and shell.js gives it to the up button's counter", () => {
    expect(read("index.html")).toMatch(
      /id="toBottom"[^>]*>↓<b class="unreadBadge" hidden><\/b><\/button>/,
    );
    expect(read("shell.js")).toContain(
      'bindJumpUnread($("list"), $("toUnread"), ".msg", { mirror: [$("toBottom")] });',
    );
  });
});

describe("the Live view's down arrow shows the unread count", () => {
  it("has a badge in its markup, and the Live view gives it to the up button's counter", () => {
    const liveEdit = read("live-edit-ui.js");
    expect(liveEdit).toMatch(
      /class="leToEnd" data-le-end aria-label="[^"]*" hidden>↓<b class="unreadBadge" hidden><\/b><\/button>/,
    );
    expect(liveEdit).toContain('mirror: [el.querySelector("[data-le-end]")]');
  });
});

describe("both down arrows use the up button's badge styling", () => {
  it("adds the down arrows to the same badge rules, so the badge looks and hides the same", () => {
    const css = read("css", "remote-b.css");
    expect(css).toContain("#toUnread .unreadBadge, #toBottom .unreadBadge {");
    expect(css).toContain("#toUnread .unreadBadge[hidden], #toBottom .unreadBadge[hidden] {");
    expect(css).toContain(".unreadFab .unreadBadge, .leToEnd .unreadBadge {");
    expect(css).toContain(".unreadFab .unreadBadge[hidden], .leToEnd .unreadBadge[hidden] {");
  });
});
