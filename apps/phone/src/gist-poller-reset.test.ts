import { describe, expect, it } from "vitest";
import { createGistPoller } from "../www/tunnel-address.js";

describe("gist poller reset (Dec 2026: a return to the app waited up to two minutes for the address)", () => {
  it("makes the next gist check due at once after misses", () => {
    const t = 0;
    const poller = createGistPoller({ now: () => t });
    poller.noteNoProgress();
    poller.noteNoProgress();
    expect(poller.due()).toBe(false);
    poller.reset();
    expect(poller.due()).toBe(true);
  });
});
