// The frontier ladder's colours, access and frontier line (Sprint 37, rows 77 and 78). Pure, so node tests cover it.
// ladder-model.js holds the cards and the scales; ladder-view.js draws what these return.
import { servedVendors } from "./ladder-model.js";

export const BAND_COLOR = { Max: "#ffb400", Performance: "#4361ee", Balanced: "#2ec4b6", Savings: "#9b5de5" };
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

/** A card's colour: its band in Performance, its vendor in Company. */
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

/** The frontier cards' places, in cost order, for the dashed line that joins them. */
export function frontierPath(cards) {
  return cards
    .filter((c) => c.frontier)
    .slice()
    .sort((a, b) => a.cost - b.cost)
    .map((c) => ({ left: c.left, top: c.top }));
}
