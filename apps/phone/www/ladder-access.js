// The frontier ladder's colours, access and frontier line (Sprint 37, rows 77 and 78). Pure, so node tests cover it.
// ladder-model.js holds the cards and the scales; ladder-view.js draws what these return.
import { servedVendors } from "./ladder-model.js";

export const BAND_COLOR = { Expensive: "#ffb400", Balanced: "#2ec4b6", Savings: "#9b5de5", Free: "#00bcd4" };
/** Colours for the Company view, handed out to vendors in alphabetical order. */
const VENDOR_PALETTE = [
  "#ff6b6b", "#2ec4b6", "#ffd166", "#4ea8de", "#c77dff", "#80ed99", "#ff9f1c",
  "#f72585", "#00f5d4", "#fee440", "#9b5de5", "#00bbf9", "#fb5607", "#aacc00",
];
/** The colour for a card whose band or vendor has none. */
export const UNSET_COLOUR = "#8a8f98";
/** The program each company runs through a connected leg. A company with no connected leg has none set up. */
export const PROGRAM_BY_VENDOR = {
  Anthropic: "Claude Code",
  Grok: "Grok Build",
  Google: "Antigravity",
  OpenAI: "OpenAI Codex",
  DeepSeek: "OpenCode",
};

/** The vendors on the chart, in alphabetical order. */
export function vendorsOf(cards) {
  return [...new Set(cards.map((c) => c.vendor))].sort();
}

/** One colour per vendor: the same vendor always gets the same colour on the chart. */
export function vendorColour(vendor, cards) {
  const index = vendorsOf(cards).indexOf(vendor);
  return index < 0 ? UNSET_COLOUR : VENDOR_PALETTE[index % VENDOR_PALETTE.length];
}

/** A card's colour: its band in Tier, its vendor in Company. */
export function cardColour(card, mode, cards) {
  if (mode === "company") return vendorColour(card.vendor, cards);
  return BAND_COLOR[card.band] ?? UNSET_COLOUR;
}

/** The legend entries for the colours that are on the chart now, one per colour. */
export function legendFor(cards, mode) {
  const seen = new Map();
  for (const c of cards) {
    const colour = cardColour(c, mode, cards);
    if (!seen.has(colour)) seen.set(colour, { colour, label: mode === "company" ? c.vendor : c.band });
  }
  return [...seen.values()];
}

/** Whether a card's company is served by a connected leg, and the program that leg runs (null when none is set up). */
export function accessOf(card, legs, poolModels = []) {
  if (card?.tier === "local") return { served: true, program: "ComfyUI" };
  if ((card?.tier === "unrestricted" || card?.tier === "restricted") && poolModels.length > 0) {
    return { served: true, program: "Venice" };
  }
  const served = servedVendors(legs, poolModels).includes(card.vendor);
  return served ? { served: true, program: PROGRAM_BY_VENDOR[card.vendor] ?? null } : { served: false, program: null };
}

// Matching a benchmark card to a host model. The host's canonicalModelKey and the AA price key use the same rules, so a
// name like "Anthropic: Claude Opus 5.5" and a host label like "Antigravity · Claude Opus 5.5 High" meet on one key.
const PROVIDER_PREFIX = /^(venice|openrouter|antigravity|grok\s+build|muse\s+code|litellm\s+pool|local|ollama)\s*·\s*/i;
const VENDOR_PREFIX =
  /^(?:(venice|openrouter|pool|claude|ag|cursor|grok|openai|anthropic|google|deepseek|meta|qwen|z-ai|mistralai|moonshotai|minimax)[/:]\s*)+/i;
// Venice writes its vendor with a hyphen ("z-ai-glm-5-3"); the same rule is in canonicalModelKey() on the host.
const VENICE_VENDOR_PREFIX = /^(?:(z-ai|zai-org|openai|google|xiaomi)-)+/;
// "max" is also a name word ("Qwen 3.8 Max"), so it counts as an effort only after a "·" separator. The others do not.
const EFFORT_SUFFIX = /\s*(?:·\s*)?(?:minimal|low|medium|high|xhigh)$|\s*·\s*max$/i;

/** The key a model name matches on: lower case, no provider or vendor prefix, no effort word, letters and digits only. */
export function modelKey(text) {
  return String(text || "")
    .toLowerCase()
    .replace(PROVIDER_PREFIX, "")
    .replace(VENDOR_PREFIX, "")
    .replace(VENICE_VENDOR_PREFIX, "")
    // Venice writes GPT 5.4 as "gpt-54": split the two digits, so it meets AA "GPT-5.4".
    .replace(/\bgpt-(\d)(\d)\b/g, "gpt-$1-$2")
    .replace(/^[^:]+:\s*/, "")
    .replace(EFFORT_SUFFIX, "")
    // The same build marker and variant words as canonicalModelKey() in benchmark-ladder.ts.
    .replace(/\s*\(\d{4}\)\s*$/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/(?: (?:instruct|it|fast|ultrafast|highspeed|api))+$/, "");
}

/** The host rows that are funded now: quota left above zero. A row with no label falls back to its id. */
function fundedHostKeys(hostModels) {
  const keys = new Set();
  for (const m of hostModels) {
    if (!((m?.remainingPct ?? 0) > 0)) continue;
    const key = modelKey(m.label || m.id);
    if (key) keys.add(key);
  }
  return keys;
}

/** The cards that sit on the Pareto frontier of their own set: no other card is cheaper and at least as good. */
export function paretoSet(cards) {
  const flagged = new Set();
  let best = -1;
  for (const c of [...cards].sort((a, b) => a.cost - b.cost || b.score - a.score)) {
    if (c.score > best) {
      flagged.add(c);
      best = c.score;
    }
  }
  return flagged;
}

/**
 * The cards with their funding. `funded` is true or false per card once the host has reported its models, and null
 * before that (no host list yet, so nothing is dimmed). `frontier` becomes the frontier of the funded cards only, and
 * `fullFrontier` keeps the frontier across every card, so the chart can show how far the funded models fall short.
 */
export function applyFunding(cards, hostModels) {
  const hosts = Array.isArray(hostModels) ? hostModels : [];
  if (!hosts.length) return cards.map((c) => ({ ...c, funded: null, fullFrontier: Boolean(c.frontier) }));
  const keys = fundedHostKeys(hosts);
  const out = cards.map((c) => ({ ...c, funded: keys.has(modelKey(c.name)), fullFrontier: Boolean(c.frontier) }));
  const frontier = paretoSet(out.filter((c) => c.funded));
  return out.map((c) => ({ ...c, frontier: frontier.has(c) }));
}

/** The labels of host models that match no card, so the chart can say what it cannot place (no benchmark score). */
export function hostOnlyLabels(cards, hostModels) {
  const cardKeys = new Set(cards.map((c) => modelKey(c.name)));
  const seen = new Set();
  const out = [];
  for (const m of Array.isArray(hostModels) ? hostModels : []) {
    const label = String(m?.label || m?.id || "");
    const key = modelKey(label);
    if (!key || cardKeys.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
  }
  return out;
}

/** The frontier cards' places, in cost order, for the dashed line that joins them. */
export function frontierPath(cards) {
  return cards
    .filter((c) => c.frontier)
    .slice()
    .sort((a, b) => a.cost - b.cost)
    .map((c) => ({ left: c.left, top: c.top }));
}
