import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { cronMatchesDate } from "../bots-schedules.js";
import type { GithubItem, GithubOutcome, PollResult } from "../github-connector.js";
import { eventMs, fetchLiveIcsEvents, parseIcs, type IcsEvent } from "../connectors/ics.js";
import { checkFileTriggerChanged } from "../schedule-nl.js";
import {
  CI_MAX_ATTEMPTS_LIMIT,
  initialCiLoop,
  nextCiLoop,
  parseCiFailure,
  type CiLoopState,
} from "./ci-follow-through.js";
import { gateAndRun, type Judge, type MainResult } from "./judgment.js";
import { MAX_ROUTINES_PER_BOT, RUN_RECORDS_KEPT, RunLimiter } from "./limits.js";
import { pollFeedNewItems } from "./rss-feed.js";
import { checkWatchUrl, checkWatchedPage, type WatchState } from "./watch-page.js";
import {
  takeRoutineEvents,
  recordDeadLetter,
  verifyWebhookAuth,
  type ExternalRoutineEvent,
} from "./webhook-server.js";
import { jsonArray, readStateFile } from "../state-file.js";
import { emitProducerEvent } from "../feed/feed-producers.js";
import { evaluateRoutineChecklist, recordBotFinding, routineParts } from "../openbot-routines.js";
import { appendBotThread, readBotThread } from "../bot-threads.js";
import { dispatchPushAlert } from "../push-subs.js";
import { publishTurnNotice } from "../turn-notice.js";

const NEWS_BOT_RE = /\bnews\s*bot\b/i;
const BRIEFING_SPEECH_BOT_RE = /\b(?:news\s*bot|personal\s*assistant)\b/i;
const NEWS_SPEECH_PREFIX = "Good morning Edward";
const NEWS_SPEECH_DEDUPE_MS = 60_000;
const BRIEFING_SPEECH_MAX_WORDS = 75;
const SPEECH_TAG_RE = /<<<SPEECH>>>([\s\S]*?)<<<END_SPEECH>>>/i;
const URGENT_HEADING_RE =
  /^(?:#{1,6}\s+|\*\*)(?=.*(?:urgent|critical|security|breaking|high[- ]priority|action|alert|needs attention|mail that needs))/i;
const CALENDAR_HEADING_RE = /^(?:#{1,6}\s+|\*\*)(?=.*calendar)/i;
const URGENT_ITEM_RE =
  /(cve-\d+|critical|urgent|high(?:[- ]severity)?\b|breaking|\bp0\b|\bp1\b|security|outage|down\b|fail(?:ed|ing|ure)?|expired|action required|not approved|booking|headcount|review)/i;

/** Instruction appended to scheduled News Bot and Personal Assistant turns so the model emits a clean spoken summary. */
export const SPOKEN_BRIEFING_NOTE =
  "[Spoken Briefing Summary]\n" +
  "At the very end of your briefing, append a plain-text spoken summary wrapped in `<<<SPEECH>>>` and `<<<END_SPEECH>>>` (at most 70 words, about 25 to 30 seconds read aloud). " +
  'Start with "Good morning Edward." Cover the top 2 to 3 urgent updates or today\'s key calendar and email items. ' +
  "Do NOT include version numbers, CVE IDs, CVSS scores, internal ticket or rule codes, booking reference numbers, URLs, or markdown — just say the general name of the app, library, tour, or item that was updated, upgraded, or needs attention.";

/** Whether a bot or routine name refers to the News Bot. */
export function isNewsBotName(name?: string): boolean {
  return NEWS_BOT_RE.test(String(name ?? ""));
}

/** Whether a bot or routine name gets an automatic spoken briefing (News Bot or Personal Assistant). */
export function isBriefingSpeechBotName(name?: string): boolean {
  return BRIEFING_SPEECH_BOT_RE.test(String(name ?? ""));
}

/** Pull a model-authored `<<<SPEECH>>>...<<<END_SPEECH>>>` block out of a briefing reply. */
export function extractTaggedSpeechBlock(raw: string): {
  cleanText: string;
  taggedSpeech: string | null;
} {
  const input = String(raw ?? "");
  const match = SPEECH_TAG_RE.exec(input);
  const cleanText = input
    .replace(SPEECH_TAG_RE, "")
    .replace(/<<<(?:END_)?SPEECH>>>/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const taggedSpeech = match?.[1]?.trim() || null;
  return { cleanText, taggedSpeech };
}

function dropUnmatchedParens(text: string): string {
  const out: string[] = [];
  const opens: number[] = [];
  for (const ch of text) {
    if (ch === "(") {
      opens.push(out.length);
      out.push(ch);
    } else if (ch === ")") {
      if (opens.length) {
        opens.pop();
        out.push(ch);
      }
    } else {
      out.push(ch);
    }
  }
  while (opens.length) out[opens.pop()!] = "";
  return out.join("");
}

function stripMarkdownToPlain(raw: string): string {
  const cleaned = String(raw ?? "")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<<<(?:END_)?SPEECH>>>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\[([^\]]+)\]\((?:https?|file):\/\/[^)]+\)/gi, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/(?:https?|file):\/\/\S+/gi, "")
    .replace(/\bwww\.\S+/gi, "")
    .replace(/\(?\s*(?:NVD|link|source)\s*\)?/gi, (m) =>
      m.startsWith("(") && m.endsWith(")") ? "" : m,
    )
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/→/g, ", ")
    .replace(/[—–]/g, ", ")
    // Strip IDs, scores, ticket/booking refs, PR numbers, and version numbers BEFORE removing punctuation/ranges.
    .replace(/\bCVE-\d{4}-\d+\b/gi, "")
    .replace(/\bCWE-\d+\b/gi, "")
    .replace(/\bCVSS\s*\d+(?:\.\d+)?(?:\s+(?:Critical|High|Medium|Low)(?:\s+RCE)?)?/gi, "")
    .replace(/\b(?:INSP|NEW|GAP|STR|FU|UX|S\d{2})-\d+[A-Z]?\b/gi, "")
    .replace(/\b(?:external\s+)?ref\s+`?[A-Z0-9-]{6,}`?/gi, "")
    .replace(/\bPR\s*#\d+\b/gi, "pull request")
    .replace(
      /\b(?:straight\s+to|bump(?:ed)?\s+to|fixed\s+in|affected\s+by)\s+[*_`]*v?\d+\.\d+(?:\.\d+)*[*_`]*/gi,
      "needs an update",
    )
    .replace(/\b(?:or\s+)?(?:>=|<=|>|<|=)\s*[*_`]*v?\d+\.\d+(?:\.\d+)*[*_`]*/gi, "")
    .replace(
      /[*_`]*v?\d+\.\d+(?:\.\d+)*(?:\s*(?:to|,|-)\s*[*_`]*v?\d+\.\d+(?:\.\d+)*)?[*_`]*/gi,
      "",
    )
    .replace(/\bP[0-3]\b/g, "")
    .replace(/(\d:\d{2}\s*(?:AM|PM)?)\s*,\s*(\d:\d{2}\s*(?:AM|PM)?)/gi, "$1 to $2")
    .replace(/(\d)\s*,\s*(\d)/g, "$1 to $2")
    .replace(/[*_`#~|>[\]=]+/g, "")
    .replace(/\(\s*(?:Monthly|Quarterly|Weekly|High|Critical|Medium|Low|or|and|[,;:\s])*\)/gi, "")
    .replace(/\(\s*[,;:\s]*\)/g, "")
    .replace(/\s*\(\s*/g, " (")
    .replace(/\s*\)\s*/g, ") ")
    .replace(/\bbump\s+([a-z0-9._-]+)\s+needs an update/gi, "$1 needs an update")
    .replace(/;\s*needs an update/gi, "; needs an update")
    .replace(/\s+&\s+/g, " and ")
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/,\s*,+/g, ", ")
    .replace(/\(\s*[,;:\s]+/g, "(")
    .replace(/[,;:\s]+\)/g, ")")
    .replace(/:\s*,+/g, ": ")
    .replace(/\s*,\s*:/g, ":")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+(?:&|and|or)\s*([.;:!?]|$)/gi, "$1")
    .replace(/^[,\s;:-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
  return dropUnmatchedParens(cleaned)
    .replace(/\s+([,.;:!?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function trimWords(text: string, maxWords: number): string {
  const words = text.split(/\s+/).filter(Boolean);
  let sliced = words.length <= maxWords ? words.join(" ") : words.slice(0, maxWords).join(" ");
  if (words.length > maxWords) {
    // Avoid ending mid-clause on a dangling preposition/conjunction/auxiliary.
    let prev = "";
    while (sliced !== prev) {
      prev = sliced;
      sliced = sliced
        .replace(/[,;:\-(]+$/g, "")
        .replace(
          /\s+(?:fixed(?:\s+in)?|affected\s+by|see|in|on|with|by|from|to|for|of|and|or|the|a|an|is|are|at)$/i,
          "",
        )
        .trim();
    }
  }
  return sliced.replace(/[,;:\-(]+$/g, "").trim();
}

function ensureSentence(text: string): string {
  const cleaned = text.replace(/[,;:\-\s]+$/g, "").trim();
  if (!cleaned) return "";
  return /[.!?]$/.test(cleaned) ? cleaned : `${cleaned}.`;
}

type BriefingSection = "urgent" | "calendar" | "other";

function parseBulletItems(briefing: string): Array<{ text: string; section: BriefingSection }> {
  const lines = String(briefing ?? "")
    .replace(/```[\s\S]*?```/g, "")
    .split(/\r?\n/);
  const items: Array<{ text: string; section: BriefingSection }> = [];
  let section: BriefingSection = "other";
  let current: { text: string; section: BriefingSection } | null = null;
  const flush = () => {
    if (current && current.text.trim()) items.push(current);
    current = null;
  };
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^-{3,}$/.test(trimmed)) {
      flush();
      continue;
    }
    const isHeading =
      /^#{1,6}\s+/.test(trimmed) ||
      (/^\*\*[^*]+\*\*/.test(trimmed) && !/^(?:[-*•]|\d+[.)])\s+/.test(trimmed));
    if (isHeading) {
      flush();
      if (URGENT_HEADING_RE.test(trimmed)) section = "urgent";
      else if (CALENDAR_HEADING_RE.test(trimmed)) section = "calendar";
      else section = "other";
      continue;
    }
    const bulletMatch = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(trimmed);
    if (bulletMatch) {
      flush();
      current = { text: bulletMatch[1] ?? "", section };
    } else if (current && /^\s{2,}/.test(rawLine)) {
      current.text += ` ${trimmed}`;
    } else {
      flush();
    }
  }
  flush();
  return items;
}

/**
 * Condense a News Bot or Personal Assistant briefing into a spoken plain-text script
 * (<= 75 words / ~30s natural read-aloud, no markdown, no URLs, no version/CVE/ref clutter),
 * starting with "Good morning Edward". Prefers a model-authored `<<<SPEECH>>>...<<<END_SPEECH>>>`
 * block when present, otherwise summarizes the top urgent/attention and calendar items.
 */
export function buildBriefingSpeechScript(
  briefing: string,
  maxWords = BRIEFING_SPEECH_MAX_WORDS,
): string {
  const cap = Math.max(10, Math.floor(maxWords));
  const { cleanText, taggedSpeech } = extractTaggedSpeechBlock(briefing);
  if (taggedSpeech) {
    const plainTagged = stripMarkdownToPlain(taggedSpeech);
    if (plainTagged) {
      const prefixed = /^good\s+morning\s+edward\b/i.test(plainTagged)
        ? plainTagged
        : `${NEWS_SPEECH_PREFIX}. ${plainTagged}`;
      return ensureSentence(trimWords(prefixed, cap));
    }
  }
  const items = parseBulletItems(cleanText);
  const urgentInSection = items.filter((i) => i.section === "urgent");
  const calendarItems = items.filter((i) => i.section === "calendar");
  const urgentAnywhere = items.filter(
    (i) => i.section !== "calendar" && URGENT_ITEM_RE.test(i.text),
  );
  const ranked: Array<{ text: string; section: BriefingSection }> = [];
  const pushUnique = (item: { text: string; section: BriefingSection }) => {
    if (!ranked.includes(item)) ranked.push(item);
  };
  if (calendarItems.length) {
    for (const item of urgentInSection.slice(0, 2)) pushUnique(item);
    if (!ranked.length) for (const item of urgentAnywhere.slice(0, 2)) pushUnique(item);
    for (const item of calendarItems.slice(0, 1)) pushUnique(item);
  } else {
    const source = urgentInSection.length
      ? urgentInSection
      : urgentAnywhere.length
        ? urgentAnywhere
        : items;
    for (const item of source.slice(0, 3)) pushUnique(item);
  }
  let picked = ranked
    .map((i) => stripMarkdownToPlain(i.text))
    .filter(Boolean)
    .slice(0, 3);
  if (!picked.length) {
    const plain = stripMarkdownToPlain(
      cleanText
        .split(/\r?\n/)
        .filter((l) => !/^#{1,6}\s+/.test(l.trim()) && !/^-{3,}$/.test(l.trim()))
        .join(" "),
    );
    const sentences = plain
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    picked = sentences.slice(0, 2);
  }
  if (!picked.length) {
    return `${NEWS_SPEECH_PREFIX}. No urgent items in today's briefing.`;
  }
  const intro =
    picked.length === 1 ? `${NEWS_SPEECH_PREFIX}. Top item:` : `${NEWS_SPEECH_PREFIX}. Top items:`;
  const introWords = intro.split(/\s+/).length;
  const remaining = Math.max(6, cap - introWords);
  const perItem = Math.max(5, Math.floor(remaining / picked.length));
  const condensed = picked
    .map((item) => {
      const firstSentence = item.split(/(?<=[.!?])\s+/)[0] ?? item;
      const body = trimWords(firstSentence, perItem);
      return ensureSentence(body);
    })
    .filter(Boolean);
  const joined = stripMarkdownToPlain(`${intro} ${condensed.join(" ")}`);
  const finalWords = trimWords(joined, cap);
  return ensureSentence(finalWords);
}

/** Backwards-compatible alias for News Bot callers/tests. */
export const buildNewsSpeechScript = buildBriefingSpeechScript;

/**
 * Persist a briefing speech script as a speech-tagged thread message and send it as the notification body
 * through Iris's existing notification paths (turn notice + self-hosted push subscriptions).
 * Deduplicates if the same script was already recorded for the bot within the last minute.
 */
export function deliverBriefingSpeechScript(opts: {
  botId: string;
  title: string;
  speechScript: string;
  model?: string | undefined;
  now?: number | undefined;
}): boolean {
  const script = String(opts.speechScript || "").trim();
  if (!opts.botId || !script) return false;
  const now = opts.now ?? Date.now();
  const recent = readBotThread(opts.botId, 5) as Array<{
    at?: number;
    text?: string;
    kind?: string;
    speech?: boolean;
  }>;
  if (
    recent.some(
      (e) =>
        (e.kind === "speech" || e.speech === true) &&
        e.text === script &&
        typeof e.at === "number" &&
        Math.abs(now - e.at) < NEWS_SPEECH_DEDUPE_MS,
    )
  ) {
    return false;
  }
  appendBotThread(opts.botId, {
    role: "schedule",
    text: script,
    ok: true,
    ...(opts.model ? { model: opts.model } : {}),
    kind: "speech",
    speech: true,
    at: now,
  } as Parameters<typeof appendBotThread>[1]);
  publishTurnNotice(opts.title, script, { desktop: false });
  void dispatchPushAlert(opts.title, script);
  return true;
}

/** Backwards-compatible alias for News Bot callers/tests. */
export const deliverNewsSpeechScript = deliverBriefingSpeechScript;

export interface BriefingSpeechBroadcast {
  type: "briefing_speech";
  key: string;
  botId: string;
  name: string;
  text: string;
  at: number;
}

const BRIEFING_SPEECH_BROADCAST_MAX_AGE_MS = 5 * 60_000;

/**
 * Returns a fresh `briefing_speech` WebSocket payload when a briefing bot's thread contains a
 * recent speech-tagged entry, so paired Android clients can speak it immediately even when locked.
 */
export function latestFreshBriefingSpeech(
  botId: string,
  botName: string,
  entries: ReadonlyArray<{ at?: number; text?: string; kind?: string; speech?: boolean }>,
  opts: { now?: number; maxAgeMs?: number } = {},
): BriefingSpeechBroadcast | null {
  if (!botId || !isBriefingSpeechBotName(botName) || !Array.isArray(entries)) return null;
  const now = opts.now ?? Date.now();
  const maxAgeMs = opts.maxAgeMs ?? BRIEFING_SPEECH_BROADCAST_MAX_AGE_MS;
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i];
    const text = String(entry?.text ?? "").trim();
    if (!entry || !(entry.kind === "speech" || entry.speech === true) || !text) continue;
    const at = typeof entry.at === "number" ? entry.at : 0;
    if (!at || Math.abs(now - at) > maxAgeMs) return null;
    return {
      type: "briefing_speech",
      key: `${botId}:${at}:${text.slice(0, 80)}`,
      botId,
      name: botName,
      text,
      at,
    };
  }
  return null;
}

export type GithubFilter = "any" | "pr" | "issue" | "mention";
const GITHUB_FILTERS: readonly GithubFilter[] = ["any", "pr", "issue", "mention"];

export type GitTriggerEvent = "push" | "commit" | "ci_failure" | "ci_success";

export type RoutineTrigger =
  | { kind: "schedule"; cron: string; timezone?: string | undefined }
  | { kind: "watch"; url: string; selector?: string | undefined; jsonPath?: string | undefined }
  | { kind: "github"; filter: GithubFilter }
  | { kind: "file_change"; path: string; lastMtimeMs?: number | undefined }
  | { kind: "rss"; url: string }
  | { kind: "webhook"; secret?: string | undefined }
  | {
      kind: "git";
      event: GitTriggerEvent;
      repo?: string | undefined;
      branch?: string | undefined;
      /** A failing CI run starts a fix turn, up to maxAttempts between two green runs (GAP-02). */
      followThrough?: { maxAttempts: number } | undefined;
    }
  | { kind: "email"; query?: string | undefined }
  | {
      kind: "calendar";
      icsUrl: string;
      leadMinutes?: number | undefined;
      match?: string | undefined;
    }
  | {
      /** A tracker item from one source (GAP-05). `contains` keeps only items whose text includes it, without case. */
      kind: "tracker";
      source: TrackerSource;
      contains?: string | undefined;
    }
  | {
      /** Starts when the routine with this id ends a run with "ran" (STR-07). A chained run starts no further chain. */
      kind: "chain";
      routineId: string;
    };

export const TRACKER_SOURCES = ["jira", "linear", "slack"] as const;
export type TrackerSource = (typeof TRACKER_SOURCES)[number];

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
  | "tracker"
  | "chain"
  | "manual";

export type RunRecord = {
  at: number;
  trigger: RunTrigger;
  outcome: "ran" | "judged_no" | "limited" | "error";
  detail: string;
  /** Optional short plain-text spoken script produced for News Bot briefings. */
  speechScript?: string | undefined;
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
  /** The CI follow-through loop's state, for a git routine with followThrough (GAP-02). */
  ciLoop?: CiLoopState | undefined;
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
  if (trigger.kind === "git") return checkGitTrigger(trigger);
  if (trigger.kind === "tracker") return checkTrackerTrigger(trigger);
  if (trigger.kind === "chain") return checkChainTrigger(trigger);
  if (trigger.kind === "webhook" || trigger.kind === "email") return null;
  if (!GITHUB_FILTERS.includes(trigger.filter)) {
    return "The GitHub filter must be any, pr, issue or mention.";
  }
  return null;
}

/** Why a chain trigger cannot be saved, or null. Routine ids are eight hex characters; the check allows any id-shaped text. */
function checkChainTrigger(trigger: { routineId: string }): string | null {
  return /^[A-Za-z0-9_-]{1,80}$/.test(trigger.routineId)
    ? null
    : "A chain needs the id of the routine it follows: letters, digits, - or _, up to 80 characters.";
}

/** Why a tracker trigger cannot be saved, or null. The source is one of TRACKER_SOURCES; the text filter is optional. */
function checkTrackerTrigger(trigger: {
  source: string;
  contains?: string | undefined;
}): string | null {
  if (!(TRACKER_SOURCES as readonly string[]).includes(trigger.source)) {
    return "A tracker trigger needs jira, linear or slack.";
  }
  if ((trigger.contains ?? "").length > 120)
    return "A tracker text filter can be 120 characters at most.";
  return null;
}

const GIT_EVENTS: readonly GitTriggerEvent[] = ["push", "commit", "ci_failure", "ci_success"];
const GIT_BRANCH = /^[A-Za-z0-9._/-]{1,200}$/;

/**
 * Why a git trigger cannot be saved, or null. The repo is an absolute folder path and the branch is optional. A CI loop
 * (followThrough) needs a ci_failure trigger on a repo, and a sane attempt cap.
 */
function checkGitTrigger(trigger: {
  event: GitTriggerEvent;
  repo?: string | undefined;
  branch?: string | undefined;
  followThrough?: { maxAttempts: number } | undefined;
}): string | null {
  if (!GIT_EVENTS.includes(trigger.event)) {
    return "A git trigger needs push, commit, ci_failure or ci_success.";
  }
  const repo = trigger.repo?.trim() ?? "";
  if (repo && !isAbsolute(repo)) return "A git repo must be the absolute path of a folder.";
  const branch = trigger.branch?.trim() ?? "";
  if (branch && !GIT_BRANCH.test(branch)) {
    return "A git branch can use letters, digits, dot, slash, dash and underscore only.";
  }
  const loop = trigger.followThrough;
  if (loop) {
    if (trigger.event !== "ci_failure") return "Following CI needs a ci_failure trigger.";
    if (!repo) return "Following CI needs the repo folder, so it can see the runs.";
    if (
      !Number.isInteger(loop.maxAttempts) ||
      loop.maxAttempts < 1 ||
      loop.maxAttempts > CI_MAX_ATTEMPTS_LIMIT
    ) {
      return `A CI loop allows 1 to ${CI_MAX_ATTEMPTS_LIMIT} fix attempts.`;
    }
  }
  return null;
}

/**
 * Whether a queued event is for a git trigger. A trigger with a repo takes only events from that folder. A producer names
 * the event, so a push never matches a commit trigger; an event without a name (a manual one) matches by its text.
 */
export function matchesGitEvent(
  e: ExternalRoutineEvent,
  trigger: { event: GitTriggerEvent; repo?: string | undefined },
): boolean {
  const repo = trigger.repo?.trim();
  if (repo && e.tag !== resolve(repo)) return false;
  if (e.event) return e.event === trigger.event;
  return e.detail.toLowerCase().includes(trigger.event.toLowerCase());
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
  return runChains(routines, out, now, deps);
}

/**
 * Watch-then-act chaining (STR-07). A routine whose run ended with "ran" in this tick starts each enabled routine that
 * chains from it, once. A chained run starts no further chain, so a chain can never loop.
 */
async function runChains(
  before: readonly Routine[],
  after: Routine[],
  now: number,
  deps: TickDeps,
): Promise<Routine[]> {
  const lastBefore = new Map(before.map((r) => [r.id, r.runs[r.runs.length - 1]] as const));
  const finished = new Map<string, { name: string; detail: string }>();
  for (const r of after) {
    const last = r.runs[r.runs.length - 1];
    if (!last || last === lastBefore.get(r.id) || last.trigger === "chain") continue;
    if (last.outcome === "ran") finished.set(r.id, { name: r.name, detail: last.detail });
  }
  if (finished.size === 0) return after;
  const out = [...after];
  for (let i = 0; i < out.length; i += 1) {
    const c = out[i];
    if (!c || !c.enabled || c.trigger.kind !== "chain") continue;
    const up = finished.get(c.trigger.routineId);
    if (!up || c.trigger.routineId === c.id) continue;
    try {
      out[i] = await fire(
        c,
        "chain",
        `Routine "${up.name}" finished: ${clip(up.detail, 600)}`,
        now,
        deps,
        false,
      );
    } catch (err) {
      out[i] = addRunRecord(c, {
        at: now,
        trigger: "chain",
        outcome: "error",
        detail: clip(
          `The chained run could not start: ${err instanceof Error ? err.message : String(err)}`,
        ),
      });
    }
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
  // A chain starts from runChains after the tick (STR-07), never from its own branch here.
  if (trigger.kind === "chain") return routine;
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
  if (trigger.kind === "git" && trigger.followThrough && trigger.repo) {
    return followCi(
      routine,
      { repo: trigger.repo, followThrough: trigger.followThrough },
      now,
      deps,
    );
  }
  if (trigger.kind === "tracker") {
    const needle = trigger.contains?.trim().toLowerCase() ?? "";
    const evs = takeRoutineEvents("tracker", routine.id, (e) => {
      if (e.tag !== trigger.source) return false;
      return !needle || e.detail.toLowerCase().includes(needle);
    });
    if (!evs.length) return routine;
    const summary = evs.map((e) => e.detail).join(" | ");
    return fire(
      routine,
      "tracker",
      `New ${trigger.source} item: ${clip(summary, 600)}`,
      now,
      deps,
      false,
    );
  }
  if (trigger.kind === "webhook" || trigger.kind === "git" || trigger.kind === "email") {
    const evs = takeRoutineEvents(trigger.kind, routine.id, (e) => {
      if (trigger.kind === "git") return matchesGitEvent(e, trigger);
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

/**
 * The CI follow-through pass (GAP-02). The newest CI event for the repo decides: a failing run starts one fix turn while
 * the cap allows, and a green run resets the count. Only the newest event counts, since an older one is stale by then.
 * Past the cap, the routine's log says so, which also raises the owner's alert.
 */
async function followCi(
  routine: Routine,
  trigger: { repo: string; followThrough: { maxAttempts: number } },
  now: number,
  deps: TickDeps,
): Promise<Routine> {
  const repo = resolve(trigger.repo.trim());
  const events = takeRoutineEvents(
    "git",
    routine.id,
    (e) => e.tag === repo && (e.event === "ci_failure" || e.event === "ci_success"),
  );
  const latest = events.at(-1);
  if (!latest) return routine;
  const state = routine.ciLoop ?? initialCiLoop();
  const max = trigger.followThrough.maxAttempts;
  if (latest.event === "ci_success") {
    const runId = Number(/run (\d+)/.exec(latest.detail)?.[1] ?? 0);
    return { ...routine, ciLoop: nextCiLoop(state, { kind: "ci_success", runId }, max).state };
  }
  const failure = parseCiFailure(latest.detail);
  if (!failure) return routine;
  const next = nextCiLoop(state, { kind: "ci_failure", ...failure }, max);
  if (next.action.kind === "fix") {
    const fired = await fire(
      { ...routine, prompt: next.action.prompt },
      "git",
      `CI fix attempt ${next.action.attempt} of ${max} for run ${failure.runId}.`,
      now,
      deps,
      false,
    );
    return { ...fired, prompt: routine.prompt, ciLoop: next.state };
  }
  if (next.action.kind === "give_up") {
    return addRunRecord(
      { ...routine, ciLoop: next.state },
      { at: now, trigger: "git", outcome: "error", detail: next.action.note },
    );
  }
  return { ...routine, ciLoop: next.state };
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
      const speechScript =
        judged.result.ok && isBriefingSpeechBotName(routine.name)
          ? buildBriefingSpeechScript(judged.result.text)
          : undefined;
      if (speechScript) {
        deliverBriefingSpeechScript({
          botId: routine.botId,
          title: `Iris · ${routine.name}`,
          speechScript,
          now,
        });
      }
      return addRunRecord(
        started,
        judged.result.ok
          ? {
              at: now,
              trigger,
              outcome: "ran",
              detail,
              ...(speechScript ? { speechScript } : {}),
            }
          : { at: now, trigger, outcome: "error", detail },
      );
    }
  }
}
