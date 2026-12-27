// Routing ladder settings page, pure logic (no DOM). Turns the host's ladderPlan (status message) into the rows the
// page draws: funded models per tier, and per complication type, ordered by Artificial Analysis score.
import { imageLadderCards } from "./image-ladder-data.js";
import { orderRowsBySource } from "./routing-source-order-model.js";

export const TIER_TITLES = {
  free: "Free",
  savings: "Savings",
  balanced: "Balanced",
  expensive: "Expensive",
};

/** Where a model's leg runs, in words a person knows. */
export const LEG_NAMES = {
  claude: "Claude Code",
  antigravity: "Antigravity",
  cursor: "Cursor",
  grok: "Grok Build",
  codex: "OpenAI Codex",
  pool: "Venice pool",
  ollama: "Local",
  llamacpp: "llama.cpp (local)",
};

/** The score as the page shows it: AA's percentage, or a plain note when AA does not list the model. */
export function scoreText(score) {
  return typeof score === "number" ? `AA ${score}%` : "no AA score";
}

/**
 * A model's row: its label, leg, score text, the AA score itself (null when unscored, so a bar can be drawn from it) and
 * its tier (null for the image generators, which have none).
 */
/** Route state for the single-model llama.cpp leg: lights while ready, dims while unavailable (S92-09). */
export function llamacppRouteState(model) {
  const ready =
    model?.ready === true || (model?.ready !== false && typeof model?.remainingPct === "number" && model.remainingPct > 0);
  return ready
    ? { routeState: "ready now", dimmed: false }
    : { routeState: "not routed", dimmed: true };
}

function rowOf(model) {
  return {
    id: model.id,
    label: model.label,
    legId: model.leg,
    leg: LEG_NAMES[model.leg] ?? model.leg,
    score: scoreText(model.aaScore),
    value: typeof model.aaScore === "number" ? model.aaScore : null,
    tier: model.tier ?? null,
    ...(model.frontier ? { frontier: true } : {}),
    ...(model.downloadable ? { downloadable: true } : {}),
    ...(model.leg === "llamacpp" ? llamacppRouteState(model) : {}),
  };
}

/** One image generator ladder, in the order the router tries them. Its score is the image score, not AA's. */
function imageRows(category) {
  return imageLadderCards(category).map((c) => ({
    label: c.name,
    leg: `${c.vendor} · $${c.cost.toFixed(2)}/img`,
    score: `Score ${c.score}`,
    value: typeof c.score === "number" ? c.score : null,
    tier: null,
  }));
}

/** The category the rung bar opens on. */
export const DEFAULT_RUNG_CATEGORY = "aa_coding_agent";

/** The caps the bar marks, with the title each mark carries. */
const CAP_MARKS = [
  ["savings", "Savings cap"],
  ["balanced", "Balanced cap"],
  ["expensive", "Expensive cap"],
];

/**
 * The hue of a rung: violet (270) at the cheapest rung down to red (0) at the dearest, spread evenly across however many
 * rungs there are. A single rung is violet.
 */
export function rungHue(index, count) {
  if (count <= 1) return 270;
  return 270 - (270 * index) / (count - 1);
}

const pct = (x) => Math.round(x * 100) / 100;

/**
 * One category's rung bar: equal-width segments, one hue per rung index, each with its model, AA score and output price.
 * A cap mark sits at the right edge of the last rung that cap allows (the left edge when it allows none).
 */
export function rungBar(complication) {
  const rungs = Array.isArray(complication?.rungs) ? complication.rungs : [];
  const n = rungs.length;
  const caps = complication?.caps || {};
  const segments = rungs.map((r, i) => ({
    index: r.index,
    label: r.label,
    score: `AA ${r.score}%`,
    price: `$${r.price}/M`,
    funded: r.funded !== false,
    hue: rungHue(i, n),
    widthPct: pct(100 / n),
  }));
  const marks = n
    ? CAP_MARKS.map(([key, title]) => {
        const at = typeof caps[key] === "number" ? caps[key] : -1;
        return { key, title, atPct: pct(((at + 1) / n) * 100) };
      })
    : [];
  return { segments, marks };
}

/**
 * The page's view model. Each section lists its models in router order; the first row is the one the route tries first.
 * A missing or empty plan gives empty sections, so the page can say there is nothing funded.
 */
export function ladderPlanView(plan) {
  const tiers = Array.isArray(plan?.tiers) ? plan.tiers : [];
  const complications = Array.isArray(plan?.complications) ? plan.complications : [];
  return {
    aaAvailable: plan?.aaAvailable === true,
    tiers: tiers.map((t) => ({
      key: t.tier,
      title: TIER_TITLES[t.tier] ?? String(t.tier),
      rows: (t.models || []).map(rowOf),
    })),
    complications: complications.map((c) => ({
      key: c.category,
      title: c.title,
      rows: (c.models || []).map(rowOf),
    })),
    rungBars: complications.map((c) => ({ key: c.category, title: c.title, ...rungBar(c) })),
    imageLadders: [
      { key: "image_local", title: "Local (ComfyUI)", rows: imageRows("image_local") },
      { key: "image_unrestricted", title: "Unrestricted (Uncensored)", rows: imageRows("image_unrestricted") },
      { key: "image_restricted", title: "Restricted (Safe)", rows: imageRows("image_restricted") },
    ],
  };
}

/**
 * A list from the highest score down. Untested models (no score) go last, and models with equal scores keep the router's
 * order, so the sort is stable: only the display changes, never the router's order.
 */
export function sortByScore(rows) {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const sa = typeof a.r.value === "number" ? a.r.value : null;
      const sb = typeof b.r.value === "number" ? b.r.value : null;
      if (sa === null && sb === null) return a.i - b.i;
      if (sa === null) return 1;
      if (sb === null) return -1;
      return sb - sa || a.i - b.i;
    })
    .map(({ r }) => r);
}

/**
 * A list as the settings page shows it in score modes: highest score first. The top score keeps its `first` mark (bold),
 * which marks the top score — stage 1 picks the model for each prompt. In My order mode (`orderedTierRows`), the list
 * is the order Iris tries across your configured sources.
 */
export function pageRows(rows) {
  const ordered = sortByScore(rows);
  const top = ordered.find((r) => typeof r.value === "number");
  return ordered.map((r) => ({ ...r, first: r === top }));
}

/**
 * The rows that have a score, in their order: the list under "Hide untested". An untested model has no bar to draw.
 */
export function scoredRows(rows) {
  return rows.filter((r) => typeof r.value === "number");
}

/**
 * Every tier's models in one list, highest score first, for the page's one-list view. Each tier's top score keeps its
 * bold mark, and each row keeps its tier so its colour still matches. Untested models sit last, in
 * tier order, and models with equal scores keep the tier order.
 */
export function combinedTierRows(tiers) {
  return sortByScore(tiers.flatMap((t) => pageRows(t.rows).map((r) => ({ ...r, tier: r.tier ?? t.key }))));
}

/**
 * Every tier's models ordered by the owner's source order, keeping score order inside each source group.
 * Distinct from `pageRows`: `first` marks the first model tried in order mode, not the top score (S90-10).
 */
export function orderedTierRows(tiers, legOrder) {
  const scored = sortByScore(
    (tiers || []).flatMap((t) => (t.rows || []).map((r) => ({ ...r, tier: r.tier ?? t.key }))),
  );
  return orderRowsBySource(legOrder, scored).map((r, idx) => ({
    ...r,
    rank: idx + 1,
    first: idx === 0,
  }));
}
