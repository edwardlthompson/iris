// Routing chart: funded models drawn as one list sorted by AA score (tier shown by a coloured dot). The rows are
// the host's ladderPlan tiers, which are funded models ordered by Artificial Analysis score, so the first row of each
// tier is that tier's top score. Stage 1 picks the model for each prompt, so this list is a ranking, not the order
// Iris tries. Pure markup, no DOM.
import { LEG_NAMES, TIER_TITLES, scoreText } from "./ladder-plan-model.js";
import { orderRowsBySource } from "./routing-source-order-model.js";

const TIER_ORDER = ["free", "savings", "balanced", "expensive"];

/** Tier colours, shared by the list's dots and legend and by the PNG. */
const TIER_COLOUR = {
  free: "#00bcd4",
  savings: "#4caf50",
  balanced: "#2196f3",
  expensive: "#e91e63",
};

/** The colour of a row with no tier, such as an image generator: a neutral grey. */
const NEUTRAL_COLOUR = "#9aa0a6";

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

/**
 * A bar's width as a share of the scale (the score that fills a whole bar), to one decimal and never past a full bar.
 * No score, or no scale, is an empty bar.
 */
export function barPercent(value, scale) {
  if (typeof value !== "number" || !(scale > 0)) return 0;
  return Math.min(100, Math.round((value / scale) * 1000) / 10);
}

/**
 * The rows the chart draws, per tier, in router order. Each row carries its AA score and a bar width (0–100) scaled to
 * the highest score in the plan, so the bars compare across tiers. A model with no AA score has no bar. `scoredOnly`
 * drops the untested models (no AA score) from every tier; the PNG export and the "Hide untested" filter use it.
 */
export function routingChartTiers(plan, { scoredOnly = false } = {}) {
  const tiers = TIER_ORDER.map((tier) => {
    const found = (plan?.tiers ?? []).find((t) => t.tier === tier);
    const all = found?.models ?? [];
    const models = scoredOnly ? all.filter((m) => typeof m.aaScore === "number") : all;
    return { tier, title: TIER_TITLES[tier], models, hidden: all.length - models.length };
  });
  const top = Math.max(
    0,
    ...tiers.flatMap((t) => t.models.map((m) => (typeof m.aaScore === "number" ? m.aaScore : 0))),
  );
  return tiers.map((t) => ({
    ...t,
    rows: t.models.map((m, i) => ({
      rank: i + 1,
      id: m.id,
      label: m.label,
      legId: m.leg,
      leg: LEG_NAMES[m.leg] ?? m.leg,
      aaScore: typeof m.aaScore === "number" ? m.aaScore : null,
      score: scoreText(m.aaScore),
      barPct: barPercent(m.aaScore, top),
      first: i === 0,
      frontier: m.frontier === true,
      downloadable: m.downloadable === true,
    })),
  }));
}

/**
 * Every funded model in one list, highest AA score first. Each row keeps its tier so the list can colour a dot to match.
 * Untested models (no AA score) sit at the bottom in router order. `scoredOnly` drops them.
 */
export function filterFrontierAndTopLocal(rows) {
  const frontierScores = rows
    .filter((r) => r.frontier && typeof r.aaScore === "number")
    .map((r) => r.aaScore);
  const minFrontier = frontierScores.length ? Math.min(...frontierScores) : 0;
  return rows.filter(
    (r) =>
      r.frontier ||
      (r.leg === "Local" && typeof r.aaScore === "number" && r.aaScore >= minFrontier),
  );
}

export function routingFlatRows(
  plan,
  { scoredOnly = false, frontierOnly = false, myOrder = false, legOrder } = {},
) {
  const rows = routingChartTiers(plan, { scoredOnly }).flatMap((t) =>
    t.rows.map((r) => ({ ...r, tier: t.tier, tierTitle: t.title })),
  );
  const sorted = rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const sa = a.r.aaScore, sb = b.r.aaScore;
      if (sa === null && sb === null) return a.i - b.i;
      if (sa === null) return 1;
      if (sb === null) return -1;
      return sb - sa || a.i - b.i;
    })
    .map(({ r }, idx) => ({ ...r, position: idx + 1 }));
  if (myOrder) {
    return orderRowsBySource(legOrder, sorted).map((r, idx) => ({
      ...r,
      position: idx + 1,
      first: idx === 0,
    }));
  }
  if (!frontierOnly) return sorted;
  return filterFrontierAndTopLocal(sorted).map((r, idx) => ({ ...r, position: idx + 1 }));
}

/**
 * One bar row per model, in the order given: rank, tier dot, name, leg, score, and the bar. Every row has its bar.
 * `scale` is the score that fills a whole bar. The top score of each tier is marked in bold alone, with no label,
 * because stage 1 picks the model for each prompt.
 */
export function routingBarRowsHtml(rows, { scale = 0 } = {}) {
  const body = rows.length
    ? rows
        .map((r, i) => {
          const colour = TIER_COLOUR[r.tier] ?? NEUTRAL_COLOUR;
          const title = TIER_TITLES[r.tier] ?? "";
          const onFrontier = Boolean(r.frontier);
          const highlight = onFrontier || r.first;
          const frontierTag = onFrontier ? `<span class="rtag rfront">◆ Frontier</span>` : "";
          const dlTag = r.downloadable
            ? `<span class="rtag" style="color:#60a5fa;border-color:rgba(96,165,250,.45)">Download</span>`
            : "";
          const legText =
            r.sourceLabel && r.sourceLabel !== r.leg
              ? `${r.sourceLabel} · ${r.leg}`
              : r.sourceLabel || r.leg;
          return (
            `<div class="rrow${r.first ? " first" : ""}${onFrontier ? " frontier" : ""}">` +
            `<span class="rrk">${i + 1}.</span>` +
            `<i class="rdot" style="background:${colour}" title="${esc(title)}"></i>` +
            `<span class="rnm">${esc(r.label)}${frontierTag}${dlTag}</span>` +
            `<span class="rleg">${esc(legText)}</span>` +
            `<span class="rsc">${esc(r.score)}</span>` +
            `<span class="rbar"><i style="width:${barPercent(r.value, scale)}%;background:${colour}"></i></span>` +
            `</div>`
          );
        })
        .join("")
    : `<div class="rempty">No funded models to list.</div>`;
  return `<div class="rlist">${body}</div>`;
}

/** The tier colour key: one dot per tier, from Savings to Expensive. */
export function tierLegendHtml() {
  return (
    `<div class="rlegend" role="list" aria-label="Tier colours">` +
    TIER_ORDER.map(
      (t) =>
        `<span class="rkey" role="listitem"><i class="rdot" style="background:${TIER_COLOUR[t]}"></i>${esc(TIER_TITLES[t])}</span>`,
    ).join("") +
    `<span class="rkey" role="listitem"><i style="color:#ffd54f;font-style:normal">◆</i>Frontier</span>` +
    `</div>`
  );
}

/**
 * The routing chart markup, or a waiting note until the host's plan arrives. Every row has its bar, scaled to the plan's
 * top score. `scoredOnly` hides the untested models (the overlay's "Hide untested" filter). `legend: false` leaves the
 * tier key out, for a caller that shows it elsewhere.
 */
export function routingChartHtml(
  plan,
  { scoredOnly = false, legend = true, frontierOnly = false, myOrder = false, legOrder } = {},
) {
  if (!plan || !Array.isArray(plan.tiers)) {
    return `<div class="ldetail">Waiting for the routing ladder from your Iris host. Open Settings → Routing ladder to request it.</div>`;
  }
  // With no scored model at all (no live AA ladder yet) "Hide untested" would empty the list, so it is ignored.
  const anyScored = routingChartTiers(plan).some((t) => t.models.some((m) => typeof m.aaScore === "number"));
  scoredOnly = scoredOnly && anyScored;
  const hidden = routingChartTiers(plan, { scoredOnly }).reduce((n, t) => n + t.hidden, 0);
  const base = myOrder
    ? "Order Iris tries based on your configured source order, funded models only. Bars remain scaled by Artificial Analysis score."
    : plan.aaAvailable
      ? frontierOnly
        ? "Ladder rungs only: frontier models and local models beating the lowest frontier rung."
        : "Highest Artificial Analysis coding score first, funded models only. Bold marks the top score in each tier: stage 1 picks the model for each prompt, so this is a ranking, not the order Iris tries."
      : "No live Artificial Analysis ladder yet, so models are in tier order, and the bars fill once the scores load.";
  const note = scoredOnly && hidden > 0 ? `${base} ${hidden} untested hidden.` : base;
  const key = legend ? tierLegendHtml() : "";
  // The bars share one scale: the plan's top score, so a row's bar reads the same whichever list it is in.
  const top = Math.max(0, ...routingFlatRows(plan).map((r) => r.aaScore ?? 0));
  const rows = routingFlatRows(plan, { scoredOnly, frontierOnly, myOrder, legOrder }).map((r) => ({
    ...r,
    value: r.aaScore,
  }));
  return `<div class="lroute"><p class="rnote">${esc(note)}</p>${key}${routingBarRowsHtml(rows, { scale: top })}</div>`;
}

/** The row styles: one row per model, laid out like the saved PNG. The overlay and the settings page both use them. */
export const ROUTING_ROW_CSS = `
.rlegend{display:flex;flex-wrap:wrap;gap:12px 18px;margin:0 0 12px;font-size:13px}
.rkey{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.rlist{display:flex;flex-direction:column;gap:6px}
/* One row per model, laid out like the saved PNG: rank, tier dot, name, leg, tier-coloured bar, bold score. A phone
   stacks the leg and the bar under the name; a wider window puts them on one line. */
.rrow{display:grid;grid-template-columns:28px 10px minmax(0,1fr) auto;column-gap:8px;row-gap:4px;align-items:center;padding:8px 10px;border-radius:8px;background:rgba(255,255,255,.03)}
.rrow.first,.rrow.frontier{background:rgba(255,255,255,.1)}
.rrow.frontier{border-left:2px solid rgba(255,213,79,.65)}
.rrk{grid-column:1;grid-row:1;opacity:.65;font-variant-numeric:tabular-nums}
.rdot{display:inline-block;flex:0 0 auto;width:10px;height:10px;border-radius:50%}
.rrow>.rdot{grid-column:2;grid-row:1}
.rnm{grid-column:3;grid-row:1;min-width:0;overflow-wrap:anywhere}
.rrow.first .rnm,.rrow.frontier .rnm{font-weight:700}
.rtag{margin-left:8px;font-size:11px;font-weight:400;opacity:.7;white-space:nowrap}
.rtag.rfront{color:#ffd54f;opacity:.95;font-weight:600}
.rsc{grid-column:4;grid-row:1;font-weight:700;white-space:nowrap;font-variant-numeric:tabular-nums}
.rleg{grid-column:3;grid-row:2;font-size:12px;opacity:.65}
.rbar{grid-column:1 / -1;grid-row:3;height:10px;border-radius:5px;background:rgba(128,128,128,.25);overflow:hidden}
.rbar i{display:block;height:100%;border-radius:5px;opacity:.9}
.rempty{opacity:.6;padding:4px 6px}
@media (min-width:640px){
.rrow{grid-template-columns:28px 10px minmax(0,2.2fr) minmax(0,1fr) minmax(0,2.4fr) 84px;row-gap:0}
.rnm{grid-column:3;grid-row:1}
.rleg{grid-column:4;grid-row:1}
.rbar{grid-column:5;grid-row:1}
.rsc{grid-column:6;grid-row:1;text-align:right}
}
`;

/** CSS for the routing chart, added to the overlay's stylesheet. */
export const ROUTING_CSS = `
.lroute{flex:1 1 auto;overflow-y:auto;min-height:42vh;border:1px solid rgba(128,128,128,.35);border-radius:12px;padding:12px 14px;font-size:14px}
.rnote{margin:0 0 8px;font-size:12px;line-height:1.4;opacity:.75}
${ROUTING_ROW_CSS}
`;

/**
 * The PNG layout for the routing ladder: the same single list as the screen, highest AA score first, with a tier
 * legend and a coloured dot per row. Untested models are always left out, so the export only lists scored models.
 * Returns the size and the rows, so the caller can size its canvas before drawing.
 */
export function routingPngLayout(
  plan,
  { width = 1600, frontierOnly = false, myOrder = false, legOrder } = {},
) {
  const rows = routingFlatRows(plan, { scoredOnly: true, frontierOnly, myOrder, legOrder });
  const height = 150 + rows.length * 32 + 30;
  return { width, height, rows, frontierOnly, myOrder };
}

/**
 * Draws the routing ladder onto a 2D canvas context (logical pixels; the caller scales it). Pure drawing with no DOM
 * lookups, so it can be tested with a recording context.
 */
export function drawRoutingPng(ctx, layout) {
  const { width: W, height: H, rows, frontierOnly = false, myOrder = false } = layout;
  const FONT = "system-ui, -apple-system, sans-serif";
  const BAR_X = 760;
  const BAR_W = 520;
  ctx.fillStyle = "#0b0f14";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#e6edf3";
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText(
    myOrder
      ? "Iris Routing Ladder · My Order"
      : frontierOnly
        ? "Iris Routing Ladder · Ladder Rungs"
        : "Iris Routing Ladder",
    32,
    46,
  );
  ctx.fillStyle = "#9aa0a6";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(
    myOrder
      ? "Order Iris tries based on your configured source order · bars scaled by AA score · untested models left out"
      : frontierOnly
        ? "Frontier & top local models beating the lowest frontier rung · Source: Artificial Analysis"
        : "Highest Artificial Analysis coding score first · stage 1 picks per prompt · untested models left out · Source: Artificial Analysis",
    32,
    74,
  );
  // Legend: the same four tier colours as the on-screen list.
  let lx = 32;
  for (const tier of TIER_ORDER) {
    const label = TIER_TITLES[tier];
    ctx.fillStyle = TIER_COLOUR[tier];
    ctx.beginPath();
    ctx.arc(lx + 5, 104, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e6edf3";
    ctx.font = `13px ${FONT}`;
    ctx.fillText(label, lx + 16, 108);
    lx += 16 + ctx.measureText(label).width + 28;
  }
  let y = 150;
  if (!rows.length) {
    ctx.fillStyle = "#9aa0a6";
    ctx.font = `13px ${FONT}`;
    ctx.fillText("No scored models to list.", 48, y + 18);
    return;
  }
  for (const r of rows) {
    ctx.fillStyle = r.first || r.frontier ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.03)";
    ctx.fillRect(32, y, W - 64, 28);
    ctx.fillStyle = TIER_COLOUR[r.tier] ?? "#9aa0a6";
    ctx.beginPath();
    ctx.arc(46, y + 14, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#9aa0a6";
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`${r.position}.`, 60, y + 19);
    ctx.fillStyle = "#e6edf3";
    ctx.font = `${r.first || r.frontier ? "bold " : ""}14px ${FONT}`;
    ctx.fillText(String(r.label).slice(0, 46), 90, y + 19);
    ctx.fillStyle = "#9aa0a6";
    ctx.font = `12px ${FONT}`;
    const legText =
      r.sourceLabel && r.sourceLabel !== r.leg
        ? `${r.sourceLabel} · ${r.leg}`
        : String(r.sourceLabel || r.leg);
    ctx.fillText(legText.slice(0, 28), 390, y + 19);
    ctx.fillStyle = "rgba(128,128,128,0.25)";
    ctx.fillRect(BAR_X, y + 10, BAR_W, 8);
    ctx.fillStyle = TIER_COLOUR[r.tier] ?? "#4caf50";
    ctx.fillRect(BAR_X, y + 10, (BAR_W * r.barPct) / 100, 8);
    ctx.fillStyle = "#e6edf3";
    ctx.font = `bold 13px ${FONT}`;
    const txt = r.score;
    ctx.fillText(txt, W - 40 - ctx.measureText(txt).width, y + 19);
    y += 32;
  }
}
