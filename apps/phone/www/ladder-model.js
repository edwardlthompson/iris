// The frontier ladder, pure logic (Sprint 28, row 35): the cards, their order and bands, what is routed now, and the
// detail text. No DOM. The overlay (ladder-view.js) draws what these return.
import { LADDER_ROWS } from "./ladder-data.js";

export const BANDS = ["Expensive", "Balanced", "Savings"];

/**
 * The vendor each leg runs. A vendor counts as routed while its leg is connected or served by the Venice pool.
 */
export const LEG_VENDOR = {
  claude: "Anthropic",
  grok: "Grok",
  antigravity: "Google",
  codex: "OpenAI",
  muse: "Meta",
  opencode: "DeepSeek",
  aider: "DeepSeek",
  cline: "DeepSeek",
};

const POOL_VENDOR_MATCHERS = [
  [/gpt|openai/i, "OpenAI"],
  [/gemini|google/i, "Google"],
  [/deepseek/i, "DeepSeek"],
  [/glm/i, "GLM"],
  [/glm|z-ai|zhipu/i, "Zhipu (GLM)"],
  [/muse/i, "Muse"],
  [/muse/i, "Meta (Muse)"],
  [/llama|meta/i, "Meta"],
  [/claude|anthropic/i, "Anthropic"],
  [/grok|xai/i, "Grok"],
  [/qwen/i, "Qwen"],
  [/mistral/i, "Mistral"],
  [/kimi|moonshot/i, "Moonshot"],
  [/minimax/i, "MiniMax"],
  [/amazon|nova/i, "Amazon"],
  [/cohere/i, "Cohere"],
];

/** The chart's fixed scales (row 76). Score runs 0 to 100 % up the page; cost per task runs on a log axis. */
export const SCORE_TICKS = [0, 25, 50, 75, 100];
/** $0.01 to $100: the ladder's top card costs $32.79, so the axis runs past $10 to keep every card inside it. */
export const COST_TICKS = [0.01, 0.1, 1, 10, 100];
const COST_MIN = Math.log10(COST_TICKS[0]);
const COST_MAX = Math.log10(COST_TICKS[COST_TICKS.length - 1]);

/** A card's place on the chart, in percent from the left and the top, from its score and cost on the fixed scales. */
export function chartPlace(score, cost) {
  const clamp = (n) => Math.min(100, Math.max(0, n));
  return {
    left: clamp(((Math.log10(cost) - COST_MIN) / (COST_MAX - COST_MIN)) * 100),
    top: clamp(100 - score),
  };
}

/** The ladder's cards as objects, each with its place on the fixed chart scales. */
export function ladderCards() {
  return LADDER_ROWS.map(([name, score, cost, tokens, steps, vendor, band, frontier]) => ({
    name,
    score,
    cost,
    tokens,
    steps,
    vendor,
    band,
    frontier,
    ...chartPlace(score, cost),
  }));
}

/** How many cards are in each band. */
export function bandCounts(cards) {
  const out = Object.fromEntries(BANDS.map((b) => [b, 0]));
  for (const c of cards) out[c.band] = (out[c.band] ?? 0) + 1;
  return out;
}

/** How many cards each vendor has. */
export function vendorCounts(cards) {
  const out = {};
  for (const c of cards) out[c.vendor] = (out[c.vendor] ?? 0) + 1;
  return out;
}

/** The cards marked as on the frontier. */
export function frontierCards(cards) {
  return cards.filter((c) => c.frontier);
}

/** Highest score first. A tie goes to the cheaper model. */
export function byScore(cards) {
  return [...cards].sort((a, b) => b.score - a.score || a.cost - b.cost);
}

/**
 * The vendors the user has access to: a connected leg (its key or login is there), or a model the Venice pool serves.
 * Quota does not count. A program that is out of tokens for now stays lit, because the user still has it.
 */
export function servedVendors(legs, poolModels = []) {
  const out = [];
  for (const leg of legs || []) {
    const vendor = LEG_VENDOR[leg.id];
    if (leg.connected && vendor && !out.includes(vendor)) out.push(vendor);
  }
  for (const model of poolModels || []) {
    for (const [re, vendor] of POOL_VENDOR_MATCHERS) {
      if (re.test(String(model)) && !out.includes(vendor)) out.push(vendor);
    }
  }
  return out;
}

/** "routed" when the card's vendor is served now; otherwise "not-routed", which the page dims. */
export function routeState(card, served) {
  return served.includes(card.vendor) ? "routed" : "not-routed";
}

/** A cost in dollars, to the cent. */
export function formatCost(cost) {
  return `$${cost.toFixed(2)}`;
}

/** A token count in thousands. A card with no count shows a dash, not NaN. */
export function formatTokens(tokens) {
  if (!Number.isFinite(tokens)) return "—";
  return `${(tokens / 1000).toFixed(1)}k`;
}

/** The label and value lines for a card's details panel. */
export function detailLines(card, served) {
  return [
    ["Score", `${card.score}%`],
    ["Cost per task", formatCost(card.cost)],
    ["Tokens", formatTokens(card.tokens)],
    ["Steps", String(card.steps)],
    ["Vendor", card.vendor],
    ["Band", card.band],
    ["Frontier", card.frontier ? "yes" : "no"],
    ["Route", routeState(card, served) === "routed" ? "ready now" : "not routed"],
  ];
}
