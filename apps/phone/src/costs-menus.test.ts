import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const www = join(dirname(fileURLToPath(import.meta.url)), "..", "www");
const settings = readFileSync(join(www, "settings-sheet.js"), "utf8");
const costs = readFileSync(join(www, "costs-sheet.js"), "utf8");
const boot = readFileSync(join(www, "boot.js"), "utf8");

describe("Budget and Leaderboard are their own Settings menus", () => {
  it("the Models group lists a Budget row and a Leaderboard row, and no Costs row", () => {
    expect(settings).toContain('["Budget", "monthly cap, cloud cap, quiet hours", "models"');
    expect(settings).toContain('["Leaderboard", "spend and usage by repo, chat and bot", "models"');
    expect(settings).not.toContain('["Costs"');
    expect(settings).toMatch(/row\("budget", "Budget", costsValue/);
    expect(settings).toMatch(/row\("leaderboard", "Leaderboard"\)/);
  });

  it("each row opens its own sheet, and the Costs handler is gone", () => {
    expect(settings).toMatch(/budget: o\.onBudget/);
    expect(settings).toMatch(/leaderboard: o\.onLeaderboard/);
    expect(boot).toMatch(/onBudget: \(\) => openCostsSheet\("budget"\)/);
    expect(boot).toMatch(/onLeaderboard: \(\) => openCostsSheet\("leaderboard"\)/);
    expect(boot).not.toMatch(/onCosts:/);
  });

  it("neither sheet carries a tab strip that switches to the other", () => {
    expect(costs).not.toMatch(/data-costs-tab/);
    expect(costs).toMatch(/budget: "Budget"/);
    expect(costs).toMatch(/leaderboard: "Leaderboard"/);
  });

  it("each sheet has its own menu key, so Back returns to Settings from either", () => {
    expect(costs).toMatch(/\{ key: activeTab \}/);
  });
});
