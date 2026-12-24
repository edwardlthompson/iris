import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { jsonArray, readStateFile } from "./state-file.js";

/**
 * Background subagents (A-035, A-043). A spawn_subagents call with background set starts its workers and returns at once,
 * with an id for each. Completed threads persist to `$IRIS_HOME/subagents.json` so they can be inspected or resumed across turns.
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

function storePath(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, "subagents.json");
}

function loadPersisted(): BackgroundSubagent[] {
  // Rule R-02: the store is written back merged with what it held, so an unreadable store is kept aside.
  return readStateFile(storePath(), [] as BackgroundSubagent[], (text) =>
    jsonArray<BackgroundSubagent>(text),
  );
}

function persistStates(): void {
  if (process.env.VITEST && !process.env.IRIS_HOME) return;
  try {
    const merged = [...states.values()].slice(-KEEP_MAX);
    writeFileSync(storePath(), JSON.stringify(merged, null, 2), "utf8");
  } catch {
    /* persistence is best-effort */
  }
}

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
  persistStates();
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
  persistStates();
  work().then(
    (text) => finish(state, "done", text),
    (err: unknown) => finish(state, "error", err instanceof Error ? err.message : String(err)),
  );
  return id;
}

export function backgroundSubagentStatus(id: string): BackgroundSubagent | null {
  return states.get(id) ?? loadPersisted().find((s) => s.id === id) ?? null;
}

/** List all live and persisted subagent threads, newest first (A-035). */
export function listSubagentThreads(): BackgroundSubagent[] {
  const byId = new Map<string, BackgroundSubagent>();
  for (const p of loadPersisted()) byId.set(p.id, p);
  for (const [id, live] of states) byId.set(id, live);
  return [...byId.values()].sort((a, b) => b.startedAt - a.startedAt).slice(0, KEEP_MAX);
}

/** Build a follow-up prompt continuing a prior subagent thread's work (A-035). */
export function buildSubagentResumePrompt(id: string, followUp: string): string | null {
  const prior = backgroundSubagentStatus(id);
  if (!prior) return null;
  return [
    `[Resuming Subagent ${prior.id} · Role: ${prior.role}]`,
    prior.output ? `Previous output:\n${prior.output.slice(0, 2500)}` : "",
    `Follow-up task:\n${followUp.trim()}`,
  ]
    .filter(Boolean)
    .join("\n\n");
}
