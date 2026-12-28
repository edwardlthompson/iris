/**
 * Temporal validity & entity conflict resolution for bot memories (INSP-25).
 * Inspired by `getzep/graphiti` (temporal edges) and `mem0ai/mem0` (fact superseding).
 */

export type TemporalFact = {
  id: string;
  entity: string;
  predicate: string;
  value: string;
  validFrom: number;
  invalidAt?: number | null | undefined;
  supersededBy?: string | null | undefined;
};

/**
 * Inserts a new fact and automatically invalidates any active fact sharing `(entity, predicate)`
 * so outdated truths stop contradicting newer turns.
 */
export function upsertTemporalFact(
  facts: readonly TemporalFact[],
  next: Omit<TemporalFact, "invalidAt" | "supersededBy">,
): TemporalFact[] {
  const keyEntity = next.entity.trim().toLowerCase();
  const keyPred = next.predicate.trim().toLowerCase();
  const updated = facts.map((f) => {
    const active = f.invalidAt == null && !f.supersededBy;
    if (
      active &&
      f.id !== next.id &&
      f.entity.trim().toLowerCase() === keyEntity &&
      f.predicate.trim().toLowerCase() === keyPred
    ) {
      return { ...f, invalidAt: next.validFrom, supersededBy: next.id };
    }
    return f;
  });
  return [...updated, { ...next, invalidAt: null, supersededBy: null }];
}

/** Returns only facts valid at timestamp `atMs` (defaults to now). */
export function activeFactsAt(facts: readonly TemporalFact[], atMs = Date.now()): TemporalFact[] {
  return facts.filter((f) => f.validFrom <= atMs && (f.invalidAt == null || f.invalidAt > atMs));
}
