import { describe, expect, it } from "vitest";
import { ReadyStateTracker } from "./ready-notify.js";

describe("ReadyStateTracker (S93-06 clean-room)", () => {
  it("emits exactly one ready-for-instructions push per turn once idle", () => {
    const tracker = new ReadyStateTracker();
    tracker.markRunning("code:iris", "t1");
    expect(tracker.pollReady("code:iris", "t1", 1000)).toBeNull();
    const first = tracker.markIdle("code:iris", "t1", 2000);
    expect(first).toEqual({
      type: "ready_for_instructions",
      sessionKey: "code:iris",
      turnId: "t1",
      title: "Iris · ready",
      body: "Ready for your next instruction.",
      ts: 2000,
    });
    expect(tracker.markIdle("code:iris", "t1", 3000)).toBeNull();
  });

  it("emits again for a new turn and suppresses while running", () => {
    const tracker = new ReadyStateTracker();
    tracker.markRunning("bot:chef", "t1");
    expect(tracker.markIdle("bot:chef", "t1")).not.toBeNull();
    tracker.markRunning("bot:chef", "t2");
    expect(tracker.isRunning("bot:chef")).toBe(true);
    expect(tracker.pollReady("bot:chef", "t2")).toBeNull();
    expect(tracker.markIdle("bot:chef", "t2")?.turnId).toBe("t2");
  });
});
