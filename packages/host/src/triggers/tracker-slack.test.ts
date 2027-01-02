import { describe, expect, it } from "vitest";
import { buildTrackerPoller } from "./tracker-events.js";

describe("tracker source Slack (FU-03)", () => {
  it("builds a poller for a bot token and a channel ID", () => {
    const built = buildTrackerPoller("slack", {
      slack: { botToken: "xoxb-slack-secret-0003", channel: "C0123456" },
    });
    expect(built).not.toBeNull();
    expect(typeof built?.poll).toBe("function");
  });

  it("builds nothing without a token, or with a channel name where an ID is needed", () => {
    expect(buildTrackerPoller("slack", { slack: { channel: "C0123456" } })).toBeNull();
    expect(
      buildTrackerPoller("slack", {
        slack: { botToken: "xoxb-slack-secret-0003", channel: "general" },
      }),
    ).toBeNull();
  });
});
