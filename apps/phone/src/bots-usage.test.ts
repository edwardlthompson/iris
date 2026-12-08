import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  defaultNewBotBundle,
  formatBotUsage,
  hasBotUnread,
  isDefaultBotName,
  isHighBotUsage,
  sortBotsList,
  summarizeBotThreadUsage,
  topicNameFromPrompt,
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
    expect(src).not.toContain("Auto-route");
  });

  it("auto-names default bots from conversation topic and avoids collisions", () => {
    expect(isDefaultBotName("Chatbot 1")).toBe(true);
    expect(isDefaultBotName("Scheduled Bot 2")).toBe(true);
    expect(isDefaultBotName("Puerto Rico Economy")).toBe(false);

    expect(
      topicNameFromPrompt("Can you research Puerto Rico population trends from 1900 to 2025?", []),
    ).toBe("Research Puerto Rico population");

    expect(
      topicNameFromPrompt("Please research Puerto Rico population", [
        { id: "b1", name: "Research Puerto Rico population" },
      ]),
    ).toBe("Research Puerto Rico population 2");
  });

  it("sorts bots by last-used first by default and detects unread replies", () => {
    const bots = [
      { id: "a", name: "Alpha", usage: { runs: 2, costUsd: 0.5, lastAt: 100 } },
      { id: "b", name: "Beta", usage: { runs: 5, costUsd: 0.1, lastAt: 300 } },
      { id: "c", name: "Gamma", usage: { runs: 1, costUsd: 0.9, lastAt: 200 } },
    ];
    expect(sortBotsList(bots, { sortBy: "recent" }).map((b) => b.id)).toEqual(["b", "c", "a"]);
    expect(sortBotsList(bots, { sortBy: "cost" }).map((b) => b.id)).toEqual(["c", "a", "b"]);
    expect(sortBotsList(bots, { sortBy: "name" }).map((b) => b.id)).toEqual(["a", "b", "c"]);

    const seen = { a: 150, b: 250, c: 200 };
    expect(hasBotUnread(bots[0], bots[0].usage, seen, "c")).toBe(false);
    expect(hasBotUnread(bots[1], bots[1].usage, seen, "c")).toBe(true);
    expect(hasBotUnread(bots[1], bots[1].usage, seen, "b")).toBe(false);
  });
});
