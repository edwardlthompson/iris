import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * The live stream, kept per prompt, so a device that joins in the middle of a prompt can scroll back.
 * One JSON Lines file per prompt under ~/.iris/stream. Thought text is merged into one line per
 * stretch of writing, which keeps the files small. Each event carries its turn and a sequence number,
 * so a client that gets both the history and the live stream can skip what it already has.
 */

const KEEP_TURNS = 2;

export type TaggedEvent = {
  kind: string;
  turn: string;
  seq: number;
  at: number;
  [key: string]: unknown;
};
export type StreamTurn = {
  id: string;
  prompt: string;
  at: number;
  active: boolean;
  events: TaggedEvent[];
};

let current: { id: string; file: string; seq: number; pending: TaggedEvent | null } | null = null;

function dir(): string {
  return process.env.IRIS_STREAM_DIR ?? join(homedir(), ".iris", "stream");
}

function writeLine(file: string, value: unknown): void {
  try {
    appendFileSync(file, `${JSON.stringify(value)}\n`, "utf8");
  } catch {
    /* history is best effort: the live stream still works */
  }
}

/** Keeps the newest turns on disk and removes the rest. Ids sort by start time. */
function prune(): void {
  const d = dir();
  if (!existsSync(d)) return;
  const names = readdirSync(d)
    .filter((n) => n.endsWith(".jsonl"))
    .sort();
  for (const name of names.slice(0, Math.max(0, names.length - KEEP_TURNS))) {
    rmSync(join(d, name), { force: true });
  }
}

/** Starts a prompt's history. Returns its first event (the prompt), which clients show as a divider. */
export function beginStreamTurn(prompt: string, now = Date.now()): TaggedEvent {
  if (current) endStreamTurn();
  const id = `${now.toString(36).padStart(9, "0")}-${Math.random().toString(36).slice(2, 8)}`;
  const d = dir();
  mkdirSync(d, { recursive: true });
  const file = join(d, `${id}.jsonl`);
  current = { id, file, seq: 0, pending: null };
  const first: TaggedEvent = {
    kind: "turn",
    turn: id,
    seq: 0,
    at: now,
    prompt: String(prompt),
  };
  writeFileSync(file, `${JSON.stringify(first)}\n`, "utf8");
  prune();
  return first;
}

/**
 * Tags one live event with its turn and sequence number, and records it. Returns null when no prompt
 * is running (nothing to attach it to).
 */
export function recordStreamEvent(event: {
  kind: string;
  at: number;
  [key: string]: unknown;
}): TaggedEvent | null {
  if (!current) return null;
  current.seq += 1;
  const tagged: TaggedEvent = {
    ...event,
    turn: current.id,
    seq: current.seq,
    at: event.at,
  } as TaggedEvent;
  if (tagged.kind === "thought") {
    const pending = current.pending;
    if (pending && pending.part === tagged.part) {
      pending.text = `${String(pending.text)}${String(tagged.text ?? "")}`;
      pending.seq = tagged.seq;
    } else {
      flushPending();
      current.pending = { ...tagged };
    }
  } else {
    flushPending();
    writeLine(current.file, tagged);
  }
  return tagged;
}

function flushPending(): void {
  if (current?.pending) {
    writeLine(current.file, current.pending);
    current.pending = null;
  }
}

/** Ends the running prompt's history. Its last thought text is written out first. */
export function endStreamTurn(): void {
  flushPending();
  current = null;
}

/**
 * Records a step of a turn that no adapter streams (Cursor, Antigravity, the pool). It is kept only while
 * that turn is still the running one, so a late reply never lands in a newer prompt's history.
 */
export function recordLegStep(
  turnId: string,
  event: { kind: string; at: number; [key: string]: unknown },
): TaggedEvent | null {
  if (current?.id !== turnId) return null;
  if (event.kind === "thought" && event.part === "text" && replyAlreadyStreamed(event.text)) {
    return null;
  }
  return recordStreamEvent(event);
}

/**
 * True when the text still waiting to be written already ends with this reply. A leg that streams its text (the
 * pool) is also handed the whole reply at the end of the turn; recording it again showed the answer twice in the
 * Live view, and typed it out twice.
 */
function replyAlreadyStreamed(reply: unknown): boolean {
  const text = String(reply ?? "").trim();
  const pending = current?.pending;
  if (!text || !pending || pending.part !== "text") return false;
  return String(pending.text ?? "")
    .trimEnd()
    .endsWith(text);
}

/** Ends a turn's history, if it is still the running one. */
export function endLegTurn(turnId: string): void {
  if (current?.id === turnId) endStreamTurn();
}

function readTurn(file: string): { prompt: string; at: number; events: TaggedEvent[] } {
  const lines = readFileSync(file, "utf8")
    .split("\n")
    .filter((l) => l.trim());
  const events: TaggedEvent[] = [];
  let prompt = "";
  let at = 0;
  for (const line of lines) {
    try {
      const e = JSON.parse(line) as TaggedEvent;
      if (e.kind === "turn") {
        prompt = String(e.prompt ?? "");
        at = Number(e.at) || 0;
      }
      events.push(e);
    } catch {
      /* a half-written line is skipped */
    }
  }
  return { prompt, at, events };
}

/** The newest prompts, oldest first. The running prompt includes the thought text not yet written out. */
export function recentStreamTurns(limit = 2): StreamTurn[] {
  const d = dir();
  if (!existsSync(d)) return [];
  const names = readdirSync(d)
    .filter((n) => n.endsWith(".jsonl"))
    .sort()
    .slice(-Math.max(1, Math.min(limit, KEEP_TURNS)));
  return names.map((name) => {
    const id = name.replace(/\.jsonl$/, "");
    const turn = readTurn(join(d, name));
    const active = current?.id === id;
    const events =
      active && current?.pending ? [...turn.events, { ...current.pending }] : turn.events;
    return { id, prompt: turn.prompt, at: turn.at, active, events };
  });
}
