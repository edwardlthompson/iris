import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { botCapRemainingLabel, parseMonthlyCapInput, renderBotForm } from "../www/bots-tab-form.js";
import { messageHtml } from "../www/bots-thread-html.js";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const botsTab = readFileSync(join(www, "bots-tab.js"), "utf8");

describe("per-bot spend cap phone controls (S87-02)", () => {
  it("formats remaining budget and cap-hit labels", () => {
    expect(botCapRemainingLabel({ monthlyCapUsd: null }, 1)).toBe("");
    expect(botCapRemainingLabel({ monthlyCapUsd: 2 }, 0.75)).toBe("$1.25 left of $2.00");
    expect(botCapRemainingLabel({ monthlyCapUsd: 2 }, 2)).toBe("held by budget ($2.00 cap)");
  });

  it("parses blank cap as null to clear, positive numbers, and ignores invalid values", () => {
    expect(parseMonthlyCapInput("")).toBeNull();
    expect(parseMonthlyCapInput("  ")).toBeNull();
    expect(parseMonthlyCapInput("5.25")).toBe(5.25);
    expect(parseMonthlyCapInput("0")).toBeUndefined();
    expect(parseMonthlyCapInput("-2")).toBeUndefined();
    expect(parseMonthlyCapInput("abc")).toBeUndefined();
  });

  it("renders monthly cap input in the bot form and remaining/raise controls", () => {
    const html = renderBotForm(
      { isNew: false, bot: { name: "Scout", systemPrompt: "x", monthlyCapUsd: 5 }, sched: null },
      [],
    );
    expect(html).toContain('id="btMonthlyCap"');
    expect(html).toContain('value="5"');
    expect(botsTab).toContain("botCapRemainingLabel(");
    expect(botsTab).toContain('act === "raiseCap"');
  });

  it("renders held by budget reason and Raise button on cap-hit thread messages", () => {
    const html = messageHtml(
      {
        role: "bot",
        text: "Held by budget: Scout reached its $2.00 monthly spend cap ($2.00 spent).",
        ts: Date.now(),
      },
      0,
      { id: "b1", name: "Scout" },
    );
    expect(html).toContain("held by budget");
    expect(html).toContain('data-bt="raiseCap"');
    expect(html).toContain('data-id="b1"');
    expect(html).toContain("Raise");
  });
});
