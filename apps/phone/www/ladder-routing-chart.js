// Routing chart: the order the router uses, drawn as one list sorted by AA score (tier shown by a coloured dot). The rows are
// the host's ladderPlan tiers, which are funded models ordered by Artificial Analysis score, so the first row of each
// tier is the model Iris reaches for first. Pure markup, no DOM.
import { LEG_NAMES, TIER_TITLES, scoreText } from "./ladder-plan-model.js";

const TIER_ORDER = ["savings", "balanced", "expensive"];

/** Tier colours, shared by the list's dots and legend and by the PNG. */
const TIER_COLOUR = {
  savings: "#4caf50",
  balanced: "#2196f3",
  expensive: "#e91e63",
};

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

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
      label: m.label,
      leg: LEG_NAMES[m.leg] ?? m.leg,
      aaScore: typeof m.aaScore === "number" ? m.aaScore : null,
      score: scoreText(m.aaScore),
      barPct:
        typeof m.aaScore === "number" && top > 0 ? Math.round((m.aaScore / top) * 1000) / 10 : 0,
      first: i === 0,
    })),
  }));
}

/**
 * Every funded model in one list, highest AA score first. Each row keeps its tier so the list can colour a dot to match.
 * Untested models (no AA score) sit at the bottom in router order. `scoredOnly` drops them.
 */
export function routingFlatRows(plan, { scoredOnly = false } = {}) {
  const rows = routingChartTiers(plan, { scoredOnly }).flatMap((t) =>
    t.rows.map((r) => ({ ...r, tier: t.tier, tierTitle: t.title })),
  );
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const sa = a.r.aaScore, sb = b.r.aaScore;
      if (sa === null && sb === null) return a.i - b.i;
      if (sa === null) return 1;
      if (sb === null) return -1;
      return sb - sa || a.i - b.i;
    })
    .map(({ r }, i) => ({ ...r, position: i + 1 }));
}

/**
 * The routing chart markup, or a waiting note until the host's plan arrives. `bars` turns the bar lines on or off (the
 * overlay's Lines toggle). `scoredOnly` hides the untested models (the overlay's "Hide untested" filter).
 */
export function routingChartHtml(plan, { bars = true, scoredOnly = false } = {}) {
  if (!plan || !Array.isArray(plan.tiers)) {
    return `<div class="ldetail">Waiting for the routing ladder from your Iris host. Open Settings → Routing ladder to request it.</div>`;
  }
  const hidden = routingChartTiers(plan, { scoredOnly }).reduce((n, t) => n + t.hidden, 0);
  const base = plan.aaAvailable
    ? "Highest Artificial Analysis coding score first, funded models only. The bold row is the first choice in its tier."
    : "No live Artificial Analysis ladder yet, so models are in tier order and no bars are drawn.";
  const note = scoredOnly && hidden > 0 ? `${base} ${hidden} untested hidden.` : base;
  const legend =
    `<div class="rlegend" role="list" aria-label="Tier colours">` +
    TIER_ORDER.map(
      (t) =>
        `<span class="rkey" role="listitem"><i class="rdot" style="background:${TIER_COLOUR[t]}"></i>${esc(TIER_TITLES[t])}</span>`,
    ).join("") +
    `</div>`;
  const rows = routingFlatRows(plan, { scoredOnly });
  const list = rows.length
    ? rows
        .map(
          (r) =>
            `<div class="rrow${r.first ? " first" : ""}">` +
            `<i class="rdot" style="background:${TIER_COLOUR[r.tier] ?? "#9aa0a6"}" title="${esc(r.tierTitle)}"></i>` +
            `<span class="rrk">${r.position}.</span>` +
            `<span class="rnm">${esc(r.label)} <small>${esc(r.leg)}</small></span>` +
            (bars
              ? `<span class="rbar"><i style="width:${r.barPct}%"></i></span>`
              : `<span class="rbar" hidden></span>`) +
            `<span class="rsc">${esc(r.score)}</span></div>`,
        )
        .join("")
    : `<div class="rempty">No funded models to list.</div>`;
  return `<div class="lroute"><p class="rnote">${esc(note)}</p>${legend}<div class="rlist">${list}</div></div>`;
}

/** CSS for the routing chart, added to the overlay's stylesheet. */
export const ROUTING_CSS = `
.lroute{flex:1 1 auto;overflow-y:auto;min-height:42vh;border:1px solid rgba(128,128,128,.35);border-radius:12px;padding:10px 14px;font-size:12px}
.rnote{margin:0 0 8px;opacity:.75}
.rlegend{display:flex;flex-wrap:wrap;gap:12px;margin:0 0 10px;font-size:12px}
.rkey{display:inline-flex;align-items:center;gap:6px}
.rdot{display:inline-block;flex:0 0 auto;width:10px;height:10px;border-radius:50%}
.rlist{display:flex;flex-direction:column;gap:4px}
.rrow{display:flex;align-items:center;gap:8px;padding:4px 6px;border-radius:6px;background:rgba(255,255,255,.03)}
.rrow.first{background:rgba(255,255,255,.1);font-weight:600}
.rrk{min-width:18px;opacity:.65}
.rnm{flex:0 1 38%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rnm small{opacity:.6;font-weight:400}
.rbar{flex:1 1 auto;height:8px;border-radius:4px;background:rgba(128,128,128,.25);overflow:hidden}
.rbar i{display:block;height:100%;background:#4caf50;opacity:.85}
.rsc{min-width:72px;text-align:right;font-variant-numeric:tabular-nums}
.rempty{opacity:.6;padding:4px 6px}
`;

/**
 * The PNG layout for the routing ladder: the same single list as the screen, highest AA score first, with a tier
 * legend and a coloured dot per row. Untested models are always left out, so the export only lists scored models.
 * Returns the size and the rows, so the caller can size its canvas before drawing.
 */
export function routingPngLayout(plan, { width = 1600 } = {}) {
  const rows = routingFlatRows(plan, { scoredOnly: true });
  const height = 150 + rows.length * 32 + 30;
  return { width, height, rows };
}

/**
 * Draws the routing ladder onto a 2D canvas context (logical pixels; the caller scales it). Pure drawing with no DOM
 * lookups, so it can be tested with a recording context.
 */
export function drawRoutingPng(ctx, layout) {
  const { width: W, height: H, rows } = layout;
  const FONT = "system-ui, -apple-system, sans-serif";
  const BAR_X = 760;
  const BAR_W = 520;
  ctx.fillStyle = "#0b0f14";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#e6edf3";
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText("Iris Routing Ladder", 32, 46);
  ctx.fillStyle = "#9aa0a6";
  ctx.font = `16px ${FONT}`;
  ctx.fillText(
    "Order Iris routes to, highest Artificial Analysis coding score first · untested models left out · Source: Artificial Analysis",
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
    ctx.fillStyle = r.first ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.03)";
    ctx.fillRect(32, y, W - 64, 28);
    ctx.fillStyle = TIER_COLOUR[r.tier] ?? "#9aa0a6";
    ctx.beginPath();
    ctx.arc(46, y + 14, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#9aa0a6";
    ctx.font = `13px ${FONT}`;
    ctx.fillText(`${r.position}.`, 60, y + 19);
    ctx.fillStyle = "#e6edf3";
    ctx.font = `${r.first ? "bold " : ""}14px ${FONT}`;
    ctx.fillText(String(r.label).slice(0, 46), 90, y + 19);
    ctx.fillStyle = "#9aa0a6";
    ctx.font = `12px ${FONT}`;
    ctx.fillText(String(r.leg).slice(0, 22), 390, y + 19);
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
