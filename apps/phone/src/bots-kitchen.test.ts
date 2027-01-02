import { describe, expect, it } from "vitest";
import {
  convertKitchenUnit,
  extractRecipeCards,
  formatCountdown,
  kitchenCardsHtml,
  parseDurationSeconds,
  scaleServingsLabel,
  stripRecipeFences,
} from "../www/bots-kitchen.js";
import { kitchenPanelHtml } from "../www/kitchen-panel.js";
import { messageHtml } from "../www/bots-thread-html.js";

describe("bots-kitchen recipe parser & renderer", () => {
  it("parses durations across seconds, minutes, ranges, and hours", () => {
    expect(parseDurationSeconds("Set a 5 minute timer")).toBe(300);
    expect(parseDurationSeconds("Simmer 12-15 mins until thick")).toBe(720);
    expect(parseDurationSeconds("Rest 30 seconds")).toBe(30);
    expect(parseDurationSeconds("Roast for 1.5 hours")).toBe(5400);
    expect(parseDurationSeconds("Chop the parsley")).toBe(0);
  });

  it("formats countdown values as MM:SS or H:MM:SS", () => {
    expect(formatCountdown(0)).toBe("00:00");
    expect(formatCountdown(59.2)).toBe("01:00");
    expect(formatCountdown(300)).toBe("05:00");
    expect(formatCountdown(3665)).toBe("1:01:05");
  });

  it("extracts fenced iris-recipe JSON cards and strips raw fences from prose", () => {
    const reply =
      "Tonight's dinner under budget:\n\n```iris-recipe\n" +
      JSON.stringify({
        title: "Garlic Lemon Pasta",
        servings: "2 servings",
        budgetUsd: 11.4,
        storeSummary: "Aldi pasta + Kroger garlic",
        steps: [
          { text: "Boil salted water in a large pot.", timerSeconds: 0 },
          { text: "Simmer sauce for 5 minutes.", timerSeconds: 300 },
        ],
      }) +
      "\n```\nEnjoy!";
    const cards = extractRecipeCards(reply);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.title).toBe("Garlic Lemon Pasta");
    expect(cards[0]?.steps[1]?.timerSeconds).toBe(300);
    expect(stripRecipeFences(reply)).not.toContain("iris-recipe");
    const html = kitchenCardsHtml(reply, 3);
    expect(html).toContain('data-km-act="next"');
    expect(html).toContain("Next Step →");
    expect(html).toContain("Aldi pasta + Kroger garlic");
    const msg = messageHtml({ role: "bot", text: reply, ts: 1700000000000 }, 3, {
      id: "chef-1",
      name: "Chef Bot",
    });
    expect(msg).toContain("kmCard");
    expect(msg).not.toContain("```iris-recipe");
  });

  it("falls back to numbered Markdown steps when cooking cues are present", () => {
    const reply =
      "### Sheet-Pan Chicken Recipe\n1. Preheat oven to 425F.\n2. Bake chicken for 25 minutes until golden.";
    const cards = extractRecipeCards(reply);
    expect(cards).toHaveLength(1);
    expect(cards[0]?.title).toBe("Sheet-Pan Chicken Recipe");
    expect(cards[0]?.steps).toHaveLength(2);
    expect(cards[0]?.steps[1]?.timerSeconds).toBe(1500);
  });

  it("does not turn non-cooking numbered lists into Kitchen Mode cards", () => {
    const reply = "### Top 2 Git Tips\n1. Run git status.\n2. Review git diff.";
    expect(extractRecipeCards(reply)).toEqual([]);
    expect(kitchenCardsHtml(reply, 0)).toBe("");
  });

  it("scales servings, converts units, and renders all four Kitchen Panel tabs", () => {
    expect(scaleServingsLabel("2 servings", 2)).toBe("4 servings");
    expect(scaleServingsLabel("4 servings", 0.5)).toBe("2 servings");
    expect(convertKitchenUnit(1, "oz")).toBe("28.3 g");
    expect(convertKitchenUnit(1, "cup")).toBe("237 ml");
    expect(convertKitchenUnit(350, "f")).toBe("177 °C");
    for (const tab of ["grocery", "prices", "pantry", "cookbook"]) {
      const html = kitchenPanelHtml(null, tab);
      expect(html).toContain("Shared Kitchen (Puerto Rico)");
    }
    const prices = kitchenPanelHtml(null, "prices");
    expect(prices).toContain("Pueblo");
    expect(prices).toContain("Amigo");
    expect(prices).toContain("Costco");
    expect(prices).toContain("Selectos");
  });
});
