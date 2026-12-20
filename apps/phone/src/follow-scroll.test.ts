import { describe, expect, it } from "vitest";
import { FOLLOW_SLACK_PX, isFollowing, paintKeepingPlace } from "../www/follow-scroll.js";

/** A feed as the browser reports it: where the reader is, and how tall the text is. */
function feed(scrollTop: number, scrollHeight: number, clientHeight = 600) {
  return { scrollTop, scrollHeight, clientHeight };
}

describe("a feed moves with new text only for a reader at its end", () => {
  it("counts a reader at the end, or just above it, as following", () => {
    // The end of a 1000 px feed in a 600 px window is a scroll position of 400.
    expect(isFollowing(feed(400, 1000))).toBe(true);
    expect(isFollowing(feed(400 - FOLLOW_SLACK_PX + 1, 1000))).toBe(true);
  });

  it("does not count a reader further up than the slack as following", () => {
    expect(isFollowing(feed(400 - FOLLOW_SLACK_PX, 1000))).toBe(false);
    expect(isFollowing(feed(200, 1000))).toBe(false);
  });

  it("leaves a reader who scrolled up where they are when a 5,000-line update arrives", () => {
    const f = feed(200, 1000);
    // 5,000 lines of about 22 px each are added below the reader.
    const following = paintKeepingPlace(f, () => {
      f.scrollHeight = 110_000;
    });
    expect(following).toBe(false);
    expect(f.scrollTop).toBe(200);
  });

  it("keeps a reader who was at the end at the end of the new text", () => {
    const f = feed(400, 1000);
    const following = paintKeepingPlace(f, () => {
      f.scrollHeight = 110_000;
    });
    expect(following).toBe(true);
    expect(f.scrollTop).toBe(110_000);
  });

  it("jumps to the bottom whenever a code edit is shown (paint returns true)", () => {
    const f = feed(200, 1000);
    paintKeepingPlace(f, () => {
      f.scrollHeight = 5000;
      return true;
    });
    expect(f.scrollTop).toBe(5000);
  });
});
