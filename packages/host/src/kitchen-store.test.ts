import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addGroceryItem,
  addPantryItem,
  clearCheckedGrocery,
  deleteCookbookRecipe,
  expiringPantryItems,
  importRecipeFromUrl,
  ingestShopperPrices,
  kitchenPromptSummary,
  lookupOpenFoodFactsBarcode,
  lowestPricesByItem,
  parseRecipeJsonLd,
  saveCookbookRecipe,
  setKitchenBudget,
  summarizeGrocery,
  toggleGroceryItem,
} from "./kitchen-store.js";

let home = "";
let savedHome: string | undefined;

beforeEach(() => {
  savedHome = process.env.IRIS_HOME;
  home = mkdtempSync(join(tmpdir(), "iris-kitchen-"));
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (savedHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = savedHome;
  rmSync(home, { recursive: true, force: true });
});

describe("kitchen-store (CB-03..CB-07)", () => {
  it("parses PR shopper prices and identifies the cheapest store across Pueblo, Amigo, Costco, Selectos", () => {
    ingestShopperPrices("Chicken breast $3.99/lb\nArroz Rico 5lb - $5.99", "Pueblo");
    ingestShopperPrices("Chicken breast $3.29/lb\nArroz Rico 5lb: $6.49", "Amigo");
    const best = lowestPricesByItem();
    const chicken = best.find((b) => b.key === "chicken breast");
    const rice = best.find((b) => b.key === "arroz rico 5lb");
    expect(chicken?.bestStore).toBe("Amigo");
    expect(chicken?.bestPriceUsd).toBe(3.29);
    expect(rice?.bestStore).toBe("Pueblo");
    expect(kitchenPromptSummary()).toContain("Amigo");
    expect(kitchenPromptSummary()).toContain("Selectos");
  });

  it("tracks shared grocery list, budget, expense split, and clearing checked items", () => {
    setKitchenBudget(100);
    const items = addGroceryItem({
      name: "Chicken breast",
      qty: 2,
      store: "Amigo",
      estPriceUsd: 6,
    });
    toggleGroceryItem(items[0]!.id, "Her");
    addGroceryItem({ name: "Plátanos", qty: 1, store: "Selectos", estPriceUsd: 3 });
    const sum = summarizeGrocery();
    expect(sum.estimatedTotal).toBe(15);
    expect(sum.checkedTotal).toBe(12);
    expect(sum.remainingUsd).toBe(85);
    expect(sum.paidBy.Her).toBe(12);
    expect(clearCheckedGrocery()).toHaveLength(1);
  });

  it("detects expiring pantry items and queries Open Food Facts barcodes", async () => {
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    addPantryItem({ name: "Milk", qty: "1", unit: "gal", expiresAt: soon });
    expect(expiringPantryItems(5)).toHaveLength(1);
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        status: 1,
        product: { product_name: "Arroz Jazmín", brands: "Rico", quantity: "5 lb" },
      }),
    });
    const out = await lookupOpenFoodFactsBarcode(
      "0123456789012",
      fakeFetch as unknown as typeof fetch,
    );
    expect(out.ok).toBe(true);
    expect(out.name).toBe("Arroz Jazmín");
  });

  it("saves cookbook recipes, parses JSON-LD, and blocks loopback URLs (SSRF)", async () => {
    const list = saveCookbookRecipe({
      title: "Arroz con Gandules",
      steps: [{ text: "Simmer 20 minutes", timerSeconds: 1200 }],
    });
    expect(list).toHaveLength(1);
    expect(deleteCookbookRecipe(list[0]!.id)).toHaveLength(0);

    const html = `<script type="application/ld+json">${JSON.stringify({
      "@type": "Recipe",
      name: "Mofongo",
      recipeYield: "2 servings",
      recipeInstructions: [{ text: "Fry plantains 4 minutes" }],
    })}</script>`;
    const parsed = parseRecipeJsonLd(html, "https://example.com/mofongo");
    expect(parsed?.title).toBe("Mofongo");
    expect(parsed?.steps[0]?.timerSeconds).toBe(240);

    const blocked = await importRecipeFromUrl("http://127.0.0.1:8080/secret");
    expect(blocked.ok).toBe(false);
  });
});
