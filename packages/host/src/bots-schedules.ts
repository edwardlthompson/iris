import { z } from "zod";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_APPROVAL_LEVEL,
  parseApprovalLevel,
  type ApprovalLevel,
} from "./approval-ladder.js";
import { DEFAULT_REPLY_TIER, parseTier, type Tier } from "./tier-shift.js";
import { parseBotProfile, type BotProfile } from "./bot-profiles.js";
import { jsonArray, readStateFile } from "./state-file.js";

export type BotSearchFocus = "web" | "academic" | "finance" | "social" | "code";

export function parseSearchFocus(value: unknown): BotSearchFocus | undefined {
  return value === "web" ||
    value === "academic" ||
    value === "finance" ||
    value === "social" ||
    value === "code"
    ? value
    : undefined;
}

export type IrisBot = {
  id: string;
  name: string;
  systemPrompt: string;
  model?: string | undefined;
  mode: "chat" | "repo";
  /**
   * A repo bot's reach. "locked" works in the one repo chosen in Iris. "all" reads every local repo through list_repos,
   * read-only, and needs no chosen repo. Unset reads as "locked".
   */
  repoScope?: "locked" | "all" | undefined;
  /**
   * The one repo a "locked" repo bot works in, picked from the local repo catalog on the phone. Unset reads as the
   * repo chosen in Iris. Ignored when the scope is "all".
   */
  repoName?: string | undefined;
  /** The capability profile chosen on the phone. Unset reads as Research. */
  profile?: BotProfile | undefined;
  webSearch: boolean;
  searchFocus?: BotSearchFocus | undefined;
  pinned?: boolean | undefined;
  folder?: string | undefined;
  /** How much the bot may do before the phone is asked. A bot saved before levels existed reads as Ask. */
  approval?: ApprovalLevel | undefined;
  /** The benchmark band its replies come from. A bot saved before tiers existed reads as Balanced. */
  replyTier?: Tier | "auto" | undefined;
  /** Phase 7.1: restrict this bot to local-only runtimes (Ollama / LM Studio). */
  localOnly?: boolean | undefined;
  /** Phase 7.4 / S87-01: optional monthly spend cap in USD for this bot (`null` = uncapped). */
  monthlyCapUsd?: number | null | undefined;
  /** Phase 5: starred primary bot that suggests routines. */
  primary?: boolean | undefined;
  /** Explicit Project Manager (`orchestrator`) toggle (S87-08). Grants PM delegation guidance & ledger tools. */
  isOrchestrator?: boolean | undefined;
  /** Opt-out per bot (default true): emit structured OpenUI blocks (cards, charts, tables, forms) beside mandatory Markdown (S87-19). */
  openui?: boolean | undefined;
  /** Attached skill slugs loaded from ~/.iris/skills/ or workspace skills. */
  skills?: string[] | undefined;
  /** Fields the owner explicitly locked/disabled manually so auto-permit will not override them. */
  manualOverrides?:
    | Partial<
        Record<
          | "approval"
          | "profile"
          | "webSearch"
          | "repoScope"
          | "editOtherRepos"
          | "repoAccess"
          | "skills",
          boolean
        >
      >
    | undefined;
  /**
   * The repos a chat or scheduled bot may reach, by name. Unset reads as every local repo. An empty list reaches none.
   * A codebot ignores it: it is locked to its one repo.
   */
  repoAccess?: string[] | undefined;
  /**
   * A Repo Agent may edit files in a local repo other than the one it is locked to: the one chosen in Iris, or the one it
   * is pinned to on the phone. Off (false, or unset) keeps every edit in that repo. Only the owner sets it, in the bot's
   * settings. A chat bot never edits, so it does nothing there.
   */
  editOtherRepos?: boolean | undefined;
  createdAt: number;
};

export type IrisSchedule = {
  id: string;
  name: string;
  cron: string;
  prompt: string;
  botId?: string | undefined;
  model?: string | undefined;
  mode: "chat" | "repo";
  notifyOn: "always" | "error" | "change";
  enabled: boolean;
  lastRunAt?: number | undefined;
  snoozedUntil?: number | undefined;
  muted?: boolean | undefined;
  maxRetries?: number | undefined;
  timeoutSec?: number | undefined;
  priority?: "high" | "normal" | "low" | undefined;
  timezone?: string | undefined;
  dstPolicy?: "skip" | "run_once" | undefined;
  jitterSec?: number | undefined;
  oneShotAt?: string | undefined;
  maxCostUsd?: number | undefined;
  maxFailures?: number | undefined;
  failureStreak?: number | undefined;
  escalationMinutes?: number | undefined;
  heldStep?: string | undefined;
  chainRoutineIds?: string[] | undefined;
  lastStatus?: "ok" | "error" | undefined;
  lastSummary?: string | undefined;
  /**
   * When the schedule was last switched on, or first saved. A time due before this is not caught up, so a schedule that
   * was off does not run the times it missed when it is switched back on. Unset on schedules saved before catch-up.
   */
  enabledAt?: number | undefined;
  /**
   * Run on cloud (BUILD_PLAN #27): a run of this schedule takes a Cloud-mode path, with the same route, lock and daily
   * cap as a Cloud prompt. Off (false, or unset) the run is as before. A scheduled run has no phone, so the cap is the
   * one the phone last sent to this PC (cloud-schedule.ts).
   */
  runOnCloud?: boolean | undefined;
};

function irisFile(name: string): string {
  const dir = process.env.IRIS_HOME || join(homedir(), ".iris");
  mkdirSync(dir, { recursive: true });
  return join(dir, name);
}

function readJson<T>(name: string): T[] {
  // Rule R-02: an unreadable list is kept aside, never treated as empty and written over.
  return readStateFile<T[]>(irisFile(name), [], jsonArray);
}

function writeJson<T>(name: string, items: T[]): void {
  writeFileSync(irisFile(name), JSON.stringify(items, null, 2), "utf8");
}

const newId = () => randomBytes(4).toString("hex");

/** The level a bot runs at: its own, or Ask for a bot saved before levels existed, and for a schedule with no bot. */
export function botApproval(bot: Pick<IrisBot, "approval"> | undefined): ApprovalLevel {
  return parseApprovalLevel(bot?.approval) ?? DEFAULT_APPROVAL_LEVEL;
}

/** The reply tier a bot answers at: its own, or Balanced for a bot saved before tiers existed. */
export function botReplyTier(bot: Pick<IrisBot, "replyTier"> | undefined): Tier {
  return parseTier(bot?.replyTier) ?? DEFAULT_REPLY_TIER;
}

export const listBots = (): IrisBot[] => readJson<IrisBot>("bots.json");

/** From the phone, so any shape may arrive. Keeps the distinct non-empty names, trimmed, up to `max` of 120 characters. */
function cleanNames(raw: unknown, max: number): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const name = item.trim().slice(0, 120);
    if (name && !out.includes(name)) out.push(name);
    if (out.length >= max) break;
  }
  return out;
}

function cleanSkillNames(raw: unknown): string[] {
  return cleanNames(raw, 50);
}

/**
 * The repos a bot may reach. A save that sends no list keeps the saved one. `null` means every repo, so the field is
 * cleared and any repo added later is reached too. An array is the exact list, empty included.
 */
export function repoAccessFor(
  input: { repoAccess?: unknown },
  prev: IrisBot | undefined,
): string[] | undefined {
  if (input.repoAccess === undefined) return prev?.repoAccess;
  if (input.repoAccess === null) return undefined;
  if (!Array.isArray(input.repoAccess)) return prev?.repoAccess;
  return cleanNames(input.repoAccess, 500);
}

/**
 * A repo bot always has a scope saved, so its reach is never left to a default. A save that sends none keeps the saved
 * scope, and a first save of a repo bot reads as "locked".
 */
export function repoScopeFor(
  input: { mode?: unknown; repoScope?: unknown },
  prev: IrisBot | undefined,
): IrisBot["repoScope"] {
  if (input.repoScope === "all" || input.repoScope === "locked") return input.repoScope;
  const mode = input.mode === "repo" || input.mode === "chat" ? input.mode : prev?.mode;
  if (mode !== "repo") return prev?.repoScope;
  return prev?.repoScope ?? "locked";
}

/** The repo a bot is pinned to. Sending an empty name clears the pin; sending none keeps the saved one. */
export function repoNameFor(
  input: { repoName?: unknown },
  prev: IrisBot | undefined,
): string | undefined {
  if (input.repoName === undefined) return prev?.repoName;
  if (typeof input.repoName !== "string") return undefined;
  const name = input.repoName.trim().slice(0, 120);
  return name || undefined;
}

/**
 * Whether a bot may edit other local repos. A save that sends a boolean sets it; one that sends nothing keeps the saved
 * value. Off unless the owner turned it on, so a bot saved before this setting existed stays locked.
 */
export function editOtherReposFor(
  input: { editOtherRepos?: unknown },
  prev: IrisBot | undefined,
): boolean {
  if (typeof input.editOtherRepos === "boolean") return input.editOtherRepos;
  return prev?.editOtherRepos === true;
}

/** A bot's highest tier: one of the three, or "auto" (no limit beyond the tiers switched on in the checklist). */
export type ReplyTier = Tier | "auto";

/** A stored or phone reply tier. "auto" is kept as is; other values follow parseTier. */
export function parseReplyTier(value: unknown): ReplyTier | null {
  return value === "auto" ? "auto" : parseTier(value);
}

/** The longest bot instructions or schedule prompt the host saves. Longer text is refused with a message, never cut. */
export const BOT_TEXT_MAX = 4000;

/** Trims user text, and refuses it when it is over the limit, so the owner sees the refusal rather than a cut copy. */
function textWithinLimit(kind: string, raw: string): string {
  const text = raw.trim();
  if (text.length > BOT_TEXT_MAX) {
    throw new Error(
      `${kind}: ${text.length.toLocaleString("en-US")} characters. The limit is 4,000. Shorten it and save again.`,
    );
  }
  return text;
}

export const BotMonthlyCapUsdSchema = z.number().finite().positive().nullable();

export function monthlyCapUsdFor(
  input: { monthlyCapUsd?: unknown },
  prev: IrisBot | undefined,
): number | null {
  if (input.monthlyCapUsd === undefined) return prev?.monthlyCapUsd ?? null;
  const parsed = BotMonthlyCapUsdSchema.safeParse(input.monthlyCapUsd);
  if (!parsed.success) {
    throw new Error("Monthly spend cap must be a positive USD amount or null.");
  }
  return parsed.data;
}

export function saveBot(
  input: Partial<Omit<IrisBot, "approval" | "replyTier" | "repoAccess" | "monthlyCapUsd">> & {
    name: string;
    systemPrompt: string;
    /** From the phone, so any value may arrive. An unknown level keeps the saved one, or Ask. */
    approval?: unknown;
    /** From the phone, so any value may arrive. An unknown tier keeps the saved one, or Balanced. */
    replyTier?: unknown;
    /** From the phone: a list of repo names, `null` for every repo, or left out to keep the saved list. */
    repoAccess?: unknown;
    /** Positive USD cap, `null` to clear, or omitted to keep previous (`null` for new bots). */
    monthlyCapUsd?: unknown;
  },
): IrisBot {
  const bots = listBots();
  const existingIdx = input.id ? bots.findIndex((b) => b.id === input.id) : -1;
  const prev = existingIdx >= 0 ? bots[existingIdx] : undefined;
  const bot: IrisBot = {
    id: input.id || newId(),
    name: input.name.trim().slice(0, 60),
    systemPrompt: textWithinLimit("Bot instructions", input.systemPrompt),
    model: input.model?.trim() || undefined,
    mode: input.mode === "repo" || input.mode === "chat" ? input.mode : (prev?.mode ?? "chat"),
    repoScope: repoScopeFor(input, prev),
    repoName: repoNameFor(input, prev),
    repoAccess: repoAccessFor(input, prev),
    editOtherRepos: editOtherReposFor(input, prev),
    profile: parseBotProfile(input.profile) ?? prev?.profile,
    webSearch: input.webSearch !== false,
    searchFocus:
      parseSearchFocus((input as { searchFocus?: unknown }).searchFocus) ?? prev?.searchFocus,
    pinned:
      typeof (input as { pinned?: unknown }).pinned === "boolean"
        ? Boolean((input as { pinned?: unknown }).pinned)
        : prev?.pinned,
    folder:
      typeof (input as { folder?: unknown }).folder === "string"
        ? (input as { folder: string }).folder.trim().slice(0, 40) || undefined
        : prev?.folder,
    approval:
      parseApprovalLevel(input.approval) ?? (prev ? botApproval(prev) : DEFAULT_APPROVAL_LEVEL),
    replyTier:
      parseReplyTier(input.replyTier) ??
      (prev ? (prev.replyTier === "auto" ? "auto" : botReplyTier(prev)) : "auto"),
    localOnly: input.localOnly ?? prev?.localOnly ?? false,
    monthlyCapUsd: monthlyCapUsdFor(input, prev),
    primary: input.primary ?? prev?.primary ?? false,
    isOrchestrator:
      typeof input.isOrchestrator === "boolean"
        ? input.isOrchestrator
        : (prev?.isOrchestrator ?? false),
    openui: typeof input.openui === "boolean" ? input.openui : (prev?.openui ?? true),
    // A save that sends no skills keeps the saved list. An empty list clears it.
    skills: input.skills !== undefined ? cleanSkillNames(input.skills) : prev?.skills,
    manualOverrides:
      (input as { manualOverrides?: IrisBot["manualOverrides"] }).manualOverrides !== undefined
        ? (input as { manualOverrides?: IrisBot["manualOverrides"] }).manualOverrides
        : prev?.manualOverrides,
    createdAt: existingIdx >= 0 ? bots[existingIdx]!.createdAt : Date.now(),
  };
  if (existingIdx >= 0) bots[existingIdx] = bot;
  else bots.push(bot);
  writeJson("bots.json", bots);
  return bot;
}

export function deleteBot(id: string): boolean {
  const bots = listBots();
  const next = bots.filter((b) => b.id !== id);
  if (next.length === bots.length) return false;
  writeJson("bots.json", next);
  return true;
}

export const listSchedules = (): IrisSchedule[] => readJson<IrisSchedule>("schedules.json");

/** The time a schedule has been on since: its last switch-on, or now when it is off, new, or just switched on. */
function enabledSince(
  prev: IrisSchedule | undefined,
  enabled: boolean,
  now: number,
): number | undefined {
  if (!enabled) return undefined;
  if (prev?.enabled && prev.enabledAt !== undefined) return prev.enabledAt;
  return now;
}

/**
 * Whether a schedule runs on cloud. A save that sends a boolean sets it; one that sends nothing keeps the saved value.
 * Off unless the owner turned it on, so a schedule saved before this setting existed runs as it always has.
 */
export function runOnCloudFor(
  input: { runOnCloud?: unknown },
  prev: IrisSchedule | undefined,
): boolean {
  if (typeof input.runOnCloud === "boolean") return input.runOnCloud;
  return prev?.runOnCloud === true;
}

export function saveSchedule(
  input: Partial<IrisSchedule> & { name: string; cron: string; prompt: string },
): IrisSchedule {
  const items = listSchedules();
  const idx = input.id ? items.findIndex((s) => s.id === input.id) : -1;
  const prev = idx >= 0 ? items[idx] : undefined;
  const sched: IrisSchedule = {
    id: input.id || newId(),
    name: input.name.trim().slice(0, 80),
    cron: input.cron.trim(),
    prompt: textWithinLimit("Schedule prompt", input.prompt),
    botId: input.botId || undefined,
    model: input.model?.trim() || undefined,
    mode: input.mode === "repo" ? "repo" : "chat",
    notifyOn: input.notifyOn === "error" || input.notifyOn === "change" ? input.notifyOn : "always",
    enabled: input.enabled !== false,
    lastRunAt: prev?.lastRunAt,
    snoozedUntil: input.snoozedUntil !== undefined ? input.snoozedUntil : prev?.snoozedUntil,
    muted: typeof input.muted === "boolean" ? input.muted : prev?.muted,
    maxRetries: typeof input.maxRetries === "number" ? input.maxRetries : prev?.maxRetries,
    timeoutSec: typeof input.timeoutSec === "number" ? input.timeoutSec : prev?.timeoutSec,
    priority:
      input.priority === "high" || input.priority === "normal" || input.priority === "low"
        ? input.priority
        : prev?.priority,
    timezone: input.timezone !== undefined ? input.timezone?.trim() || undefined : prev?.timezone,
    dstPolicy:
      input.dstPolicy === "skip" || input.dstPolicy === "run_once"
        ? input.dstPolicy
        : prev?.dstPolicy,
    jitterSec: typeof input.jitterSec === "number" ? input.jitterSec : prev?.jitterSec,
    oneShotAt: input.oneShotAt !== undefined ? input.oneShotAt || undefined : prev?.oneShotAt,
    maxCostUsd: typeof input.maxCostUsd === "number" ? input.maxCostUsd : prev?.maxCostUsd,
    maxFailures: typeof input.maxFailures === "number" ? input.maxFailures : prev?.maxFailures,
    failureStreak:
      typeof input.failureStreak === "number" ? input.failureStreak : prev?.failureStreak,
    escalationMinutes:
      typeof input.escalationMinutes === "number"
        ? input.escalationMinutes
        : prev?.escalationMinutes,
    heldStep: input.heldStep !== undefined ? input.heldStep || undefined : prev?.heldStep,
    chainRoutineIds: Array.isArray(input.chainRoutineIds)
      ? input.chainRoutineIds.map(String).filter(Boolean)
      : prev?.chainRoutineIds,
    lastStatus: prev?.lastStatus,
    lastSummary: prev?.lastSummary,
    enabledAt: enabledSince(prev, input.enabled !== false, Date.now()),
    runOnCloud: runOnCloudFor(input, prev),
  };
  if (idx >= 0) items[idx] = sched;
  else items.push(sched);
  writeJson("schedules.json", items);
  return sched;
}

export function deleteSchedule(id: string): boolean {
  const items = listSchedules();
  const next = items.filter((s) => s.id !== id);
  if (next.length === items.length) return false;
  writeJson("schedules.json", next);
  return true;
}

export function recordScheduleRun(
  id: string,
  status: "ok" | "error",
  summary: string,
  opts?: { heldStep?: string | null; disable?: boolean },
): { paused: boolean; streak: number } {
  const items = listSchedules();
  const hit = items.find((s) => s.id === id);
  if (!hit) return { paused: false, streak: 0 };
  hit.lastRunAt = Date.now();
  hit.lastStatus = status;
  hit.lastSummary = summary.slice(0, 400);
  if (opts?.heldStep !== undefined) hit.heldStep = opts.heldStep || undefined;
  let paused = false;
  if (status === "ok") {
    hit.failureStreak = 0;
  } else {
    hit.failureStreak = (hit.failureStreak ?? 0) + 1;
    const cap = hit.maxFailures ?? 5;
    if (cap > 0 && hit.failureStreak >= cap) {
      hit.enabled = false;
      paused = true;
    }
  }
  if (opts?.disable) {
    hit.enabled = false;
    paused = true;
  }
  writeJson("schedules.json", items);
  return { paused, streak: hit.failureStreak ?? 0 };
}

/** Snooze a schedule until `untilTs` without wiping other fields (C-011). */
export function snoozeSchedule(id: string, untilTs: number | undefined): IrisSchedule | null {
  const items = listSchedules();
  const hit = items.find((s) => s.id === id);
  if (!hit) return null;
  hit.snoozedUntil = untilTs;
  writeJson("schedules.json", items);
  return hit;
}

/** Mute/unmute notifications for a schedule without wiping other fields (C-011). */
export function muteSchedule(id: string, muted: boolean): IrisSchedule | null {
  const items = listSchedules();
  const hit = items.find((s) => s.id === id);
  if (!hit) return null;
  hit.muted = muted;
  writeJson("schedules.json", items);
  return hit;
}

const MONTH_NAMES: Record<string, number> = {
  JAN: 1,
  FEB: 2,
  MAR: 3,
  APR: 4,
  MAY: 5,
  JUN: 6,
  JUL: 7,
  AUG: 8,
  SEP: 9,
  OCT: 10,
  NOV: 11,
  DEC: 12,
};

const DOW_NAMES: Record<string, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

function replaceCronNames(field: string, table: Record<string, number>): string {
  return field.toUpperCase().replace(/[A-Z]{3}/g, (m) => (m in table ? String(table[m]) : m));
}

function datePartsInTz(
  date: Date,
  timezone?: string,
): { min: number; hour: number; dom: number; mon: number; dow: number; year: number } {
  if (!timezone) {
    return {
      min: date.getMinutes(),
      hour: date.getHours(),
      dom: date.getDate(),
      mon: date.getMonth() + 1,
      dow: date.getDay(),
      year: date.getFullYear(),
    };
  }
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      weekday: "short",
      hour12: false,
    }).formatToParts(date);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const wk = get("weekday").toUpperCase().slice(0, 3);
    const rawHour = Number(get("hour"));
    return {
      min: Number(get("minute")),
      hour: rawHour === 24 ? 0 : rawHour,
      dom: Number(get("day")),
      mon: Number(get("month")),
      dow: DOW_NAMES[wk] ?? date.getDay(),
      year: Number(get("year")),
    };
  } catch {
    return datePartsInTz(date, undefined);
  }
}

function lastDayOfMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

function matchDomExt(field: string, dom: number, year: number, mon: number): boolean {
  const f = field.toUpperCase().trim();
  const last = lastDayOfMonth(year, mon);
  if (f === "L") return dom === last;
  const wMatch = /^(\d{1,2})W$/.exec(f);
  if (wMatch) {
    const target = Math.min(last, Math.max(1, Number(wMatch[1])));
    const dow = new Date(Date.UTC(year, mon - 1, target)).getUTCDay();
    const nearest =
      dow === 6
        ? target === 1
          ? 3
          : target - 1
        : dow === 0
          ? target === last
            ? target - 2
            : target + 1
          : target;
    return dom === nearest;
  }
  return matchCronField(f, dom);
}

function matchDowExt(field: string, dow: number, dom: number): boolean {
  const f = replaceCronNames(field, DOW_NAMES).trim();
  const nth = /^(\d)#([1-5])$/.exec(f);
  if (nth) {
    const wantDow = Number(nth[1]) % 7;
    const wantN = Number(nth[2]);
    return dow === wantDow && Math.ceil(dom / 7) === wantN;
  }
  return matchCronField(f.replace(/\b7\b/g, "0"), dow);
}

function matchCronField(field: string, value: number): boolean {
  for (const part of field.split(",")) {
    const p = part.trim();
    if (p === "*") return true;
    const step = /^\*\/(\d+)$/.exec(p);
    if (step && Number(step[1]) > 0 && value % Number(step[1]) === 0) return true;
    const range = /^(\d+)-(\d+)$/.exec(p);
    if (range && value >= Number(range[1]) && value <= Number(range[2])) return true;
    if (/^\d+$/.test(p) && Number(p) === value) return true;
  }
  return false;
}

/** True when a 5-field cron expression (supporting names, L, W, #, and IANA timezone) matches `date` (C-008, C-009). */
export function cronMatchesDate(cron: string, date = new Date(), timezone?: string): boolean {
  const parts = cron.trim().split(/\s+/);
  if (parts.length !== 5) return false;
  const p = datePartsInTz(date, timezone);
  return (
    matchCronField(parts[0]!, p.min) &&
    matchCronField(parts[1]!, p.hour) &&
    matchDomExt(parts[2]!, p.dom, p.year, p.mon) &&
    matchCronField(replaceCronNames(parts[3]!, MONTH_NAMES), p.mon) &&
    matchDowExt(parts[4]!, p.dow, p.dom)
  );
}
