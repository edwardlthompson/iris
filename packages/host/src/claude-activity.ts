import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/** Last path segment of a working directory, for either separator, on any OS. */
function folderName(cwd: string): string {
  return cwd.split(/[\\/]/).filter(Boolean).pop() ?? "";
}

/** A session stays busy this long after its last hook event or transcript write. */
export const ACTIVE_WINDOW_MS = 10 * 60_000;

/** An ended session's marker is kept this long, so the watcher can still report its last reply. */
const ENDED_KEEP_MS = 60_000;

/** An idle marker is kept this long. An open session writes a new one on its next prompt. */
const IDLE_KEEP_MS = 24 * 60 * 60_000;

const LAST_MESSAGE_CHARS = 400;

/** The Claude Code hook fields that Iris reads. Prompt text is never read. */
export interface HookInput {
  hook_event_name?: unknown;
  session_id?: unknown;
  cwd?: unknown;
  transcript_path?: unknown;
  background_tasks?: unknown;
  last_assistant_message?: unknown;
}

/** One session's marker file, written by the hook. */
export interface ClaudeActivityRecord {
  session: string;
  folder: string;
  state: "active" | "idle" | "ended";
  since: number;
  updatedAt: number;
  transcript: string | null;
  background: number;
  lastMessage: string | null;
  origin: string | null;
}

/** A Claude Code session as the host sees it now. */
export interface ClaudeSession {
  session: string;
  folder: string;
  since: number;
  running: boolean;
  lastMessage: string | null;
}

/** A turn that was running at the last check and has stopped since. */
export interface FinishedTurn {
  folder: string;
  text: string | null;
}

export type HookResult = "written" | "ignored";

export function claudeActivityDir(): string {
  return join(process.env.IRIS_HOME || join(homedir(), ".iris"), "activity");
}

/** The marker's file name for a session. Only letters, digits, dashes and underscores survive. */
export function markerName(session: string): string {
  const safe = session.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 120);
  return `${safe || "unknown"}.json`;
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function countBackground(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function readRecord(file: string): ClaudeActivityRecord | null {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Partial<ClaudeActivityRecord>;
    if (typeof raw.session !== "string" || typeof raw.updatedAt !== "number") return null;
    if (raw.state !== "active" && raw.state !== "idle" && raw.state !== "ended") return null;
    return {
      session: raw.session,
      folder: typeof raw.folder === "string" ? raw.folder : "Claude Code",
      state: raw.state,
      since: typeof raw.since === "number" ? raw.since : raw.updatedAt,
      updatedAt: raw.updatedAt,
      transcript: typeof raw.transcript === "string" ? raw.transcript : null,
      background: typeof raw.background === "number" ? raw.background : 0,
      lastMessage: typeof raw.lastMessage === "string" ? raw.lastMessage : null,
      origin: typeof raw.origin === "string" ? raw.origin : null,
    };
  } catch {
    return null;
  }
}

function transcriptModified(path: string | null): number {
  if (!path) return 0;
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

type Common = Pick<ClaudeActivityRecord, "session" | "folder" | "transcript" | "origin">;

function stopRecord(
  common: Common,
  previous: ClaudeActivityRecord | null,
  input: HookInput,
  now: number,
): ClaudeActivityRecord {
  const background = countBackground(input.background_tasks);
  const message = text(input.last_assistant_message)?.slice(0, LAST_MESSAGE_CHARS) ?? null;
  return {
    ...common,
    state: background > 0 ? "active" : "idle",
    since: previous?.since ?? now,
    updatedAt: now,
    background,
    lastMessage: message ?? previous?.lastMessage ?? null,
  };
}

/** SessionEnd keeps the last reply, so the watcher can still report the turn that ended with the session. */
function endedRecord(
  common: Common,
  previous: ClaudeActivityRecord | null,
  now: number,
): ClaudeActivityRecord {
  return {
    ...common,
    state: "ended",
    since: previous?.since ?? now,
    updatedAt: now,
    background: 0,
    lastMessage: previous?.lastMessage ?? null,
  };
}

/**
 * Applies one hook event to the session's marker. UserPromptSubmit starts a busy stretch. Stop ends it,
 * unless background tasks are still running. SessionEnd marks the session ended. Runs that Iris started
 * itself (origin "iris") are skipped, because Iris already tracks them.
 */
export function applyHookEvent(
  input: HookInput,
  origin: string | null,
  now: number,
  dir: string,
): HookResult {
  const session = text(input.session_id);
  if (!session || origin === "iris") return "ignored";
  const event = text(input.hook_event_name);
  if (event !== "UserPromptSubmit" && event !== "Stop" && event !== "SessionEnd") return "ignored";

  const file = join(dir, markerName(session));
  const previous = existsSync(file) ? readRecord(file) : null;
  const common: Common = {
    session,
    folder: folderName(text(input.cwd) ?? "") || "Claude Code",
    transcript: text(input.transcript_path),
    origin,
  };
  const record: ClaudeActivityRecord =
    event === "UserPromptSubmit"
      ? {
          ...common,
          state: "active",
          since: now,
          updatedAt: now,
          background: 0,
          lastMessage: null,
        }
      : event === "Stop"
        ? stopRecord(common, previous, input, now)
        : endedRecord(common, previous, now);
  mkdirSync(dir, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(record), "utf8");
  renameSync(tmp, file);
  return "written";
}

/**
 * Every session marker, oldest start first. A session is running when its marker says active, it is not an
 * Iris run, and something moved within the active window: a hook event, or a write to its transcript.
 */
export function readClaudeSessions(now = Date.now(), dir = claudeActivityDir()): ClaudeSession[] {
  let names: string[];
  try {
    names = existsSync(dir) ? readdirSync(dir) : [];
  } catch {
    return [];
  }
  const out: ClaudeSession[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const record = readRecord(join(dir, name));
    if (!record) continue;
    const lastSeen = Math.max(record.updatedAt, transcriptModified(record.transcript));
    out.push({
      session: record.session,
      folder: record.folder,
      since: record.since,
      running:
        record.state === "active" && record.origin !== "iris" && now - lastSeen <= ACTIVE_WINDOW_MS,
      lastMessage: record.lastMessage,
    });
  }
  return out.sort((a, b) => a.since - b.since);
}

/** Removes markers that are no longer needed: ended sessions a minute after they ended, idle ones after a day. */
export function pruneMarkers(now = Date.now(), dir = claudeActivityDir()): number {
  let names: string[];
  try {
    names = existsSync(dir) ? readdirSync(dir) : [];
  } catch {
    return 0;
  }
  let removed = 0;
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const file = join(dir, name);
    const record = readRecord(file);
    if (!record) continue;
    const age = now - record.updatedAt;
    const stale =
      (record.state === "ended" && age > ENDED_KEEP_MS) ||
      (record.state === "idle" && age > IDLE_KEEP_MS);
    if (stale) {
      rmSync(file, { force: true });
      removed += 1;
    }
  }
  return removed;
}

/** Turns that were running at the last check and have stopped since, with the reply they ended with. */
export function finishedTurns(
  previous: ReadonlyMap<string, ClaudeSession>,
  current: readonly ClaudeSession[],
): FinishedTurn[] {
  const now = new Map(current.map((s) => [s.session, s] as const));
  const done: FinishedTurn[] = [];
  for (const [id, before] of previous) {
    if (!before.running) continue;
    const after = now.get(id);
    if (after?.running) continue;
    done.push({ folder: before.folder, text: after?.lastMessage ?? null });
  }
  return done;
}

/** Checks the markers every few seconds and reports each turn that ends. Returns a function that stops the check. */
export function startClaudeActivityWatch(
  onFinished: (turn: FinishedTurn) => void,
  intervalMs = 2000,
  dir = claudeActivityDir(),
): () => void {
  let previous = new Map<string, ClaudeSession>();
  const timer = setInterval(() => {
    const sessions = readClaudeSessions(Date.now(), dir);
    for (const turn of finishedTurns(previous, sessions)) onFinished(turn);
    previous = new Map(sessions.map((s) => [s.session, s] as const));
    pruneMarkers(Date.now(), dir);
  }, intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
