import { describe, expect, it } from "vitest";
import {
  diffChangeLines,
  eventsSince,
  FEED_LINES_PER_EVENT,
  newChangeLines,
  newFeedState,
  recordDiff,
} from "./live-feed-events.js";

const DIFF_A = [
  "diff --git a/src/a.ts b/src/a.ts",
  "index 1111..2222 100644",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -3,2 +3,3 @@",
  " keep",
  "-old line",
  "+new line",
  "+extra",
].join("\n");

describe("diffChangeLines", () => {
  it("numbers +/- lines from the hunk header and ignores file headers", () => {
    expect(diffChangeLines(DIFF_A)).toEqual([
      { k: "-", n: 4, s: "old line" },
      { k: "+", n: 4, s: "new line" },
      { k: "+", n: 5, s: "extra" },
    ]);
  });

  it("keeps a removed line that starts with -- inside a hunk", () => {
    const diff = "diff --git a/x b/x\n@@ -1,1 +1,0 @@\n--dash\n";
    expect(diffChangeLines(diff)).toEqual([{ k: "-", n: 1, s: "-dash" }]);
  });
});

describe("newChangeLines", () => {
  it("returns only lines that were not in the previous diff", () => {
    const prev = diffChangeLines(DIFF_A);
    const next = diffChangeLines(DIFF_A.replace("+extra", "+extra\n+more"));
    expect(newChangeLines(prev, next).map((l) => l.s)).toEqual(["more"]);
  });
});

describe("recordDiff / eventsSince", () => {
  it("emits one ordered block per change and nothing when the diff is unchanged", () => {
    const state = newFeedState();
    const first = recordDiff(state, "src/a.ts", DIFF_A, 1000);
    expect(first?.add).toBe(2);
    expect(first?.del).toBe(1);
    expect(recordDiff(state, "src/a.ts", DIFF_A, 1100)).toBeNull();
    const second = recordDiff(state, "src/a.ts", DIFF_A + "\n+tail", 1200);
    expect(second?.lines.map((l) => l.s)).toEqual(["tail"]);
    expect(eventsSince(state, 0).map((e) => e.id)).toEqual([1, 2]);
    expect(eventsSince(state, 1).map((e) => e.id)).toEqual([2]);
  });

  it("caps lines per block and reports how many were held back", () => {
    const body = Array.from({ length: FEED_LINES_PER_EVENT + 5 }, (_, i) => `+row ${i}`).join("\n");
    const state = newFeedState();
    const ev = recordDiff(state, "big.ts", `@@ -0,0 +1,200 @@\n${body}`, 1);
    expect(ev?.lines).toHaveLength(FEED_LINES_PER_EVENT);
    expect(ev?.more).toBe(5);
  });
});
