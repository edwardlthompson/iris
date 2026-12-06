import { describe, expect, it } from "vitest";
import { newTurnClock, watchTurnLimit } from "./turn-clock.js";

function fakeNow(start = 0) {
  let t = start;
  return {
    now: () => t,
    set: (next: number) => {
      t = next;
    },
  };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

describe("turn clock", () => {
  it("counts the time the turn has been working", () => {
    const clock = fakeNow(0);
    const turn = newTurnClock(clock.now);
    clock.set(50);
    expect(turn.activeMs()).toBe(50);
  });

  it("does not count time spent in a hold", async () => {
    const clock = fakeNow(0);
    const turn = newTurnClock(clock.now);
    clock.set(30);
    await turn.hold(async () => {
      clock.set(130);
      expect(turn.activeMs()).toBe(30);
    });
    clock.set(150);
    expect(turn.activeMs()).toBe(50);
  });

  it("counts an overlapping pair of holds once", async () => {
    const clock = fakeNow(0);
    const turn = newTurnClock(clock.now);
    clock.set(40);
    const outer = turn.hold(async () => {
      clock.set(50);
      const inner = turn.hold(async () => {
        clock.set(70);
      });
      await inner;
      clock.set(90);
    });
    await outer;
    clock.set(100);
    expect(turn.activeMs()).toBe(50);
  });

  it("resumes the clock when a held step throws", async () => {
    const clock = fakeNow(0);
    const turn = newTurnClock(clock.now);
    clock.set(10);
    await expect(
      turn.hold(async () => {
        clock.set(60);
        throw new Error("refused");
      }),
    ).rejects.toThrow("refused");
    clock.set(70);
    expect(turn.activeMs()).toBe(20);
  });
});

describe("watchTurnLimit", () => {
  it("stops the turn only for working time, so a long hold does not end it", async () => {
    const turn = newTurnClock();
    let expired = false;
    const stop = watchTurnLimit(
      turn,
      80,
      () => {
        expired = true;
      },
      5,
    );
    await turn.hold(() => sleep(200));
    expect(expired).toBe(false);
    await sleep(150);
    expect(expired).toBe(true);
    stop();
  });

  it("stops the watch when asked, so the limit is not checked after the turn ends", async () => {
    const turn = newTurnClock();
    let expired = false;
    const stop = watchTurnLimit(
      turn,
      30,
      () => {
        expired = true;
      },
      5,
    );
    stop();
    await sleep(80);
    expect(expired).toBe(false);
  });
});
