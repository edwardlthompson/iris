import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cronMatchesDate } from "../bots-schedules.js";
import type { GithubItem, GithubOutcome, PollResult } from "../github-connector.js";
import { eventMs, fetchLiveIcsEvents, parseIcs, type IcsEvent } from "../connectors/ics.js";
import { checkFileTriggerChanged } from "../schedule-nl.js";
import { gateAndRun, type Judge, type MainResult } from "./judgment.js";
import { MAX_ROUTINES_PER_BOT, RUN_RECORDS_KEPT, RunLimiter } from "./limits.js";
import { pollFeedNewItems } from "./rss-feed.js";
import { checkWatchUrl, checkWatchedPage, type WatchState } from "./watch-page.js";
import { drainRoutineEvents, recordDeadLetter, verifyWebhookAuth } from "./webhook-server.js";
import { jsonArray, readStateFile } from "../state-file.js";
import { emitProducerEvent } from "../feed/feed-producers.js";
import { evaluateRoutineChecklist, recordBotFinding, routineParts } from "../openbot-routines.js";

export type GithubFilter = "any" | "pr" | "issue" | "mention";
const GITHUB_FILTERS: readonly GithubFilter[] = ["any", "pr", "issue", "mention"];

export type GitTriggerEvent = "push" | "commit" | "ci_failure";

export type RoutineTrigger =
  | { kind: "schedule"; cron: string; timezone?: string | undefined }
  | { kind: "watch"; url: string; selector?: string | undefined; jsonPath?: string | undefined }
  | { kind: "github"; filter: GithubFilter }
  | { kind: "file_change"; path: string; lastMtimeMs?: number | undefined }
  | { kind: "rss"; url: string }
  | { kind: "webhook"; secret?: string | undefined }
  | { kind: "git"; event: GitTriggerEvent }
  | { kind: "email"; query?: string | undefined }
  | {
      kind: "calendar";
      icsUrl: string;
      leadMinutes?: number | undefined;
      match?: string | undefined;
    };

export type RunTrigger =
  | "schedule"
  | "watch"
  | "github"
  | "file_change"
  | "rss"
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
  if (trigger.kind === "watch" || trigger.kind === "rss") return checkWatchUrl(trigger.url);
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

export function isCron(cron: string): boolean {
  const fields = cron.trim().split(/\s+/);
  return fields.length === 5 && fields.every((field) => /^[0-9A-Za-z*,/#LW-]+$/.test(field));
}

function routinesFile(): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, ROUTINES_FILE);
}

export function listRoutines(): Routine[] {
  // Rule R-02: an unreadable list is kept aside, never treated as empty and written over.
  return readStateFile<Routine[]>(routinesFile(), [], jsonArray);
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
    return fresh
      ? {
          ...r,
          trigger: fresh.trigger,
          lastRunAt: fresh.lastRunAt,
          watch: fresh.watch,
          runs: fresh.runs,
        }
      : r;
  });
  writeRoutines(items);
}

/** Adds a run record and keeps only the newest ones. */
export function addRunRecord(routine: Routine, record: RunRecord): Routine {
  emitProducerEvent("routine.ran", {
    actor: routine.botId || routine.id,
    refs: [routine.id],
    interrupt: record.outcome === "error" ? "notify" : "badge",
    summary: `${routine.name}: ${record.outcome} — ${record.detail}`,
  });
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

export async function dryRunRoutine(
  routine: Routine,
  now: number,
  deps: Pick<TickDeps, "judge" | "limiter">,
  sampleContext = "Dry-run preview context.",
): Promise<{ wouldRun: boolean; reason: string; triggerKind: RoutineTrigger["kind"] }> {
  const gate = deps.limiter.check(routine.id, now, {
    scheduled: routine.trigger.kind === "schedule",
    lastRunAt: routine.lastRunAt,
  });
  if (!gate.ok) return { wouldRun: false, reason: gate.reason, triggerKind: routine.trigger.kind };
  if (!routine.rule?.trim()) {
    return {
      wouldRun: true,
      reason: "No rule guard — would execute main turn.",
      triggerKind: routine.trigger.kind,
    };
  }
  try {
    const ok = await deps.judge(routine.rule, sampleContext);
    return {
      wouldRun: ok,
      reason: ok
        ? "Judge returned yes — would execute main turn."
        : "Judge returned no — would skip.",
      triggerKind: routine.trigger.kind,
    };
  } catch (err) {
    return {
      wouldRun: false,
      reason: `Judge error: ${err instanceof Error ? err.message : String(err)}`,
      triggerKind: routine.trigger.kind,
    };
  }
}

/** Fire an authenticated inbound webhook routine (C-002). */
export async function fireWebhookRoutine(
  routine: Routine,
  opts: {
    rawBody: string;
    signatureHeader?: string | undefined;
    authHeader?: string | undefined;
    now?: number;
  },
  deps: TickDeps,
): Promise<{ ok: boolean; status: number; routine?: Routine; error?: string }> {
  if (routine.trigger.kind !== "webhook") {
    return { ok: false, status: 400, error: "Routine is not a webhook trigger." };
  }
  const authed = verifyWebhookAuth({
    secret: routine.trigger.secret,
    rawBody: opts.rawBody,
    signatureHeader: opts.signatureHeader,
    authHeader: opts.authHeader,
  });
  if (!authed)
    return { ok: false, status: 401, error: "Invalid webhook signature or bearer token." };
  const next = await fire(
    routine,
    "webhook",
    `Webhook payload: ${clip(opts.rawBody, 800)}`,
    opts.now ?? Date.now(),
    deps,
    false,
  );
  return { ok: true, status: 200, routine: next };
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
    if (!cronMatchesDate(trigger.cron, new Date(now), trigger.timezone)) return routine;
    const when = new Date(now).toISOString();
    return fire(routine, "schedule", `Scheduled for ${when}.`, now, deps, true);
  }
  if (trigger.kind === "watch") {
    const check = await checkWatchedPage(routine.watch ?? {}, now, deps.fetchText, trigger.url, {
      selector: trigger.selector,
      jsonPath: trigger.jsonPath,
    });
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
  if (trigger.kind === "file_change") {
    const check = checkFileTriggerChanged(trigger.path, trigger.lastMtimeMs ?? 0);
    if (!check.changed) return routine;
    const updated: Routine = {
      ...routine,
      trigger: { ...trigger, lastMtimeMs: check.mtimeMs },
    };
    if (!trigger.lastMtimeMs) return updated;
    return fire(updated, "file_change", `File changed: ${trigger.path}.`, now, deps, false);
  }
  if (trigger.kind === "rss") {
    const res = await pollFeedNewItems(routine.id, trigger.url);
    if (!res.ok) {
      return addRunRecord(routine, {
        at: now,
        trigger: "rss",
        outcome: "error",
        detail: clip(res.error || "Feed error"),
      });
    }
    if (!res.newItems.length) return routine;
    const summary = res.newItems
      .slice(0, 5)
      .map((i) => `${i.title}${i.link ? ` (${i.link})` : ""}`)
      .join("; ");
    return fire(routine, "rss", `New feed items: ${summary}.`, now, deps, false);
  }
  if (trigger.kind === "calendar") {
    const leadMin = trigger.leadMinutes ?? 15;
    let evs: IcsEvent[] = [];
    try {
      evs = /^https?:\/\//i.test(trigger.icsUrl)
        ? await fetchLiveIcsEvents(trigger.icsUrl)
        : existsSync(trigger.icsUrl)
          ? parseIcs(readFileSync(trigger.icsUrl, "utf8"))
          : [];
    } catch {
      evs = [];
    }
    const soon = evs.filter((e) => {
      const startTs = eventMs(e.start, e.allDay);
      if (!Number.isFinite(startTs)) return false;
      const diff = startTs - now;
      return (
        diff > 0 &&
        diff <= leadMin * 60_000 &&
        (!trigger.match || e.summary.toLowerCase().includes(trigger.match.toLowerCase()))
      );
    });
    if (!soon.length) return routine;
    const summary = soon.map((e) => `${e.summary} at ${e.start}`).join("; ");
    return fire(routine, "calendar", `Upcoming calendar event: ${summary}.`, now, deps, false);
  }
  if (trigger.kind === "webhook" || trigger.kind === "git" || trigger.kind === "email") {
    const evs = drainRoutineEvents(trigger.kind).filter((e) => {
      if (trigger.kind === "git")
        return e.detail.toLowerCase().includes(trigger.event.toLowerCase());
      if (trigger.kind === "email" && trigger.query) {
        return e.detail.toLowerCase().includes(trigger.query.toLowerCase());
      }
      return true;
    });
    if (!evs.length) return routine;
    const summary = evs.map((e) => e.detail).join(" | ");
    return fire(
      routine,
      trigger.kind,
      `Event (${trigger.kind}): ${clip(summary, 600)}`,
      now,
      deps,
      false,
    );
  }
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
    case "ran": {
      if (!judged.result.ok) {
        recordDeadLetter({
          kind: "routine",
          targetId: routine.id,
          name: routine.name,
          reason: clip(judged.result.text),
          payload: context,
        });
      }
      const parts = judged.result.ok ? routineParts(routine.prompt) : [];
      const check = parts.length >= 2 ? evaluateRoutineChecklist(parts, judged.result.text) : null;
      const detail =
        check && !check.complete
          ? clip(`${judged.result.text} | ${check.nudge}`)
          : clip(judged.result.text);
      if (!process.env.VITEST) {
        recordBotFinding({
          botId: routine.botId,
          botName: routine.name,
          origin: "routine",
          severity: !judged.result.ok ? "error" : check && !check.complete ? "attention" : "info",
          summary: detail,
        });
      }
      return addRunRecord(
        started,
        judged.result.ok
          ? { at: now, trigger, outcome: "ran", detail }
          : { at: now, trigger, outcome: "error", detail },
      );
    }
  }
}
