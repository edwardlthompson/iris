import { describe, expect, it } from "vitest";
import { activityHtml } from "../www/bots-thread-html.js";

describe("bot reply feed lines", () => {
  it("shows the route note, the sent text, the session start and the turn-complete line", () => {
    const html = activityHtml([
      {
        kind: "note",
        text: "Auto: Stage 1 was unsure (opposing signs), so it uses Savings.",
        at: Date.UTC(2026, 11, 14, 3, 11, 5),
      },
      {
        kind: "sent",
        text: "Done when…",
        labels: ["Done when", "Checks"],
        at: Date.UTC(2026, 11, 14, 3, 11, 5),
      },
      { kind: "start", model: "claude-haiku-5-5", at: Date.UTC(2026, 11, 14, 3, 11, 10) },
      {
        kind: "end",
        stopReason: "submitted",
        at: Date.UTC(2026, 11, 14, 3, 12, 22),
        elapsedMs: 29000,
        usage: { inputTokens: 77200, outputTokens: 919, totalTokens: 78119 },
      },
    ]);
    expect(html).toContain("Stage 1 was unsure");
    expect(html).toContain("▶ session started · claude-haiku-5-5");
    expect(html).toContain("turn complete · submitted");
    expect(html).toContain("77.2k in");
    expect(html).toContain("919 out");
    expect(html).toContain("29s");
  });

  it("renders nothing for a reply with no feed", () => {
    expect(activityHtml(undefined)).toBe("");
    expect(activityHtml([])).toBe("");
  });
});
