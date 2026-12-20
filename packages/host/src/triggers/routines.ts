import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cronMatchesDate } from "../bots-schedules.js";
import type { GithubItem, GithubOutcome, PollResult } from "../github-connector.js";
import { gateAndRun, type Judge, type MainResult } from "./judgment.js";
import { MAX_ROUTINES_PER_BOT, RUN_RECORDS_KEPT, RunLimiter } from "./limits.js";
import { checkWatchUrl, checkWatchedPage, type WatchState } from "./watch-page.js";

export type GithubFilter = "any" | "pr" | "issue" | "mention";
const GITHUB_FILTERS: readonly GithubFilter[] = ["any", "pr", "issue", "mention"];

export type GitTriggerEvent = "push" | "commit" | "ci_failure";

export type RoutineTrigger =
  | { kind: "schedule"; cron: string }
  | { kind: "watch"; url: string }
  | { kind: "github"; filter: GithubFilter }
  | { kind: "file_change"; path: string }
  | { kind: "webhook"; secret?: string }
  | { kind: "git"; event: GitTriggerEvent }
  | { kind: "email"; query?: string }
  | { kind: "calendar"; icsUrl: string; leadMinutes?: number; match?: string };

export type RunTrigger =
  | "schedule"
  | "watch"
  | "github"
  | "file_change"
  | "webhook"
  | "git"
  | "email"
  | "calendar"
  | "manual";

export type RunRecord = {
  at: number;
  trigger: RunTrigger;
  outcome: "ran" | "judged_no" | "limited" | "error";
  detail: string;
};

export type Routine = {
  id: string;
  botId: string;
  name: string;
  trigger: RoutineTrigger;
  /** A plain-language rule that a cheap model checks first. Empty means no check. */
  rule?: string | undefined;
  prompt: string;
  enabled: boolean;
  createdAt: number;
  /** The last run the limits let through. A scheduled routine waits five minutes after it. */
  lastRunAt?: number | undefined;
  /** The last check of a watched page: when it ran, and the hash of its text. */
  watch?: WatchState | undefined;
  runs: RunRecord[];
};

export type RoutineInput = {
  id?: string | undefined;
  botId: string;
  name: string;
  trigger: RoutineTrigger;
  rule?: string | undefined;
  prompt: string;
  enabled?: boolean | undefined;
};

const ROUTINES_FILE = "routines.json";

/** Why a routine cannot be saved, or null when it can. */
export function checkRoutineInput(input: RoutineInput): string | null {
  if (!input.botId.trim()) return "A routine needs a bot.";
  const name = input.name.trim();
  if (!name || name.length > 80) return "A routine needs a name of 1 to 80 characters.";
  const prompt = input.prompt.trim();
  if (!prompt || prompt.length > 4000) return "A routine needs a prompt of 1 to 4000 characters.";
  if ((input.rule ?? "").length > 500) return "A rule can be 500 characters at most.";
  const trigger = input.trigger;
  if (trigger.kind === "schedule") {
    return isCron(trigger.cron)
      ? null
      : "The schedule needs a five-field cron expression, such as 0 7 * * *.";
  }
  if (trigger.kind === "watch") return checkWatchUrl(trigger.url);
  if (trigger.kind === "calendar") {
    return trigger.icsUrl.trim() ? null : "Calendar trigger needs an ICS URL or file path.";
  }
  if (trigger.kind === "file_change")
    return trigger.path.trim() ? null : "File change trigger needs a path.";
  if (trigger.kind === "webhook" || trigger.kind === "git" || trigger.kind === "email") return null;
  if (!GITHUB_FILTERS.includes(trigger.filter)) {
    return "The GitHub filter must be any, pr, issue or mention.";
  }
  return null;
}

function isCron(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  return fields.length === 5 && fields.every((field) => /^[0-9*,/-]+$/.test(field));
}

function routinesFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, ROUTINES_FILE);
}

export function listRoutines(): Routine[] {
  const file = routinesFile();
  if (!existsSync(file)) return [];
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return Array.isArray(raw) ? (raw as Routine[]) : [];
  } catch {
    return [];
  }
}

function writeRoutines(items: Routine[]): void {
  writeFileSync(routinesFile(), JSON.stringify(items, null, 2), "utf8");
}

/**
 * Saves a routine. A new routine needs room under its bot's limit. An edit keeps the id, the creation time and the run
 * records. The watch state is kept only while the watched address stays the same.
 */
export function saveRoutine(input: RoutineInput, now = Date.now()): Routine {
  const problem = checkRoutineInput(input);
  if (problem) throw new Error(problem);
  const items = listRoutines();
  const idx = input.id ? items.findIndex((r) => r.id === input.id) : -1;
  const prev = idx >= 0 ? items[idx] : undefined;
  if (!prev && items.filter((r) => r.botId === input.botId).length >= MAX_ROUTINES_PER_BOT) {
    throw new Error(`A bot can have ${MAX_ROUTINES_PER_BOT} routines.`);
  }
  const sameWatch =
    prev?.trigger.kind === "watch" &&
    input.trigger.kind === "watch" &&
    prev.trigger.url === input.trigger.url;
  const saved: Routine = {
    id: prev?.id ?? randomBytes(4).toString("hex"),
    botId: input.botId,
    name: input.name.trim(),
    trigger: input.trigger,
    rule: input.rule?.trim() || undefined,
    prompt: input.prompt.trim(),
    enabled: input.enabled !== false,
    createdAt: prev?.createdAt ?? now,
    lastRunAt: prev?.lastRunAt,
    watch: sameWatch ? prev?.watch : undefined,
    runs: prev?.runs ?? [],
  };
  if (prev) items[idx] = saved;
  else items.push(saved);
  writeRoutines(items);
  return saved;
}

export function deleteRoutine(id: string): boolean {
  const items = listRoutines();
  const next = items.filter((r) => r.id !== id);
  if (next.length === items.length) return false;
  writeRoutines(next);
  return true;
}

/**
 * Saves what a pass did: the run records, the last run time and the watch state of each routine it touched. Those fields
 * are merged into the store as it is now, so an edit made while the pass ran is kept.
 */
export function saveTickResults(updated: Routine[]): void {
  const byId = new Map(updated.map((r): [string, Routine] => [r.id, r]));
  const items = listRoutines().map((r) => {
    const fresh = byId.get(r.id);
    return fresh ? { ...r, lastRunAt: fresh.lastRunAt, watch: fresh.watch, runs: fresh.runs } : r;
  });
  writeRoutines(items);
}

/** Adds a run record and keeps only the newest ones. */
export function addRunRecord(routine: Routine, record: RunRecord): Routine {
  return { ...routine, runs: [...routine.runs, record].slice(-RUN_RECORDS_KEPT) };
}

/** GitHub is polled at most this often, for all routines together. */
export const GITHUB_POLL_MS = 5 * 60_000;

export type TickDeps = {
  judge: Judge;
  runMain: (routine: Routine, context: string) => Promise<MainResult>;
  fetchText: (url: string) => Promise<string>;
  /**
   * One GitHub poll (GithubConnector.pollOnce). Leave it out when GitHub is not connected, or when reads are held for
   * approval, since a held poll would never run.
   */
  pollGithub?: (() => Promise<GithubOutcome<PollResult>>) | undefined;
  limiter: RunLimiter;
};

/** What the tick keeps between passes. It is in memory, so after a restart the next GitHub poll is a baseline again. */
export type TickState = { githubPolledAt?: number | undefined; githubBaselined: boolean };

export function newTickState(): TickState {
  return { githubBaselined: false };
}

function clip(text: string, max = 400): string {
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

/** One pass over the routines at `now`. Returns them as they are after the pass; the caller saves them. */
export async function tickRoutines(
  routines: Routine[],
  now: number,
  deps: TickDeps,
  state: TickState,
): Promise<Routine[]> {
  const github = await pollGithubIfDue(now, deps, state);
  const out: Routine[] = [];
  for (const routine of routines) {
    out.push(routine.enabled ? await tickOne(routine, now, deps, github) : routine);
  }
  return out;
}

/** Runs one routine now, for the Run now button. It counts toward the hourly limits but not the five-minute gap. */
export function runRoutineNow(routine: Routine, now: number, deps: TickDeps): Promise<Routine> {
  return fire(routine, "manual", "Run now, by the owner.", now, deps, false);
}

/** The new GitHub items since the last poll, or undefined when no poll was due, the poll failed, or it was the baseline. */
async function pollGithubIfDue(
  now: number,
  deps: TickDeps,
  state: TickState,
): Promise<GithubItem[] | undefined> {
  if (!deps.pollGithub) return undefined;
  if (state.githubPolledAt !== undefined && now - state.githubPolledAt < GITHUB_POLL_MS) {
    return undefined;
  }
  state.githubPolledAt = now;
  const res = await deps.pollGithub();
  if (res.status !== "done") return undefined;
  const first = !state.githubBaselined;
  state.githubBaselined = true;
  return first ? undefined : res.value.items;
}

async function tickOne(
  routine: Routine,
  now: number,
  deps: TickDeps,
  github: GithubItem[] | undefined,
): Promise<Routine> {
  const trigger = routine.trigger;
  if (trigger.kind === "schedule") {
    if (!cronMatchesDate(trigger.cron, new Date(now))) return routine;
    const when = new Date(now).toISOString();
    return fire(routine, "schedule", `Scheduled for ${when}.`, now, deps, true);
  }
  if (trigger.kind === "watch") {
    const check = await checkWatchedPage(routine.watch ?? {}, now, deps.fetchText, trigger.url);
    if (!check.checked) return routine;
    const next: Routine = { ...routine, watch: check.state };
    if (check.error) {
      return addRunRecord(next, {
        at: now,
        trigger: "watch",
        outcome: "error",
        detail: clip(check.error),
      });
    }
    if (!check.changed) return next;
    return fire(next, "watch", `The watched page ${trigger.url} changed.`, now, deps, false);
  }
  if (trigger.kind !== "github") return routine;
  const hits = (github ?? []).filter(
    (item) => trigger.filter === "any" || item.kind === trigger.filter,
  );
  if (!hits.length) return routine;
  const summary = hits.map((h) => `${h.kind} ${h.repo}#${h.number} ${h.title}`).join("; ");
  return fire(routine, "github", `New GitHub items: ${summary}.`, now, deps, false);
}

/** Starts one run if the limits allow it, then runs the judgment check and, on yes, the main turn. Records the outcome. */
async function fire(
  routine: Routine,
  trigger: RunTrigger,
  context: string,
  now: number,
  deps: TickDeps,
  scheduled: boolean,
): Promise<Routine> {
  const gate = deps.limiter.check(routine.id, now, { scheduled, lastRunAt: routine.lastRunAt });
  if (!gate.ok) {
    return addRunRecord(routine, { at: now, trigger, outcome: "limited", detail: gate.reason });
  }
  deps.limiter.record(routine.id, now);
  const started: Routine = { ...routine, lastRunAt: now };
  const judged = await gateAndRun(routine.rule, context, deps.judge, () =>
    deps.runMain(routine, context),
  );
  switch (judged.status) {
    case "judged_no":
      return addRunRecord(started, {
        at: now,
        trigger,
        outcome: "judged_no",
        detail: "The judgment check said no, so the main turn did not run.",
      });
    case "judge_failed":
      return addRunRecord(started, {
        at: now,
        trigger,
        outcome: "error",
        detail: clip(`The judgment check failed: ${judged.message}`),
      });
    case "ran":
      return addRunRecord(
        started,
        judged.result.ok
          ? { at: now, trigger, outcome: "ran", detail: clip(judged.result.text) }
          : { at: now, trigger, outcome: "error", detail: clip(judged.result.text) },
      );
  }
}
