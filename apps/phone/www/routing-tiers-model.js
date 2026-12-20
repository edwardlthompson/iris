// Routing menu, pure logic (no DOM). Auto / Manual choose how a model is picked; the tier checklist chooses which
// tiers Auto may use. The host keeps the same list (prefs.disabledTiers) and never routes into an off tier.

export const TIER_ROWS = [
  { id: "free", label: "Free", hint: "$0 · Local models on this PC" },
  { id: "savings", label: "Savings", hint: "Through $1.58" },
  { id: "balanced", label: "Balanced", hint: "Through $4.99" },
  { id: "expensive", label: "Expensive", hint: "Above $4.99 · the most expensive models" },
];

const TIER_IDS = TIER_ROWS.map((t) => t.id);

/** Tier names saved before the collapse to three tiers: performance became balanced, max became expensive. */
const LEGACY_TIER = { performance: "balanced", max: "expensive" };

/** A tier name from stored or received data, with the pre-collapse names mapped to their new tier. */
export function tierId(value) {
  return Object.hasOwn(LEGACY_TIER, value) ? LEGACY_TIER[value] : value;
}

/** The switched-off tiers from a stored or received value. Unknown names drop out; all three off is not allowed. */
export function cleanDisabledTiers(value) {
  if (!Array.isArray(value)) return [];
  const named = new Set(value.map(tierId));
  const off = TIER_IDS.filter((id) => named.has(id));
  return off.length >= TIER_IDS.length ? [] : off;
}

/** Flips one tier. The last tier left on cannot be switched off, so the list comes back unchanged. */
export function toggleTier(disabled, id) {
  const off = cleanDisabledTiers(disabled);
  if (!TIER_IDS.includes(id)) return off;
  if (off.includes(id)) return off.filter((t) => t !== id);
  return cleanDisabledTiers([...off, id]).includes(id) ? [...off, id] : off;
}

/** The checklist rows, each with whether it is on and whether it is the last one on (and so cannot be switched off). */
export function tierChecklist(disabled) {
  const off = cleanDisabledTiers(disabled);
  const onCount = TIER_IDS.length - off.length;
  return TIER_ROWS.map((t) => {
    const on = !off.includes(t.id);
    return { ...t, on, last: on && onCount === 1 };
  });
}
