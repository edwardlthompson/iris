/**
 * Background subagents (A-043). A spawn_subagents call with background set starts its workers and returns at once,
 * with an id for each. The turn does not wait for them. A worker's answer is kept here until the turn asks for it
 * with subagent_status. When a worker ends, the phone gets a notice through the sink the control layer sets.
 */

export type BackgroundSubagent = {
  id: string;
  role: string;
  status: "running" | "done" | "error";
  /** The worker's answer, or its error message. At most OUTPUT_MAX characters. */
  output: string;
  startedAt: number;
  endedAt: number | null;
};

const OUTPUT_MAX = 4000;
/** Finished answers are kept this long, and at most this many are kept. A running worker is never dropped. */
const KEEP_MS = 30 * 60_000;
const KEEP_MAX = 50;

const states = new Map<string, BackgroundSubagent>();
let sink: ((state: BackgroundSubagent) => void) | null = null;
let seq = 0;

/** Tells the owner's phone when a background worker ends. Pass null to stop. */
export function setSubagentDoneSink(fn: ((state: BackgroundSubagent) => void) | null): void {
  sink = fn;
}

function prune(now: number): void {
  for (const [id, s] of states) {
    if (s.endedAt !== null && now - s.endedAt > KEEP_MS) states.delete(id);
  }
  for (const s of [...states.values()]) {
    if (states.size < KEEP_MAX) break;
    if (s.endedAt !== null) states.delete(s.id);
  }
}

function finish(state: BackgroundSubagent, status: "done" | "error", text: string): void {
  state.status = status;
  state.output = text.slice(0, OUTPUT_MAX);
  state.endedAt = Date.now();
  try {
    sink?.(state);
  } catch {
    /* the notice is best effort; the answer is kept either way */
  }
}

/** Starts a worker and returns its id straight away. */
export function startBackgroundSubagent(role: string, work: () => Promise<string>): string {
  prune(Date.now());
  seq += 1;
  const id = `bg-${seq}`;
  const state: BackgroundSubagent = {
    id,
    role,
    status: "running",
    output: "",
    startedAt: Date.now(),
    endedAt: null,
  };
  states.set(id, state);
  work().then(
    (text) => finish(state, "done", text),
    (err: unknown) => finish(state, "error", err instanceof Error ? err.message : String(err)),
  );
  return id;
}

export function backgroundSubagentStatus(id: string): BackgroundSubagent | null {
  return states.get(id) ?? null;
}
