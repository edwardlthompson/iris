import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { atomicWriteJson, safeReadJson } from "./atomic-store.js";
import { irisHome } from "./iris-home.js";

/** Supported Puerto Rico grocery stores for Chef Bot (CB-03/04/05). */
export const PR_STORES = ["Pueblo", "Amigo", "Costco", "Selectos"] as const;
export type PrStore = (typeof PR_STORES)[number];

export function normalizePrStore(raw: unknown): PrStore {
  const s = String(raw || "")
    .trim()
    .toLowerCase();
  if (s.includes("amigo")) return "Amigo";
  if (s.includes("costco")) return "Costco";
  if (s.includes("selectos")) return "Selectos";
  return "Pueblo";
}

export interface PriceEntry {
  id: string;
  item: string;
  key: string;
  store: PrStore;
  priceUsd: number;
  unit: string;
  source: string;
  at: number;
}

export interface GroceryItem {
  id: string;
  name: string;
  qty: number;
  unit: string;
  aisle: string;
  store: PrStore;
  estPriceUsd: number | null;
  checked: boolean;
  paidBy?: string | undefined;
  addedBy?: string | undefined;
  updatedAt: number;
}

export interface PantryItem {
  id: string;
  name: string;
  qty: string;
  unit: string;
  expiresAt?: string | undefined;
  barcode?: string | undefined;
  updatedAt: number;
}

export interface CookbookStep {
  text: string;
  timerSeconds: number;
  timerLabel?: string | undefined;
}

export interface CookbookRecipe {
  id: string;
  title: string;
  servings?: string | undefined;
  budgetUsd?: number | null | undefined;
  storeSummary?: string | undefined;
  sourceUrl?: string | undefined;
  steps: CookbookStep[];
  savedAt: number;
}

export interface KitchenState {
  budgetUsd: number;
  prices: PriceEntry[];
  grocery: GroceryItem[];
  pantry: PantryItem[];
  cookbook: CookbookRecipe[];
}

function kitchenDir(): string {
  return join(irisHome(), "kitchen");
}
const pricesFile = () => join(kitchenDir(), "prices.json");
const groceryFile = () => join(kitchenDir(), "grocery.json");
const pantryFile = () => join(kitchenDir(), "pantry.json");
const cookbookFile = () => join(kitchenDir(), "cookbook.json");
const metaFile = () => join(kitchenDir(), "meta.json");

const newId = () => randomBytes(4).toString("hex");
const normKey = (name: string) =>
  String(name || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

export function readKitchenBudget(): number {
  const m = safeReadJson<{ budgetUsd?: number }>(metaFile(), {});
  return typeof m.budgetUsd === "number" && Number.isFinite(m.budgetUsd) && m.budgetUsd > 0
    ? m.budgetUsd
    : 120;
}

export function setKitchenBudget(budgetUsd: number): number {
  const v = Math.max(10, Math.min(2000, Math.round(Number(budgetUsd) * 100) / 100));
  atomicWriteJson(metaFile(), { budgetUsd: v });
  return v;
}

export const listPrices = (): PriceEntry[] => safeReadJson<PriceEntry[]>(pricesFile(), []);
export const listGrocery = (): GroceryItem[] => safeReadJson<GroceryItem[]>(groceryFile(), []);
export const listPantry = (): PantryItem[] => safeReadJson<PantryItem[]>(pantryFile(), []);
export const listCookbook = (): CookbookRecipe[] =>
  safeReadJson<CookbookRecipe[]>(cookbookFile(), []);

/**
 * Parse pasted weekly shopper text / OCR output lines such as:
 *   "Chicken breast $3.49/lb"
 *   "Arroz Rico 5lb - $5.99"
 *   "Leche fresca 1 gal: 4.89"
 */
export function parseShopperPrices(
  rawText: string,
  storeRaw: unknown,
  source = "shopper",
  now = Date.now(),
): PriceEntry[] {
  const store = normalizePrStore(storeRaw);
  const out: PriceEntry[] = [];
  for (const rawLine of String(rawText || "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.length < 4) continue;
    const m =
      /^(.{2,64}?)\s*[-:–—]?\s*\$?\s*(\d{1,3}(?:\.\d{1,2})?)\s*(?:\/\s*([a-zA-Z0-9 .]+))?$/.exec(
        line,
      );
    if (!m) continue;
    const item = m[1]!.replace(/[-:–—\s]+$/, "").trim();
    const price = Number(m[2]);
    if (!item || !Number.isFinite(price) || price <= 0 || price > 500) continue;
    const unit = (m[3] || "ea").trim().slice(0, 16);
    out.push({
      id: newId(),
      item: item.slice(0, 72),
      key: normKey(item),
      store,
      priceUsd: Math.round(price * 100) / 100,
      unit,
      source: source.slice(0, 40),
      at: now,
    });
  }
  return out;
}

/** Append parsed price observations while keeping the newest 500 records for price-history tracking. */
export function ingestShopperPrices(
  rawText: string,
  storeRaw: unknown,
  source = "shopper",
): { added: PriceEntry[]; prices: PriceEntry[] } {
  const added = parseShopperPrices(rawText, storeRaw, source);
  const merged = [...added, ...listPrices()].slice(0, 500);
  atomicWriteJson(pricesFile(), merged);
  return { added, prices: merged };
}

/** Return the cheapest latest observation per normalized item key across PR stores. */
export function lowestPricesByItem(prices = listPrices()): Array<{
  item: string;
  key: string;
  bestStore: PrStore;
  bestPriceUsd: number;
  unit: string;
  seenAt: number;
  allStores: Array<{ store: PrStore; priceUsd: number; unit: string }>;
}> {
  const latestPerStore = new Map<string, PriceEntry>();
  for (const p of [...prices].sort((a, b) => b.at - a.at)) {
    const k = `${p.key}::${p.store}`;
    if (!latestPerStore.has(k)) latestPerStore.set(k, p);
  }
  const byKey = new Map<string, PriceEntry[]>();
  for (const entry of latestPerStore.values()) {
    const arr = byKey.get(entry.key) ?? [];
    arr.push(entry);
    byKey.set(entry.key, arr);
  }
  return [...byKey.entries()]
    .map(([key, rows]) => {
      rows.sort((a, b) => a.priceUsd - b.priceUsd);
      const best = rows[0]!;
      return {
        item: best.item,
        key,
        bestStore: best.store,
        bestPriceUsd: best.priceUsd,
        unit: best.unit,
        seenAt: best.at,
        allStores: rows.map((r) => ({ store: r.store, priceUsd: r.priceUsd, unit: r.unit })),
      };
    })
    .sort((a, b) => a.item.localeCompare(b.item));
}

export function guessAisle(name: string): string {
  const s = name.toLowerCase();
  if (/chicken|beef|pork|steak|fish|salmon|shrimp|bacon|sausage|turkey|pollo|carne/.test(s))
    return "Meat & Seafood";
  if (/milk|cheese|yogurt|butter|cream|egg|leche|queso|huevo/.test(s)) return "Dairy & Eggs";
  if (
    /lettuce|tomato|onion|garlic|lemon|lime|cilantro|pepper|potato|banana|plantain|apple|avocado|pl[aá]tano|ajo/.test(
      s,
    )
  )
    return "Produce";
  if (/rice|beans|pasta|flour|oil|sugar|salt|sauce|bread|cereal|arroz|habichuela|aceite/.test(s))
    return "Pantry";
  if (/frozen|ice cream|peas/.test(s)) return "Frozen";
  return "Other";
}

export function addGroceryItem(input: {
  name: string;
  qty?: number | undefined;
  unit?: string | undefined;
  aisle?: string | undefined;
  store?: string | undefined;
  estPriceUsd?: number | null | undefined;
  addedBy?: string | undefined;
}): GroceryItem[] {
  const name = String(input.name || "")
    .trim()
    .slice(0, 80);
  if (!name) return listGrocery();
  const list = listGrocery();
  list.push({
    id: newId(),
    name,
    qty: Number.isFinite(Number(input.qty)) && Number(input.qty) > 0 ? Number(input.qty) : 1,
    unit: String(input.unit || "ea")
      .trim()
      .slice(0, 16),
    aisle: String(input.aisle || guessAisle(name))
      .trim()
      .slice(0, 32),
    store: normalizePrStore(input.store),
    estPriceUsd:
      input.estPriceUsd != null && Number.isFinite(Number(input.estPriceUsd))
        ? Math.max(0, Math.round(Number(input.estPriceUsd) * 100) / 100)
        : null,
    checked: false,
    addedBy: input.addedBy?.slice(0, 40),
    updatedAt: Date.now(),
  });
  atomicWriteJson(groceryFile(), list.slice(-300));
  return list;
}

export function toggleGroceryItem(id: string, paidBy?: string): GroceryItem[] {
  const list = listGrocery();
  const hit = list.find((g) => g.id === id);
  if (hit) {
    hit.checked = !hit.checked;
    if (hit.checked && paidBy) hit.paidBy = paidBy.slice(0, 40);
    if (!hit.checked) hit.paidBy = undefined;
    hit.updatedAt = Date.now();
    atomicWriteJson(groceryFile(), list);
  }
  return list;
}

export function removeGroceryItem(id: string): GroceryItem[] {
  const next = listGrocery().filter((g) => g.id !== id);
  atomicWriteJson(groceryFile(), next);
  return next;
}

export function clearCheckedGrocery(): GroceryItem[] {
  const next = listGrocery().filter((g) => !g.checked);
  atomicWriteJson(groceryFile(), next);
  return next;
}

export function summarizeGrocery(items = listGrocery(), budgetUsd = readKitchenBudget()) {
  let estimatedTotal = 0;
  let checkedTotal = 0;
  const byStore: Record<string, number> = {};
  const paidBy: Record<string, number> = {};
  for (const g of items) {
    const line = (g.estPriceUsd ?? 0) * g.qty;
    estimatedTotal += line;
    byStore[g.store] = (byStore[g.store] ?? 0) + line;
    if (g.checked) {
      checkedTotal += line;
      const who = g.paidBy || "Unassigned";
      paidBy[who] = (paidBy[who] ?? 0) + line;
    }
  }
  return {
    budgetUsd,
    estimatedTotal: Math.round(estimatedTotal * 100) / 100,
    checkedTotal: Math.round(checkedTotal * 100) / 100,
    remainingUsd: Math.round((budgetUsd - estimatedTotal) * 100) / 100,
    byStore,
    paidBy,
  };
}

export function addPantryItem(input: {
  name: string;
  qty?: string | undefined;
  unit?: string | undefined;
  expiresAt?: string | undefined;
  barcode?: string | undefined;
}): PantryItem[] {
  const name = String(input.name || "")
    .trim()
    .slice(0, 80);
  if (!name) return listPantry();
  const list = listPantry();
  list.push({
    id: newId(),
    name,
    qty: String(input.qty || "1")
      .trim()
      .slice(0, 20),
    unit: String(input.unit || "")
      .trim()
      .slice(0, 16),
    expiresAt: input.expiresAt?.trim() || undefined,
    barcode: input.barcode?.trim() || undefined,
    updatedAt: Date.now(),
  });
  atomicWriteJson(pantryFile(), list.slice(-400));
  return list;
}

export function removePantryItem(id: string): PantryItem[] {
  const next = listPantry().filter((p) => p.id !== id);
  atomicWriteJson(pantryFile(), next);
  return next;
}

export function expiringPantryItems(days = 5, now = Date.now()): PantryItem[] {
  const cutoff = now + days * 86_400_000;
  return listPantry().filter((p) => {
    if (!p.expiresAt) return false;
    const ms = Date.parse(p.expiresAt);
    return Number.isFinite(ms) && ms <= cutoff;
  });
}

/** Query Open Food Facts (ODbL open data) for product name & brand by barcode. */
export async function lookupOpenFoodFactsBarcode(
  barcode: string,
  fetchFn: typeof fetch = fetch,
): Promise<{ ok: boolean; name?: string; brand?: string; qty?: string; error?: string }> {
  const code = String(barcode || "").replace(/\D/g, "");
  if (code.length < 6 || code.length > 18)
    return { ok: false, error: "Enter a valid numeric barcode." };
  try {
    const res = await fetchFn(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
      { signal: AbortSignal.timeout(8_000), headers: { "user-agent": "IrisChefBot/1.0" } },
    );
    if (!res.ok) return { ok: false, error: `Open Food Facts HTTP ${res.status}` };
    const data = (await res.json()) as {
      status?: number;
      product?: { product_name?: string; brands?: string; quantity?: string };
    };
    if (data.status !== 1 || !data.product?.product_name) {
      return { ok: false, error: "Product not found in Open Food Facts." };
    }
    return {
      ok: true,
      name: data.product.product_name.trim(),
      brand: data.product.brands?.trim() || "",
      qty: data.product.quantity?.trim() || "",
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function saveCookbookRecipe(
  input: Omit<CookbookRecipe, "id" | "savedAt"> & { id?: string },
): CookbookRecipe[] {
  const title = String(input.title || "")
    .trim()
    .slice(0, 80);
  const steps = Array.isArray(input.steps)
    ? input.steps
        .map((s) => ({
          text: String(s?.text || "").trim(),
          timerSeconds: Math.max(0, Math.round(Number(s?.timerSeconds) || 0)),
          ...(s?.timerLabel ? { timerLabel: String(s.timerLabel).slice(0, 40) } : {}),
        }))
        .filter((s) => s.text)
    : [];
  if (!title || !steps.length) return listCookbook();
  const list = listCookbook().filter(
    (r) => r.id !== input.id && r.title.toLowerCase() !== title.toLowerCase(),
  );
  list.unshift({
    id: input.id || newId(),
    title,
    servings: input.servings?.slice(0, 24),
    budgetUsd: input.budgetUsd ?? null,
    storeSummary: input.storeSummary?.slice(0, 120),
    sourceUrl: input.sourceUrl?.slice(0, 300),
    steps,
    savedAt: Date.now(),
  });
  atomicWriteJson(cookbookFile(), list.slice(0, 200));
  return list;
}

export function deleteCookbookRecipe(id: string): CookbookRecipe[] {
  const next = listCookbook().filter((r) => r.id !== id);
  atomicWriteJson(cookbookFile(), next);
  return next;
}

function isSafePublicHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return false;
    const h = u.hostname.toLowerCase();
    if (
      h === "localhost" ||
      h === "127.0.0.1" ||
      h === "::1" ||
      h.endsWith(".local") ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/** Extract a schema.org Recipe from HTML JSON-LD (SSRF-safe public URLs only). */
export function parseRecipeJsonLd(
  html: string,
  sourceUrl?: string,
): Omit<CookbookRecipe, "id" | "savedAt"> | null {
  for (const m of String(html || "").matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  )) {
    try {
      const parsed = JSON.parse(m[1]!.trim()) as unknown;
      const nodes: Record<string, unknown>[] = [];
      const pushNode = (v: unknown) => {
        if (Array.isArray(v)) v.forEach(pushNode);
        else if (v && typeof v === "object") {
          const rec = v as Record<string, unknown>;
          nodes.push(rec);
          if (Array.isArray(rec["@graph"])) pushNode(rec["@graph"]);
        }
      };
      pushNode(parsed);
      const hit = nodes.find((n) => {
        const t = n["@type"];
        return t === "Recipe" || (Array.isArray(t) && t.includes("Recipe"));
      });
      if (!hit) continue;
      const rawSteps = Array.isArray(hit.recipeInstructions) ? hit.recipeInstructions : [];
      const steps: CookbookStep[] = rawSteps
        .map((st) => {
          const text =
            typeof st === "string"
              ? st
              : st && typeof st === "object"
                ? String((st as { text?: unknown }).text || "")
                : "";
          const dm = /\b(\d+)\s*(min|minute|minutes|sec|second|seconds|hr|hour|hours)\b/i.exec(
            text,
          );
          const mult = dm
            ? dm[2]!.toLowerCase().startsWith("h")
              ? 3600
              : dm[2]!.toLowerCase().startsWith("m")
                ? 60
                : 1
            : 0;
          return { text: text.trim(), timerSeconds: dm ? Number(dm[1]) * mult : 0 };
        })
        .filter((s) => s.text);
      const title = String(hit.name || "").trim();
      if (!title || !steps.length) continue;
      return {
        title,
        servings: hit.recipeYield
          ? String(Array.isArray(hit.recipeYield) ? hit.recipeYield[0] : hit.recipeYield)
          : undefined,
        sourceUrl,
        steps,
      };
    } catch {
      /* ignore malformed JSON-LD block */
    }
  }
  return null;
}

export async function importRecipeFromUrl(
  rawUrl: string,
  fetchFn: typeof fetch = fetch,
): Promise<{
  ok: boolean;
  recipe?: CookbookRecipe | undefined;
  cookbook?: CookbookRecipe[] | undefined;
  error?: string | undefined;
}> {
  const url = String(rawUrl || "").trim();
  if (!isSafePublicHttpUrl(url)) return { ok: false, error: "Enter a public http(s) recipe URL." };
  try {
    const res = await fetchFn(url, {
      signal: AbortSignal.timeout(10_000),
      headers: { "user-agent": "IrisChefBot/1.0" },
    });
    if (!res.ok) return { ok: false, error: `Fetch failed (HTTP ${res.status})` };
    const html = await res.text();
    const parsed = parseRecipeJsonLd(html.slice(0, 500_000), url);
    if (!parsed) return { ok: false, error: "No schema.org Recipe found on that page." };
    const cookbook = saveCookbookRecipe(parsed);
    return { ok: true, recipe: cookbook[0], cookbook };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function getKitchenSnapshot() {
  const budgetUsd = readKitchenBudget();
  const prices = listPrices();
  const grocery = listGrocery();
  const pantry = listPantry();
  const cookbook = listCookbook();
  return {
    stores: [...PR_STORES],
    budgetUsd,
    prices: prices.slice(0, 120),
    cheapest: lowestPricesByItem(prices).slice(0, 60),
    grocery,
    grocerySummary: summarizeGrocery(grocery, budgetUsd),
    pantry,
    expiringSoon: expiringPantryItems(5),
    cookbook,
  };
}

/** Compact context block injected into Chef Bot turns so it knows local PR prices, pantry & budget. */
export function kitchenPromptSummary(): string {
  const budget = readKitchenBudget();
  const best = lowestPricesByItem().slice(0, 12);
  const pantry = listPantry().slice(0, 20);
  const expiring = expiringPantryItems(5);
  const parts = [
    `[Kitchen Context] Weekly budget: $${budget.toFixed(2)}. Stores: ${PR_STORES.join(", ")}.`,
  ];
  if (pantry.length) parts.push(`Pantry on hand: ${pantry.map((p) => p.name).join(", ")}.`);
  if (expiring.length)
    parts.push(`Use soon (expiring <=5d): ${expiring.map((p) => p.name).join(", ")}.`);
  if (best.length) {
    parts.push(
      `Saved PR prices: ${best.map((b) => `${b.item} $${b.bestPriceUsd.toFixed(2)}/${b.unit} @ ${b.bestStore}`).join("; ")}.`,
    );
  }
  return parts.join(" ");
}
