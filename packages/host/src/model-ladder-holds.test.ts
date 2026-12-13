import { describe, expect, it } from "vitest";
import {
  fallbackOrder,
  findLadderModel,
  ladderInventory,
  ladderLabel,
  pickDownLadder,
} from "./model-ladder.js";

const quota = (creditsOut?: Record<string, number>) => ({
  cursorLeft: 100,
  groups: {},
  claudeOn: true,
  antiOn: true,
  grokOn: true,
  ...(creditsOut ? { creditsOut } : {}),
});

describe("ladderLabel", () => {
  it("gives the name a model is shown under", () => {
    expect(ladderLabel("claude:fable-5.2")).toBe("Claude Fable 5.2");
  });

  it("falls back to the id for a model the ladder does not list", () => {
    expect(ladderLabel("pool:venice/unknown")).toBe("pool:venice/unknown");
  });
});

describe("a model on credit hold", () => {
  it("shows no tokens left, with the minutes until it is tried again", () => {
    const fable = ladderInventory(quota({ "claude:fable-5.2": 12 })).find(
      (m) => m.id === "claude:fable-5.2",
    );
    expect(fable?.remainingPct).toBe(0);
    expect(fable?.heldMinutes).toBe(12);
  });

  it("is passed over for the next model in its band", () => {
    const pick = pickDownLadder("expensive", quota({ "claude:fable-5.2": 12 }));
    // AA scores Gemini 4 Neon (54.0) above Opus 5.5 High (53.2), so Neon is the next model in the Max band.
    expect(pick.id).toBe("ag:gemini-4-neon");
  });

  it("is left out of the fallback order while held", () => {
    const ids = fallbackOrder("expensive", quota({ "claude:fable-5.2": 12 })).map((m) => m.id);
    expect(ids).not.toContain("claude:fable-5.2");
  });

  it("is the first choice again once the hold has ended", () => {
    expect(pickDownLadder("expensive", quota()).id).toBe("claude:fable-5.2");
  });

  it("reports its hold when it is picked by hand", () => {
    const picked = findLadderModel("claude:fable-5.2", quota({ "claude:fable-5.2": 12 }));
    expect(picked.remainingPct).toBe(0);
    expect(picked.heldMinutes).toBe(12);
  });
});
