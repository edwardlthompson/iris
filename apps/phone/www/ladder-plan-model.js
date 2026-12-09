// Routing ladder settings page, pure logic (no DOM). Turns the host's ladderPlan (status message) into the rows the
// page draws: funded models per performance tier, and per complication type, ordered by Artificial Analysis score.
import { imageLadderCards } from "./image-ladder-data.js";

export const TIER_TITLES = {
  savings: "Savings",
  balanced: "Balanced",
  performance: "Performance",
  max: "Max",
};

/** Where a model's leg runs, in words a person knows. */
export const LEG_NAMES = {
  claude: "Claude Code",
  antigravity: "Antigravity",
  cursor: "Grok Build",
  grok: "Grok Build",
  pool: "Venice pool",
};

/** The score as the page shows it: AA's percentage, or a plain note when AA does not list the model. */
export function scoreText(score) {
  return typeof score === "number" ? `AA ${score}%` : "no AA score";
}

function rowOf(model) {
  return {
    label: model.label,
    leg: LEG_NAMES[model.leg] ?? model.leg,
    score: scoreText(model.aaScore),
  };
}

/**
 * The page's view model. Each section lists its models in order; the first row is the one the route tries first.
 * A missing or empty plan gives empty sections, so the page can say there is nothing funded.
 */
function imageRows(category) {
  return imageLadderCards(category).map((c) => ({
    label: c.name,
    leg: `${c.vendor} · $${c.cost.toFixed(2)}/img`,
    score: `Score ${c.score}`,
  }));
}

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
    imageLadders: [
      { key: "image_local", title: "Local (ComfyUI)", rows: imageRows("image_local") },
      { key: "image_unrestricted", title: "Unrestricted (Uncensored)", rows: imageRows("image_unrestricted") },
      { key: "image_restricted", title: "Restricted (Safe)", rows: imageRows("image_restricted") },
    ],
  };
}
