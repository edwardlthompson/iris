import { describe, expect, it } from "vitest";
import { cardBusy } from "./busy-state.js";

const OTHER_APPS = {
  cursorWindowBusy: true,
  antigravityBusy: true,
  claudeSessionsOutside: 2,
};

describe("cardBusy", () => {
  it("stays up while Iris has a prompt in hand", () => {
    expect(
      cardBusy({ turnsInFlight: 1, promptStage: "Routing to Claude Haiku 5.5…", ...OTHER_APPS }),
    ).toBe(true);
    expect(cardBusy({ turnsInFlight: 0, promptStage: "Sending your prompt…", ...OTHER_APPS })).toBe(
      true,
    );
  });

  it("drops once Iris's own run has ended, even while Cursor, Antigravity or a Claude Code session is busy", () => {
    expect(cardBusy({ turnsInFlight: 0, promptStage: null, ...OTHER_APPS })).toBe(false);
  });
});
