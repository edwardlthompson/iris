/**
 * Multi-Model Arena runs (A-045). The owner's prompt goes to two different models at once, and both answers come
 * back for a vote. The vote itself is recorded by recordArenaVote in arena-workflow.ts.
 */

/**
 * Two different models for an arena run, or null when fewer than two are available. A preferred model that is on
 * the list goes first; the other is the first different model.
 */
export function pickArenaPair(
  candidates: readonly string[],
  preferred?: string,
): [string, string] | null {
  const unique = [...new Set(candidates.filter((m) => typeof m === "string" && m.length > 0))];
  if (unique.length < 2) return null;
  const first = preferred && unique.includes(preferred) ? preferred : (unique[0] as string);
  const second = unique.find((m) => m !== first);
  return second ? [first, second] : null;
}

export type ArenaAnswer = { model: string; text: string };

/**
 * Asks both models the same prompt at once. A model that fails keeps its place, with the reason as its answer, so the
 * other answer still shows.
 */
export async function runArenaPair(
  prompt: string,
  pair: readonly [string, string],
  run: (model: string, prompt: string) => Promise<string>,
): Promise<{ a: ArenaAnswer; b: ArenaAnswer }> {
  const ask = (model: string): Promise<ArenaAnswer> =>
    run(model, prompt).then(
      (text) => ({ model, text }),
      (err: unknown) => ({
        model,
        text: `Could not answer: ${err instanceof Error ? err.message : String(err)}`,
      }),
    );
  const [a, b] = await Promise.all([ask(pair[0]), ask(pair[1])]);
  return { a, b };
}
