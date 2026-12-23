/**
 * The request for the next, stronger model after a run stopped short (step cap, loop guard, timeout). The next model
 * gets the same request, then what the stopped attempt did: its files are already changed on disk, so it must read them
 * rather than repeat the work. A second climb replaces the first handoff instead of stacking another.
 */

const MARK = "\n\n[Handoff: ";
const KEEP_STEPS = 6;
const MAX_STEP_CHARS = 160;

import { isFailureStopReason } from "./prompt-failure-log.js";

export type StoppedAttempt = { label: string; stopReason: string; steps: string[] };

/** `text` is part of the outcome the caller holds, but only the stop reason decides (see shouldClimb). */
export type ClimbOutcome = { stopReason: string | undefined; text?: string };

/**
 * Whether a stopped run climbs to the next model. Only the structured stop reason decides: a finished reply (end_turn)
 * that begins "Stopped:" is a success. The pool runtime sets guardian_stop or max_steps on every stop that carries such
 * text, and the timeout path sets timeout, so the reply text adds nothing but false climbs.
 */
export function shouldClimb(outcome: ClimbOutcome): boolean {
  return isFailureStopReason(outcome.stopReason);
}

export function climbHandoff(request: string, stopped: StoppedAttempt): string {
  const base = request.split(MARK)[0] ?? request;
  const body = [
    `${stopped.label} worked on this request and stopped (${stopped.stopReason}) after ${stopped.steps.length} steps. Files it already changed stay changed: read them before editing, and do not repeat its work.`,
  ];
  const tail = stopped.steps.slice(-KEEP_STEPS).map((s) => `- ${s.slice(0, MAX_STEP_CHARS)}`);
  if (tail.length > 0) body.push("Its last steps:", ...tail);
  return `${base}${MARK}${body.join("\n")}]`;
}
