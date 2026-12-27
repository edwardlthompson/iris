// Routing ladder settings page (opened from Settings → "Routing ladder"). Draws ladderPlanView() as a sheet. Every list is
// drawn as bars, highest score first: the same rows as the Model Ladder's routing list.
import { exportFileName } from "./export-file-name.js";
import { openSheet } from "./shell.js";
import { closeButtonHtml } from "./close-button.js";
import {
  isSourceOrderDragging,
  LEG_ORDER_KEY,
  cleanSourceOrder,
  orderStateMessage,
} from "./routing-source-order-model.js";
import {
  DEFAULT_RUNG_CATEGORY,
  combinedTierRows,
  ladderPlanView,
  orderedTierRows,
  pageRows,
  scoredRows,
} from "./ladder-plan-model.js";
import {
  ROUTING_ROW_CSS,
  drawRoutingPng,
  routingBarRowsHtml,
  routingPngLayout,
  tierLegendHtml,
} from "./ladder-routing-chart.js";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/** The two list toggles are remembered between visits, under their own key (the Model Ladder keeps its own). */
const PREFS_KEY = "iris.routingLadder.prefs";

function readPrefs() {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(PREFS_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

function writePrefs(prefs) {
  try {
    globalThis.localStorage?.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* a full or private store: the toggles still work until the app closes */
  }
}

const savedPrefs = readPrefs();
/** "Hide untested": the models with no AA score leave every list on the page. */
let hideUntested = savedPrefs.hideUntested === true;
/** "One list by score": the performance tiers merge into one list, highest score first, each row keeping its tier colour. */
let combinedList = savedPrefs.combinedList === true;
/** "Ladder rungs only": show only frontier models and local models beating the lowest frontier rung. */
let frontierOnly = savedPrefs.frontierOnly === true;
/** "My order": fourth list mode showing models in the owner's source order (S90-10). */
let myOrder = savedPrefs.myOrder === true;

function readSavedLegOrder() {
  try {
    return cleanSourceOrder(JSON.parse(globalThis.localStorage?.getItem(LEG_ORDER_KEY) || "null"));
  } catch {
    return cleanSourceOrder(null);
  }
}

/** The list options the page is drawn with, as the toggles stand. */
function pageOptions() {
  return { hideUntested, combinedList, frontierOnly, myOrder, legOrder: readSavedLegOrder() };
}

/** The category the rung bar shows. It survives a status repaint, so a dropdown choice sticks. */
let selectedRungCategory = DEFAULT_RUNG_CATEGORY;
/** Last plan drawn, so a chip tap can repaint without waiting for the next status. */
let lastPlan = null;
let pageControlsWired = false;

/**
 * One delegated handler for the rung dropdown and the two toggles. The page is redrawn on each status, so it cannot hold its
 * own. A toggle change redraws the page at once and keeps focus on that toggle.
 */
function wirePageControls() {
  if (pageControlsWired || typeof document === "undefined") return;
  pageControlsWired = true;
  document.addEventListener("change", (e) => {
    const box = e.target;
    if (box?.id === "lpRungType") {
      if (!lastPlan) return;
      selectedRungCategory = box.value;
      repaintLadderPlanSheet(lastPlan);
      document.getElementById("lpRungType")?.focus?.();
      return;
    }
    if (
      !lastPlan ||
      (box?.id !== "lpHideUntested" &&
        box?.id !== "lpCombined" &&
        box?.id !== "lpFrontierOnly" &&
        box?.id !== "lpMyOrder")
    ) {
      return;
    }
    if (box.id === "lpHideUntested") hideUntested = box.checked === true;
    else if (box.id === "lpCombined") combinedList = box.checked === true;
    else if (box.id === "lpFrontierOnly") frontierOnly = box.checked === true;
    else myOrder = box.checked === true;
    writePrefs({ hideUntested, combinedList, frontierOnly, myOrder });
    repaintLadderPlanSheet(lastPlan);
    document.getElementById(box.id)?.focus?.();
  });
  document.addEventListener("click", (e) => {
    const btn = e.target?.closest?.("#lpSavePng");
    if (!btn || !lastPlan) return;
    const SCALE = 2.4;
    const layout = routingPngLayout(lastPlan, {
      frontierOnly,
      myOrder,
      legOrder: readSavedLegOrder(),
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(layout.width * SCALE);
    canvas.height = Math.round(layout.height * SCALE);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(SCALE, SCALE);
    drawRoutingPng(ctx, layout);
    const routingName = exportFileName("iris-routing-ladder.png");
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const tauriInvoke = window.__TAURI_INTERNALS__?.invoke;
      if (typeof tauriInvoke === "function") {
        try {
          const buf = await blob.arrayBuffer();
          const bytes = new Uint8Array(buf);
          let bin = "";
          for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
          await tauriInvoke("save_file_dialog", { filename: routingName, base64: btoa(bin) });
          return;
        } catch {
          /* fall through to browser download */
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = routingName;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, "image/png");
  });
}

/**
 * The row styles the bars use. The page adds them itself, so it does not depend on the overlay having opened first.
 */
function ensureRowStyle() {
  if (typeof document === "undefined" || document.getElementById("routingRowStyle")) return;
  const style = document.createElement("style");
  style.id = "routingRowStyle";
  style.textContent = ROUTING_ROW_CSS;
  document.head.appendChild(style);
}

/** The rung bar: equal segments, one hue per rung, with the cap marks laid over it. Unfunded rungs are dimmed. */
function rungBarHtml(bar) {
  if (!bar.segments.length) return `<p class="hint">No AA-priced models for this type yet.</p>`;
  const segments = bar.segments
    .map(
      (r) =>
        `<div class="lpSeg${r.funded ? "" : " lpDim"}" style="width:${r.widthPct}%;background:hsl(${r.hue} 70% 45%)">` +
        `<span class="lpSegName">${esc(r.label)}</span>` +
        `<span class="lpSegMeta">${esc(r.score)} · ${esc(r.price)}</span></div>`,
    )
    .join("");
  const marks = bar.marks
    .map((m) => `<span class="lpMark" style="left:${m.atPct}%" title="${esc(m.title)}"></span>`)
    .join("");
  return `<div class="lpBar">${segments}${marks}</div>`;
}

/** The rung section: a dropdown of complication types, then the bar for the chosen one. */
function rungSectionHtml(bars) {
  if (!bars.length) return "";
  const chosen = bars.find((b) => b.key === selectedRungCategory) ?? bars[0];
  const options = bars
    .map(
      (b) =>
        `<option value="${esc(b.key)}"${b.key === chosen.key ? " selected" : ""}>${esc(b.title)}</option>`,
    )
    .join("");
  const fundedCount = chosen.segments.filter((s) => s.funded).length;
  const totalCount = chosen.segments.length;
  const summary = totalCount
    ? `<p class="hint" style="margin:4px 0 6px">1:1 Pareto frontier · <strong>${fundedCount}</strong> funded of ${totalCount} rungs ($0 local included)</p>`
    : "";
  return (
    `<section class="lpRungs"><h4>Rungs by type</h4>` +
    `<select id="lpRungType" class="lpPick" aria-label="Rungs by type">${options}</select>` +
    `${summary}${rungBarHtml(chosen)}` +
    `<p class="hint">The bar is rebuilt from the latest Artificial Analysis scores across all Pareto-optimal frontier models, so a benchmark refresh moves both the models and the colors' assignments. Marks show where the Savings, Balanced and Expensive caps clip the bar.</p></section>`
  );
}

/**
 * A list as bars, from rows already in their order (`pageRows`, or the one-list order). `scale` is the score that fills a
 * whole bar; without one, the list's own top score does. "Hide untested" drops the models with no score and keeps the
 * order. The router's first-choice mark stays on its own row, so it hides with that row.
 */
function listHtml(ranked, scale, hide) {
  if (!ranked.length) return `<p class="hint">Nothing funded for this section right now.</p>`;
  const shown = hide ? scoredRows(ranked) : ranked;
  if (!shown.length) {
    return `<p class="hint">Every model in this section is untested. Untick Hide untested to see them.</p>`;
  }
  const top = scale ?? Math.max(0, ...shown.map((r) => (typeof r.value === "number" ? r.value : 0)));
  return routingBarRowsHtml(shown, { scale: top });
}

/**
 * The page's HTML: the two list toggles, the rung bars, the performance tiers (or one list across them), the image ladders
 * and the complication types. `options` holds the toggles: `hideUntested` and `combinedList`.
 */
export function ladderPlanHtml(
  plan,
  {
    hideUntested: hide = false,
    combinedList: one = false,
    frontierOnly: rungsOnly = false,
    myOrder: orderMode = false,
    legOrder,
  } = {},
) {
  // Before the host's first status, the page says so. "Nothing funded" would claim the host has no models.
  if (!plan) {
    return (
      `<h3>Routing ladder</h3>` +
      `<p class="hint">Loading the routing ladder from your Iris host.</p>` +
      `${closeButtonHtml()}`
    );
  }
  const view = ladderPlanView(plan);
  const note = orderMode
    ? "Order Iris tries based on your configured source order, with bars still scaled by Artificial Analysis score. Bold marks the top entry in your order. Only models with quota left are shown."
    : view.aaAvailable
      ? "Each bar is the model's score, highest first, and the three tier lists share one scale. Bold marks the top score in each tier: stage 1 picks the model for each prompt, so this is not the order Iris tries. Only models with quota left are shown."
      : "Artificial Analysis scores are not loaded yet, so the bars are empty and each list keeps leg order. Only models with quota left are shown.";
  // The tier lists share one scale, so a Savings bar and an Expensive bar compare directly.
  const planTop = Math.max(
    0,
    ...view.tiers.flatMap((t) => t.rows.map((r) => (typeof r.value === "number" ? r.value : 0))),
  );
  // The two toggles sit at the top of the page. Each one shows the option it stands for.
  const controlsHtml = () =>
    `<div class="lpToggles">` +
    `<label><input type="checkbox" id="lpHideUntested"${hide ? " checked" : ""}> Hide untested</label>` +
    `<label><input type="checkbox" id="lpCombined"${one ? " checked" : ""}> One list by score</label>` +
    `<label><input type="checkbox" id="lpFrontierOnly"${rungsOnly ? " checked" : ""}> Ladder rungs only</label>` +
    `<label><input type="checkbox" id="lpMyOrder"${orderMode ? " checked" : ""}> My order</label>` +
    `<button type="button" class="opt uxInlineBtn" id="lpSavePng" style="margin-left:auto">Save PNG</button>` +
    `</div>`;
  const filterRungsOnly = (rows) => {
    if (!rungsOnly) return rows;
    const fScores = rows.filter((r) => r.frontier && typeof r.value === "number").map((r) => r.value);
    const minFrontier = fScores.length ? Math.min(...fScores) : 0;
    return rows.filter(
      (r) => r.frontier || (r.leg === "Local" && typeof r.value === "number" && r.value >= minFrontier),
    );
  };
  // Either one list across the tiers, highest score first, or one list per tier. Both keep each row's tier colour.
  const tierHeading = orderMode
    ? "My order (source sequence)"
    : rungsOnly
      ? "Ladder rungs (frontier & top local)"
      : one
        ? "All tiers, highest score first"
        : "By performance tier";
  const allCombined = combinedTierRows(view.tiers);
  const myOrdered = orderMode ? orderedTierRows(view.tiers, legOrder) : [];
  const orderNotice = orderMode
    ? orderStateMessage({
        order: legOrder,
        models: myOrdered,
        hasSavedPrefs: Array.isArray(legOrder) && legOrder.length > 0,
      })
    : "";
  const orderNoticeHtml = orderNotice
    ? `<p class="hint srcStateMsg" data-src-state="1">${esc(orderNotice)}</p>`
    : "";
  const tierBody = orderMode
    ? `<section class="lpTier">${orderNoticeHtml}${tierLegendHtml()}${listHtml(myOrdered, planTop, hide)}</section>`
    : one || rungsOnly
      ? `<section class="lpTier">${tierLegendHtml()}${listHtml(filterRungsOnly(allCombined), planTop, hide)}</section>`
      : view.tiers
          .map(
            (t) =>
              `<section class="lpTier"><h4>${esc(t.title)}</h4>${listHtml(pageRows(t.rows), planTop, hide)}</section>`,
          )
          .join("");
  const complications = rungsOnly
    ? ""
    : view.complications
        .map((c) => {
          const count = hide ? scoredRows(c.rows).length : c.rows.length;
          return (
            `<details class="lpComp"><summary>${esc(c.title)} (${count})</summary>` +
            `${listHtml(pageRows(c.rows), undefined, hide)}</details>`
          );
        })
        .join("");
  const images = rungsOnly
    ? ""
    : (view.imageLadders || [])
        .map(
          (t) =>
            `<section class="lpTier"><h4>${esc(t.title)}</h4>${listHtml(pageRows(t.rows), undefined, hide)}</section>`,
        )
        .join("");
  return (
    `<h3>Routing ladder</h3>` +
    `<p class="hint">${esc(note)}</p>` +
    `${controlsHtml()}` +
    `${rungSectionHtml(view.rungBars || [])}` +
    `<h4>${tierHeading}</h4>${tierBody}` +
    (images ? `<h4>Image generator ladders</h4>${images}` : "") +
    (complications ? `<h4>By complication type</h4>${complications}` : "") +
    `${closeButtonHtml()}`
  );
}

/** Opens the routing ladder page over the current sheet. */
export function openLadderPlanSheet(plan) {
  lastPlan = plan;
  wirePageControls();
  ensureRowStyle();
  openSheet(ladderPlanHtml(plan, pageOptions()));
}

/**
 * Repaints the routing ladder page in place when a status brings a plan. Only an open page is repainted: a closed one
 * keeps its heading in the DOM, so checking the heading alone would reopen it full-screen on the next status.
 */
export function repaintLadderPlanSheet(plan) {
  if (isSourceOrderDragging()) {
    lastPlan = plan;
    return;
  }
  const sheet = document.getElementById("sheet");
  if (!sheet?.classList.contains("open")) return;
  if (sheet.querySelector("h3")?.textContent !== "Routing ladder") return;
  lastPlan = plan;
  ensureRowStyle();
  const scroll = sheet.scrollTop;
  openSheet(ladderPlanHtml(plan, pageOptions()));
  sheet.scrollTop = scroll;
}
