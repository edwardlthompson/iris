/**
 * Counts identical failing tool calls within one run. From the third repeat on, the reply to the model says so and asks
 * it to change course, so a call that keeps failing is never answered as if it were new. The counts map belongs to the run.
 */
export const REPEAT_LIMIT = 3;

export function repeatedFailureNote(
  counts: Map<string, number>,
  name: string,
  rawArgs: string | undefined,
  failed: boolean,
): string {
  if (!failed) return "";
  const signature = `${name}|${rawArgs ?? ""}`;
  const repeats = (counts.get(signature) ?? 0) + 1;
  counts.set(signature, repeats);
  if (repeats < REPEAT_LIMIT) return "";
  return `\n\n[Guardian: this exact call has failed ${repeats} times. Change its input or stop and report the failure.]`;
}
