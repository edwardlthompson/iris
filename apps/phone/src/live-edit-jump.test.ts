import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { isFollowing } from "../www/follow-scroll.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const liveEdit = readFileSync(join(www, "live-edit-ui.js"), "utf8");
const remoteB = readFileSync(join(www, "css", "remote-b.css"), "utf8");

/** A feed of the given height, scrolled to the given top, in a 400 px window. */
const feed = (scrollTop: number) => ({ scrollHeight: 1000, scrollTop, clientHeight: 400 });

describe("the Live view's jump-to-end button", () => {
  it("shows the button when the reader is above the end of the feed", () => {
    expect(isFollowing(feed(0))).toBe(false);
  });

  it("hides it when the reader is at the end", () => {
    expect(isFollowing(feed(600))).toBe(true);
  });

  it("renders a jump control, hidden until the reader scrolls up, and scrolls the feed to its end", () => {
    expect(liveEdit).toContain("data-le-end");
    expect(liveEdit).toMatch(/function syncJumpToEnd\(el\)/);
    expect(liveEdit).toMatch(/btn\.hidden = isFollowing\(feedEl\)/);
    expect(liveEdit).toMatch(/f\.scrollTop = f\.scrollHeight/);
  });

  it("sits over the feed and is styled by the Live view rules", () => {
    expect(remoteB).toMatch(/#paneLiveView \.leToEnd \{/);
    expect(remoteB).toMatch(/#paneLiveView \.leToEnd\[hidden\]/);
  });
});
