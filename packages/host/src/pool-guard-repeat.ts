/**
 * Counts identical failing tool calls within one run. The third identical failure ends the run: the same call has
 * failed three times, so Iris stops it instead of letting the model try it again. The counts map belongs to the run.
 */
export const REPEAT_LIMIT = 3;

export type RepeatedFailure = {
  /** The note for the model. Empty until the limit is reached. */
  note: string;
  /** True when this failure reaches the limit, so the run must stop. */
  stop: boolean;
  /** How many identical failures this call has had in the run, counting this one. */
  repeats: number;
};

export function repeatedFailure(
  counts: Map<string, number>,
  name: string,
  rawArgs: string | undefined,
  failed: boolean,
): RepeatedFailure {
  if (!failed) return { note: "", stop: false, repeats: 0 };
  const signature = `${name}|${rawArgs ?? ""}`;
  const repeats = (counts.get(signature) ?? 0) + 1;
  counts.set(signature, repeats);
  if (repeats < REPEAT_LIMIT) return { note: "", stop: false, repeats };
  return {
    note: `\n\n[Guardian: this exact call has failed ${repeats} times. Change its input or stop and report the failure.]`,
    stop: true,
    repeats,
  };
}

/** The note alone, for a caller that only adds it to the reply. */
export function repeatedFailureNote(
  counts: Map<string, number>,
  name: string,
  rawArgs: string | undefined,
  failed: boolean,
): string {
  return repeatedFailure(counts, name, rawArgs, failed).note;
}
