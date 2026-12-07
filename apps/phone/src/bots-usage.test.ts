import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  defaultNewBotBundle,
  formatBotUsage,
  isHighBotUsage,
  summarizeBotThreadUsage,
} from "../www/bots-usage.js";

const wwwDir = join(dirname(fileURLToPath(import.meta.url)), "..", "www");

describe("bots-usage", () => {
  it("builds zero-setup auto-routed bundles for chatbots and scheduled bots", () => {
    const chat = defaultNewBotBundle("chat", [{ name: "Chatbot 1" }]);
    expect(chat.bot.name).toBe("Chatbot 2");
    expect(chat.bot.model).toBeUndefined();
    expect(chat.bot.webSearch).toBe(true);
    expect(chat.schedule).toBeNull();

    const sched = defaultNewBotBundle("schedule", []);
    expect(sched.bot.name).toBe("Scheduled Bot 1");
    expect(sched.bot.model).toBeUndefined();
    expect(sched.schedule?.cron).toBe("0 7 * * *");
    expect(sched.schedule?.enabled).toBe(true);
  });

  it("summarizes live thread usage and flags high 24h usage", () => {
    const now = 1_700_000_000_000;
    const u = summarizeBotThreadUsage(
      [
        { role: "user", text: "hi", at: now - 1000 },
        { role: "bot", text: "hello", costUsd: 0.3, at: now - 500 },
        { role: "schedule", text: "brief", costUsd: 0.25, at: now - 100 },
      ],
      null,
      now,
    );
    expect(u.runs).toBe(2);
    expect(u.runs24h).toBe(2);
    expect(u.costUsd).toBeCloseTo(0.55);
    expect(isHighBotUsage(u)).toBe(true);
    expect(formatBotUsage(u)).toBe("2 runs · $0.55");
  });

  it("bots-tab imports and uses matching usage helper names", () => {
    const src = readFileSync(join(wwwDir, "bots-tab.js"), "utf8");
    expect(src).toContain("isHighBotUsage");
    expect(src).not.toContain("isBotHighUsage");
  });
});
