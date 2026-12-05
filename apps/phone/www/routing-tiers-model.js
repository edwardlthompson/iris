// Routing menu, pure logic (no DOM). Auto / Manual choose how a model is picked; the tier checklist chooses which
// performance tiers Auto may use. The host keeps the same list (prefs.disabledTiers) and never routes into an off tier.

export const TIER_ROWS = [
  { id: "savings", label: "Savings", hint: "Through $1.58" },
  { id: "balanced", label: "Balanced", hint: "Through $3.49" },
  { id: "performance", label: "Performance", hint: "Through $4.69" },
  { id: "max", label: "Max", hint: "Above $4.69 · the most expensive models" },
];

const TIER_IDS = TIER_ROWS.map((t) => t.id);

/** The switched-off tiers from a stored or received value. Unknown names drop out; all four off is not allowed. */
export function cleanDisabledTiers(value) {
  if (!Array.isArray(value)) return [];
  const off = TIER_IDS.filter((id) => value.includes(id));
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
