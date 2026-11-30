/** The legs the phone can choose, under the names the phone sends them. */
export const LEG_IDS = ["cursor", "antigravity", "claude", "pool", "grok"] as const;

/**
 * The leg a prompt is pinned to. Only a Manual model pick pins, to the leg of the model it names. Auto and the
 * presets may run on any leg, so the leg the phone sent is ignored for them.
 */
export function pinnedLeg(mode: string | undefined, leg: string | undefined): string | undefined {
  return mode === "manual" ? leg : undefined;
}

/**
 * Keeps only the models of a pinned leg, so a Manual prompt never runs on another leg. No pin, or a leg the host
 * does not know, keeps every model.
 */
export function legFilter(leg: string | undefined): (model: { leg: string }) => boolean {
  if (!leg || !(LEG_IDS as readonly string[]).includes(leg)) return () => true;
  return (model) => model.leg === leg;
}
