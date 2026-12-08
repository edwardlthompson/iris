import { describe, expect, it } from "vitest";
import { appendVerifiedCitations } from "./bot-citations.js";
import { compactBotHistory } from "./bot-compact.js";
import { shouldNotifySchedule } from "./bot-delta.js";
import { summarizeBotHealth } from "./bot-health.js";
import { resolveBotProfileTools } from "./bot-profiles.js";

describe("bot & schedule parity 1-8", () => {
  it("suppresses unchanged schedule alerts only when notifyOn=change and notifies otherwise", () => {
    expect(
      shouldNotifySchedule(
        "Market closed higher today",
        "Market closed higher today",
        true,
        "change",
      ),
    ).toBe(false);
    expect(
      shouldNotifySchedule(
        "Market closed higher today",
        "Breaking: Fed cut rates 50bps",
        true,
        "change",
      ),
    ).toBe(true);
    expect(shouldNotifySchedule("Same text", "Same text", true, undefined)).toBe(true);
    expect(shouldNotifySchedule("Same text", "[NO_CHANGE]", true, "change")).toBe(false);
  });

  it("maps bot capability profiles to tool exclusions", () => {
    const res = resolveBotProfileTools("research", true);
    expect(res.chatOnly).toBe(true);
    expect(res.omitTools).toContain("edit_file");
    const watcher = resolveBotProfileTools("repo_watcher", false);
    expect(watcher.chatOnly).toBe(false);
    expect(watcher.omitTools).toContain("web_search");
    expect(watcher.omitTools).toContain("propose_command");
  });

  it("compacts long bot threads and appends verified web citations", () => {
    const entries = Array.from({ length: 30 }, (_, i) => ({
      role: i % 2 === 0 ? "user" : "bot",
      text: `Message ${i}`,
    }));
    const { digest, recent } = compactBotHistory(entries, 24, 14);
    expect(digest).toContain("Earlier bot conversation digest");
    expect(recent).toHaveLength(14);

    const cited = appendVerifiedCitations("Here is the summary.", [
      "web_fetch: https://example.com/report",
    ]);
    expect(cited).toContain("**Sources:**");
    expect(cited).toContain("[example.com](https://example.com/report)");
  });

  it("summarizes bot health streak and average cost", () => {
    const h = summarizeBotHealth([
      { role: "bot", ok: false, costUsd: 0.02, timing: { totalMs: 1000 } },
      { role: "bot", ok: true, costUsd: 0.04, timing: { totalMs: 2000 } },
      { role: "schedule", ok: true, costUsd: 0.06, timing: { totalMs: 3000 } },
    ]);
    expect(h.runs).toBe(3);
    expect(h.successRate).toBe(0.67);
    expect(h.streak).toBe(2);
    expect(h.avgCostUsd).toBe(0.04);
    expect(h.avgMs).toBe(2000);
  });
});
