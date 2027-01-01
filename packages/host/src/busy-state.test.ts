import { describe, expect, it } from "vitest";
import { cardBusy, type BusySources } from "./busy-state.js";

const idle: BusySources = {
  turnsInFlight: 0,
  promptStage: null,
  cursorWindowBusy: false,
  antigravityBusy: false,
  claudeSessionsOutside: 0,
};

describe("cardBusy", () => {
  it("follows Iris's own turn: its prompts in flight, or a stage the run card shows", () => {
    expect(cardBusy(idle)).toBe(false);
    expect(cardBusy({ ...idle, turnsInFlight: 1 })).toBe(true);
    expect(cardBusy({ ...idle, promptStage: "Routing to Claude…" })).toBe(true);
  });

  it("keeps other apps out of the card, which the runner list still shows", () => {
    expect(
      cardBusy({
        ...idle,
        cursorWindowBusy: true,
        antigravityBusy: true,
        claudeSessionsOutside: 2,
      }),
    ).toBe(false);
  });

  it("drops the card at once after Stop, even while the stopped turn is still draining", () => {
    expect(
      cardBusy({
        ...idle,
        turnsInFlight: 1,
        promptStage: "Claude is working…",
        stopRequested: true,
      }),
    ).toBe(false);
  });
});
