import { describe, expect, it } from "vitest";
import { PAIR_CODE_TTL_MS, createPairCodeStore, type PairCode } from "./pair-code.js";

/** Returns the given codes in order, then keeps repeating the last one. */
function codesInOrder(...codes: string[]): () => string {
  let next = 0;
  return () => codes[Math.min(next++, codes.length - 1)] as string;
}

/** A clock the test moves by hand. */
function manualClock(start = 1_700_000_000_000) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

describe("pairing codes", () => {
  it("issues a six-digit code that lasts the pairing window", () => {
    const clock = manualClock();
    const store = createPairCodeStore({ now: clock.now });
    const code = store.current();
    expect(code.value).toMatch(/^\d{6}$/);
    expect(code.expiresAt).toBe(clock.now() + PAIR_CODE_TTL_MS);
  });

  it("accepts the live code and says why any other code is refused", () => {
    const store = createPairCodeStore({
      now: manualClock().now,
      random: codesInOrder("111111"),
    });
    expect(store.check("111111")).toBe("ok");
    expect(store.check("222222")).toBe("wrong");
  });

  it("replaces a code once its window ends, tells the phone page, and refuses the old one as expired", () => {
    const clock = manualClock();
    const seen: PairCode[] = [];
    const store = createPairCodeStore({
      now: clock.now,
      random: codesInOrder("111111", "222222"),
      onChange: (code) => seen.push(code),
    });
    expect(store.current().value).toBe("111111");
    clock.advance(PAIR_CODE_TTL_MS);
    expect(store.current().value).toBe("222222");
    expect(store.check("111111")).toBe("expired");
    expect(seen.map((code) => code.value)).toEqual(["111111", "222222"]);
  });

  it("spends a code once: a second use is refused as used, and a new code takes its place", () => {
    const store = createPairCodeStore({
      now: manualClock().now,
      random: codesInOrder("111111", "222222"),
    });
    expect(store.spend("999999")).toBe(false);
    expect(store.check("111111")).toBe("ok");
    expect(store.spend("111111")).toBe(true);
    expect(store.current().value).toBe("222222");
    expect(store.check("111111")).toBe("used");
    expect(store.spend("111111")).toBe(false);
  });

  it("replaces the code on request, and refuses the old one as replaced", () => {
    const store = createPairCodeStore({
      now: manualClock().now,
      random: codesInOrder("111111", "222222"),
    });
    store.current();
    expect(store.refresh().value).toBe("222222");
    expect(store.check("111111")).toBe("replaced");
  });
});
