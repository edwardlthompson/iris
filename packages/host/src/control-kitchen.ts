import { callHaService, resolveHaConfig } from "./connectors/home-assistant.js";
import {
  addGroceryItem,
  addPantryItem,
  clearCheckedGrocery,
  deleteCookbookRecipe,
  getKitchenSnapshot,
  importRecipeFromUrl,
  ingestShopperPrices,
  listGrocery,
  lookupOpenFoodFactsBarcode,
  removeGroceryItem,
  removePantryItem,
  saveCookbookRecipe,
  setKitchenBudget,
  toggleGroceryItem,
  type CookbookStep,
} from "./kitchen-store.js";

export type KitchenMsg =
  | { type: "kitchen_state_get" }
  | { type: "kitchen_budget_set"; budgetUsd?: number }
  | { type: "kitchen_price_ingest"; text?: string; store?: string; source?: string }
  | {
      type: "kitchen_grocery_add";
      name?: string;
      qty?: number;
      unit?: string;
      aisle?: string;
      store?: string;
      estPriceUsd?: number | null;
      addedBy?: string;
    }
  | { type: "kitchen_grocery_toggle"; id?: string; paidBy?: string }
  | { type: "kitchen_grocery_remove"; id?: string }
  | { type: "kitchen_grocery_clear" }
  | {
      type: "kitchen_pantry_add";
      name?: string;
      qty?: string;
      unit?: string;
      expiresAt?: string;
      barcode?: string;
    }
  | { type: "kitchen_pantry_remove"; id?: string }
  | { type: "kitchen_barcode_lookup"; barcode?: string }
  | {
      type: "kitchen_recipe_save";
      title?: string;
      servings?: string;
      budgetUsd?: number | null;
      storeSummary?: string;
      steps?: CookbookStep[];
    }
  | { type: "kitchen_recipe_delete"; id?: string }
  | { type: "kitchen_recipe_import_url"; url?: string }
  | { type: "kitchen_ha_sync"; entityId?: string }
  | { type: "kitchen_timer_alert"; title?: string; stepText?: string };

/** Handle collaborative Chef Bot / Kitchen Mode messages (CB-03..CB-08). */
export async function handleKitchenMessage(
  raw: Record<string, unknown>,
  reply: (msg: Record<string, unknown>) => void,
  broadcastAll: (msg: Record<string, unknown>) => void,
): Promise<boolean> {
  const m = raw as KitchenMsg;
  const pushState = () => {
    const msg = { type: "kitchen_state", ...getKitchenSnapshot() };
    reply(msg);
    broadcastAll(msg);
  };
  switch (m.type) {
    case "kitchen_state_get":
      reply({ type: "kitchen_state", ...getKitchenSnapshot() });
      return true;
    case "kitchen_budget_set":
      if (Number.isFinite(Number(m.budgetUsd))) setKitchenBudget(Number(m.budgetUsd));
      pushState();
      return true;
    case "kitchen_price_ingest": {
      const res = ingestShopperPrices(String(m.text || ""), m.store, m.source || "shopper");
      reply({ type: "kitchen_price_ingest_result", addedCount: res.added.length });
      pushState();
      return true;
    }
    case "kitchen_grocery_add":
      addGroceryItem({
        name: String(m.name || ""),
        qty: m.qty,
        unit: m.unit,
        aisle: m.aisle,
        store: m.store,
        estPriceUsd: m.estPriceUsd,
        addedBy: m.addedBy,
      });
      pushState();
      return true;
    case "kitchen_grocery_toggle":
      toggleGroceryItem(String(m.id || ""), m.paidBy);
      pushState();
      return true;
    case "kitchen_grocery_remove":
      removeGroceryItem(String(m.id || ""));
      pushState();
      return true;
    case "kitchen_grocery_clear":
      clearCheckedGrocery();
      pushState();
      return true;
    case "kitchen_pantry_add":
      addPantryItem({
        name: String(m.name || ""),
        qty: m.qty,
        unit: m.unit,
        expiresAt: m.expiresAt,
        barcode: m.barcode,
      });
      pushState();
      return true;
    case "kitchen_pantry_remove":
      removePantryItem(String(m.id || ""));
      pushState();
      return true;
    case "kitchen_barcode_lookup": {
      const out = await lookupOpenFoodFactsBarcode(String(m.barcode || ""));
      reply({ type: "kitchen_barcode_result", barcode: String(m.barcode || ""), ...out });
      return true;
    }
    case "kitchen_recipe_save":
      saveCookbookRecipe({
        title: String(m.title || ""),
        servings: m.servings,
        budgetUsd: m.budgetUsd,
        storeSummary: m.storeSummary,
        steps: Array.isArray(m.steps) ? m.steps : [],
      });
      pushState();
      return true;
    case "kitchen_recipe_delete":
      deleteCookbookRecipe(String(m.id || ""));
      pushState();
      return true;
    case "kitchen_recipe_import_url": {
      const out = await importRecipeFromUrl(String(m.url || ""));
      reply({ type: "kitchen_recipe_import_result", ok: out.ok, error: out.error });
      if (out.ok) pushState();
      return true;
    }
    case "kitchen_ha_sync": {
      const cfg = resolveHaConfig();
      if (!cfg) {
        reply({
          type: "kitchen_ha_sync_result",
          ok: false,
          error: "Home Assistant is not configured (set HA_URL and HA_TOKEN).",
        });
        return true;
      }
      const entityId = String(m.entityId || "todo.shopping_list");
      const open = listGrocery().filter((g) => !g.checked);
      let pushed = 0;
      for (const g of open.slice(0, 40)) {
        const res = await callHaService(cfg, {
          domain: "todo",
          service: "add_item",
          entityId,
          data: { item: `${g.name} (${g.qty} ${g.unit} · ${g.store})` },
          approved: true,
        });
        if (res.ok) pushed += 1;
      }
      reply({ type: "kitchen_ha_sync_result", ok: true, pushed, total: open.length });
      return true;
    }
    case "kitchen_timer_alert":
      broadcastAll({
        type: "kitchen_timer_alert",
        title: String(m.title || "Kitchen Timer").slice(0, 80),
        stepText: String(m.stepText || "Time's up!").slice(0, 140),
        ts: Date.now(),
      });
      return true;
    default:
      return false;
  }
}
