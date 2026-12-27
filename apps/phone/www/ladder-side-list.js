// The model ladder's side list and legend bands, as pure functions (no DOM). ladder-view.js draws what these return.
// Image categories are benchmark views: they take no routing overlay, and their side list names the models.

import { bandDefsFor, isFreeOnly } from "./ladder-build.js";

/** The Free band: local models, which cost $0 to run. */
export const FREE_BAND = { name: "Free", range: "$0 · Local", min: 0, max: 0.01 };

/** True for an image category (image_all, image_local, image_restricted, image_unrestricted). */
export const isImageCategory = (category) => String(category ?? "").startsWith("image_");

/**
 * The bands a chart's legend shows. A free-only list has the Free band alone; a list with some local models adds
 * Free to its price bands; every other list keeps its own price bands (LLM or image).
 */
export function legendBandsFor(cards, isImg) {
  const base = bandDefsFor(isImg);
  if (isFreeOnly(cards)) return [FREE_BAND];
  if (cards.some((c) => c.band === "Free")) return [...base, FREE_BAND];
  return base;
}

/**
 * Each band's best `perBand` cards, best first, each with its index in `cards` (so a row can select its dot).
 * Bands with no card are left out.
 */
export function topPerBand(cards, bands, perBand = 4) {
  return bands
    .map((band) => ({
      band,
      picks: cards
        .map((c, idx) => ({ c, idx }))
        .filter(({ c }) => c.band === band.name)
        .sort((a, z) => z.c.score - a.c.score)
        .slice(0, perBand),
    }))
    .filter((group) => group.picks.length > 0);
}
