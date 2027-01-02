/**
 * Chef Bot collaborative Kitchen Panel (CB-03..CB-08):
 * - Grocery List (aisles, PR stores Pueblo/Amigo/Costco/Selectos, budget, expense split, HA sync)
 * - PR Store Prices (paste shopper/receipt lines, cheapest-store comparison, public circular links)
 * - Pantry & Barcode Lookup (on-hand items, <=5d expiry warning, Open Food Facts ODbL API)
 * - Cookbook (saved recipes with one-tap Cook now + JSON-LD URL import)
 */
import { escHtml as esc } from "./bots-tab-form.js";

export const PR_STORES = ["Pueblo", "Amigo", "Costco", "Selectos"];
const PR_CIRCULAR_LINKS = [
  { name: "Pueblo", url: "https://www.puebloweb.com" },
  { name: "Amigo", url: "https://www.amigo.com" },
  { name: "Shop.pr (Selectos/Amigo)", url: "https://shop.pr" },
  { name: "GoToShoppersPR", url: "https://gotoshopperspr.com" },
];

export function kitchenPanelHtml(state, activeSub = "grocery", statusMsg = "") {
  const s = state || {
    budgetUsd: 120,
    grocery: [],
    grocerySummary: { budgetUsd: 120, estimatedTotal: 0, checkedTotal: 0, remainingUsd: 120, byStore: {}, paidBy: {} },
    cheapest: [],
    pantry: [],
    expiringSoon: [],
    cookbook: [],
  };
  const tabs = [
    ["grocery", `🛒 Grocery (${(s.grocery || []).filter((g) => !g.checked).length})`],
    ["prices", `🏷️ PR Prices (${(s.cheapest || []).length})`],
    ["pantry", `🥫 Pantry (${(s.pantry || []).length})`],
    ["cookbook", `📖 Cookbook (${(s.cookbook || []).length})`],
  ];
  const tabBar = tabs
    .map(
      ([id, label]) =>
        `<button type="button" class="uxSegBtn${activeSub === id ? " on" : ""}" data-kp-tab="${id}">${label}</button>`,
    )
    .join("");
  let body = "";
  if (activeSub === "grocery") {
    const sum = s.grocerySummary || {};
    const pct = sum.budgetUsd ? Math.min(100, Math.round(((sum.estimatedTotal || 0) / sum.budgetUsd) * 100)) : 0;
    const storeChips = Object.entries(sum.byStore || {})
      .map(([k, v]) => `<span class="uxBadge">${esc(k)}: $${Number(v).toFixed(2)}</span>`)
      .join("");
    const splitChips = Object.entries(sum.paidBy || {})
      .map(([k, v]) => `<span class="uxBadge ok">${esc(k)} paid $${Number(v).toFixed(2)}</span>`)
      .join("");
    const byAisle = new Map();
    for (const g of s.grocery || []) {
      const a = g.aisle || "Other";
      byAisle.set(a, [...(byAisle.get(a) || []), g]);
    }
    const groups = [...byAisle.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(
        ([aisle, items]) =>
          `<div class="kpGroup"><div class="uxGroupHead">${esc(aisle)}</div>` +
          items
            .map(
              (g) =>
                `<div class="kpRow${g.checked ? " done" : ""}">` +
                `<button type="button" class="kpCheck" data-kp-toggle="${esc(g.id)}" aria-label="Toggle ${esc(g.name)}">${g.checked ? "☑" : "☐"}</button>` +
                `<span class="kpName">${esc(g.name)} <small class="hint">${g.qty} ${esc(g.unit)} · ${esc(g.store)}${g.estPriceUsd != null ? ` · $${Number(g.estPriceUsd).toFixed(2)}` : ""}</small></span>` +
                `<button type="button" class="kpDel" data-kp-gdel="${esc(g.id)}" aria-label="Remove ${esc(g.name)}">✕</button>` +
                `</div>`,
            )
            .join("") +
          `</div>`,
      )
      .join("");
    body =
      `<div class="kpBudget">` +
      `<div class="dsMeta"><b>Weekly Budget: $${Number(sum.budgetUsd || 120).toFixed(2)}</b>` +
      `<small class="hint">Est. $${Number(sum.estimatedTotal || 0).toFixed(2)} · Left $${Number(sum.remainingUsd ?? 120).toFixed(2)}</small></div>` +
      `<div class="uxMeter"><span style="width:${pct}%"></span></div>` +
      `<div class="uxPillWrap">${storeChips}${splitChips}</div>` +
      `<div class="dsControls">` +
      `<input id="kpBudgetIn" type="number" step="5" min="10" class="uxInput dsSel" value="${Number(sum.budgetUsd || 120)}" aria-label="Weekly budget USD">` +
      `<button type="button" class="uxInlineBtn" data-kp-act="setBudget">Set $</button>` +
      `<input id="kpWhoIn" class="uxInput dsSel" placeholder="Who paid (e.g. Me / Her)" aria-label="Who paid">` +
      `</div></div>` +
      `<div class="dsControls">` +
      `<input id="kpGName" class="uxInput dsSel" placeholder="Add grocery item">` +
      `<select id="kpGStore" class="uxInput dsSel">${PR_STORES.map((st) => `<option>${st}</option>`).join("")}</select>` +
      `<input id="kpGPrice" type="number" step="0.01" class="uxInput dsSel" placeholder="$ est">` +
      `<button type="button" class="uxInlineBtn primary" data-kp-act="addGrocery">Add</button>` +
      `</div>` +
      (groups || `<p class="hint">Your shared grocery list is empty. Add items above!</p>`) +
      `<div class="dsControls">` +
      `<button type="button" class="uxInlineBtn" data-kp-act="clearChecked">Clear checked</button>` +
      `<button type="button" class="uxInlineBtn" data-kp-act="syncHa">Send to Home Assistant</button>` +
      `</div>`;
  } else if (activeSub === "prices") {
    const links = PR_CIRCULAR_LINKS.map(
      (l) => `<a class="botLink" href="${l.url}" target="_blank" rel="noopener noreferrer">${esc(l.name)}</a>`,
    ).join(" · ");
    const rows = (s.cheapest || [])
      .map(
        (c) =>
          `<div class="kpRow"><span class="kpName"><b>${esc(c.item)}</b> — $${Number(c.bestPriceUsd).toFixed(2)}/${esc(c.unit)} ` +
          `<small class="hint">best at ${esc(c.bestStore)} (${(c.allStores || []).map((a) => `${a.store} $${Number(a.priceUsd).toFixed(2)}`).join(", ")})</small></span></div>`,
      )
      .join("");
    body =
      `<p class="hint">No official open APIs exist for PR stores, so paste weekly shopper lines or receipt OCR text below (no bot-guard bypass). Circulars: ${links}</p>` +
      `<select id="kpPStore" class="uxInput">${PR_STORES.map((st) => `<option>${st}</option>`).join("")}</select>` +
      `<textarea id="kpPText" rows="3" class="uxInput" placeholder="Chicken breast $3.49/lb&#10;Arroz Rico 5lb - $5.99"></textarea>` +
      `<button type="button" class="uxPrimaryBtn" data-kp-act="ingestPrices">Save PR Prices</button>` +
      (rows || `<p class="hint">No saved PR store prices yet.</p>`);
  } else if (activeSub === "pantry") {
    const warn = (s.expiringSoon || []).length
      ? `<div class="uxNotice"><b>Use soon:</b> ${s.expiringSoon.map((p) => esc(p.name)).join(", ")}</div>`
      : "";
    const rows = (s.pantry || [])
      .map(
        (p) =>
          `<div class="kpRow"><span class="kpName"><b>${esc(p.name)}</b> <small class="hint">${esc(p.qty)} ${esc(p.unit)}${p.expiresAt ? ` · exp ${esc(p.expiresAt)}` : ""}</small></span>` +
          `<button type="button" class="kpDel" data-kp-pdel="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button></div>`,
      )
      .join("");
    body =
      warn +
      `<div class="dsControls">` +
      `<input id="kpBarcode" class="uxInput dsSel" placeholder="Barcode (Open Food Facts)">` +
      `<button type="button" class="uxInlineBtn" data-kp-act="lookupBarcode">Lookup</button>` +
      `</div>` +
      `<div class="dsControls">` +
      `<input id="kpPantryName" class="uxInput dsSel" placeholder="Pantry item">` +
      `<input id="kpPantryQty" class="uxInput dsSel" placeholder="Qty (e.g. 2 bags)">` +
      `<input id="kpPantryExp" type="date" class="uxInput dsSel" aria-label="Expiry date">` +
      `<button type="button" class="uxInlineBtn primary" data-kp-act="addPantry">Add</button>` +
      `</div>` +
      (rows || `<p class="hint">Pantry is empty. Add staples so Chef Bot avoids buying duplicates.</p>`);
  } else {
    const rows = (s.cookbook || [])
      .map(
        (r) =>
          `<div class="kpRow"><span class="kpName"><b>${esc(r.title)}</b> <small class="hint">${r.steps?.length || 0} steps${r.servings ? ` · ${esc(r.servings)}` : ""}</small></span>` +
          `<button type="button" class="uxInlineBtn" data-kp-cook="${esc(r.id)}">Cook</button>` +
          `<button type="button" class="kpDel" data-kp-rdel="${esc(r.id)}" aria-label="Delete ${esc(r.title)}">✕</button></div>`,
      )
      .join("");
    body =
      `<div class="dsControls">` +
      `<input id="kpUrlIn" class="uxInput dsSel" placeholder="https://... recipe URL (schema.org)">` +
      `<button type="button" class="uxInlineBtn primary" data-kp-act="importUrl">Import</button>` +
      `</div>` +
      (rows || `<p class="hint">No saved recipes yet. Tap Save on any Kitchen Mode card or import a URL above.</p>`);
  }
  return (
    `<section class="kpDrawer" aria-label="Kitchen Workspace">` +
    `<div class="dsMeta"><b>🧺 Shared Kitchen (Puerto Rico)</b>` +
    `<button type="button" class="kpDel" data-kp-act="close" aria-label="Close kitchen panel">✕</button></div>` +
    `<div class="uxSeg" role="tablist">${tabBar}</div>` +
    (statusMsg ? `<div class="hint">${esc(statusMsg)}</div>` : "") +
    `<div class="kpBody">${body}</div>` +
    `</section>`
  );
}
