/** A cheap model's yes or no on a routine's rule, given what just happened. */
export type Judge = (rule: string, context: string) => Promise<boolean>;

export type MainResult = { ok: boolean; text: string };

export type GateOutcome =
  | { status: "ran"; result: MainResult }
  | { status: "judged_no" }
  | { status: "judge_failed"; message: string };

/**
 * The judgment check (Phase 1). With a rule, the judge runs first, and the main turn runs only on yes. With no rule,
 * the main turn runs. A judge that fails counts as no, so a broken check never starts the main turn.
 */
export async function gateAndRun(
  rule: string | undefined,
  context: string,
  judge: Judge,
  runMain: () => Promise<MainResult>,
): Promise<GateOutcome> {
  const trimmed = rule?.trim();
  if (trimmed) {
    let verdict: boolean;
    try {
      verdict = await judge(trimmed, context);
    } catch (err) {
      return { status: "judge_failed", message: err instanceof Error ? err.message : String(err) };
    }
    if (!verdict) return { status: "judged_no" };
  }
  try {
    return { status: "ran", result: await runMain() };
  } catch (err) {
    return {
      status: "ran",
      result: { ok: false, text: err instanceof Error ? err.message : String(err) },
    };
  }
}
