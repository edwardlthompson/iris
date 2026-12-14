/**
 * The connector tools bots can call: mail (Thunderbird and Gmail), calendars (Google and Continuum),
 * and GitHub reads and writes. Each runs headless and returns short text for the model. Reads run at
 * any approval level that allows reads. Writes (a draft, a new event, a GitHub comment or PR) ask
 * under the usual rules before they run.
 */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  GithubConnector,
  type GithubItemKind,
  type GithubOutcome,
  type GithubRunner,
} from "../github-connector.js";
import { redactDiagnostic } from "../error-redact.js";
import { eventsBetween, expandIcsEvents, parseIcs, syncNote, type IcsEvent } from "./ics.js";
import { calendarInsertEvent, calendarListEvents, gmailSearch, type FetchFn } from "./google.js";
import {
  irisHomeDir,
  readConnectorSettings,
  settingText,
  type ConnectorSettings,
} from "./config.js";
import { searchThunderbirdMail, thunderbirdMailRoots, writeMailDraft } from "./thunderbird.js";

export type ConnectorDeps = {
  fetch?: FetchFn;
  now?: Date;
  githubRunner?: GithubRunner;
  /** Thunderbird folders to search. Tests set this so they never read a real profile. */
  mailRoots?: string[];
  settings?: ConnectorSettings;
};

const MAX_OUTPUT_CHARS = 6000;
const CONTINUUM_MAX_BYTES = 20 * 1024 * 1024;
const GITHUB_KINDS: readonly GithubItemKind[] = ["prs", "review_requests", "issues", "mentions"];
const DAY_MS = 24 * 60 * 60 * 1000;

function fn(
  name: string,
  description: string,
  properties: Record<string, unknown>,
  required: string[] = [],
) {
  return {
    type: "function" as const,
    function: {
      name,
      description,
      parameters: { type: "object", properties, required },
    },
  };
}

/** The tool definitions added to every bot turn. */
export const CONNECTOR_TOOLS = [
  fn(
    "mail_search",
    "Search the owner's Thunderbird mail (local and IMAP folders) by words in the subject, sender, recipient or body. Newest first.",
    {
      query: { type: "string", description: "Words to find" },
      limit: { type: "number", description: "How many to return (1-20, default 10)" },
    },
    ["query"],
  ),
  fn(
    "mail_draft",
    "Save an unsent draft email for the owner to open and send in Thunderbird. Nothing is sent from here.",
    {
      to: { type: "string", description: "Recipient email address" },
      subject: { type: "string" },
      body: { type: "string", description: "Plain text body" },
    },
    ["to", "subject", "body"],
  ),
  fn(
    "gmail_search",
    "Search the owner's Gmail with Gmail search syntax (for example: from:ana newer_than:7d invoice). Returns headers and a snippet.",
    {
      query: { type: "string" },
      limit: { type: "number", description: "How many to return (1-20, default 10)" },
    },
    ["query"],
  ),
  fn(
    "calendar_events",
    "List the owner's calendar events from the next few days. Sources: google, continuum, or both when omitted.",
    {
      source: { type: "string", enum: ["google", "continuum"] },
      days: { type: "number", description: "How many days ahead (1-31, default 7)" },
    },
  ),
  fn(
    "calendar_add_event",
    "Add an event to the owner's Google Calendar. Times are ISO date-times such as 2026-12-14T09:30:00.",
    {
      title: { type: "string" },
      start: { type: "string" },
      end: { type: "string" },
      location: { type: "string" },
      notes: { type: "string" },
    },
    ["title", "start", "end"],
  ),
  fn(
    "github_items",
    "List GitHub items for the owner: their PRs (prs), PRs awaiting their review (review_requests), issues (issues), or mentions (mentions).",
    { kind: { type: "string", enum: [...GITHUB_KINDS] } },
    ["kind"],
  ),
  fn(
    "github_comment",
    "Post a comment on a GitHub issue or pull request. The owner is asked first at Ask and Auto.",
    {
      kind: { type: "string", enum: ["pr", "issue"] },
      repo: { type: "string", description: "owner/name, such as octo/app" },
      number: { type: "number", description: "The issue or pull request number" },
      body: { type: "string", description: "The comment text" },
    },
    ["kind", "repo", "number", "body"],
  ),
  fn(
    "github_pr_create",
    "Open a new GitHub pull request from a branch that already exists on GitHub. The owner is asked first at Ask and Auto.",
    {
      repo: { type: "string", description: "owner/name, such as octo/app" },
      base: { type: "string", description: "Branch to merge into, such as main" },
      head: { type: "string", description: "Branch that holds the change" },
      title: { type: "string" },
      body: { type: "string", description: "Pull request description" },
    },
    ["repo", "base", "head", "title", "body"],
  ),
];

export const CONNECTOR_TOOL_NAMES: ReadonlySet<string> = new Set(
  CONNECTOR_TOOLS.map((t) => t.function.name),
);

function clampText(text: string): string {
  return text.length > MAX_OUTPUT_CHARS ? `${text.slice(0, MAX_OUTPUT_CHARS)}\n…(cut)` : text;
}

function limitOf(value: unknown, fallback = 10): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 20) : fallback;
}

function text(args: Record<string, unknown>, key: string): string {
  return String(args[key] ?? "").trim();
}

/** Runs one connector tool and returns the text the model reads back. Never throws. */
export async function runConnectorTool(
  name: string,
  args: Record<string, unknown>,
  deps: ConnectorDeps = {},
): Promise<string> {
  try {
    const out = await dispatch(name, args, deps);
    return clampText(out);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return `${name} failed: ${redactDiagnostic(msg, irisHomeDir())}`;
  }
}

async function dispatch(
  name: string,
  args: Record<string, unknown>,
  deps: ConnectorDeps,
): Promise<string> {
  const settings = deps.settings ?? readConnectorSettings();
  switch (name) {
    case "mail_search":
      return mailSearch(args, deps, settings);
    case "mail_draft": {
      const file = writeMailDraft(
        { to: text(args, "to"), subject: text(args, "subject"), body: String(args.body ?? "") },
        join(irisHomeDir(), "outbox", "drafts"),
        deps.now,
      );
      return `Draft saved: ${file}. Thunderbird can open it as a draft. Nothing was sent.`;
    }
    case "gmail_search":
      return gmailTool(args, deps, settings);
    case "calendar_events":
      return calendarEvents(args, deps, settings);
    case "calendar_add_event":
      return calendarAdd(args, deps, settings);
    case "github_items":
      return githubItems(args, deps);
    case "github_comment":
      return githubComment(args, deps);
    case "github_pr_create":
      return githubPrCreate(args, deps);
    default:
      return "Unknown connector tool.";
  }
}

function mailSearch(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): string {
  const roots =
    deps.mailRoots ??
    thunderbirdMailRoots({ profileDir: settingText(settings, "thunderbird", "profileDir") });
  if (roots.length === 0) {
    return "No Thunderbird mail was found. Set thunderbird.profileDir in connectors.json to the profile folder.";
  }
  const hits = searchThunderbirdMail(roots, text(args, "query"), limitOf(args.limit));
  if (hits.length === 0) return "No matching mail.";
  return hits.map((h) => `- ${h.date} · ${h.from} · ${h.subject}\n  ${h.snippet}`).join("\n");
}

async function gmailTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const token = settingText(settings, "gmail", "accessToken");
  if (!token) return "Gmail is not connected. Add gmail.accessToken to connectors.json.";
  const hits = await gmailSearch(token, text(args, "query"), limitOf(args.limit), deps.fetch);
  if (hits.length === 0) return "No matching Gmail messages.";
  return hits.map((h) => `- ${h.date} · ${h.from} · ${h.subject}\n  ${h.snippet}`).join("\n");
}

/** The sync sidecar Continuum writes next to its export: "<file>.ics.meta.json". Undefined when missing. */
function readContinuumMeta(icsPath: string): string | undefined {
  const file = `${icsPath}.meta.json`;
  try {
    if (statSync(file).size > 4096) return undefined;
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
}

function readContinuum(icsPath: string): IcsEvent[] {
  const size = statSync(icsPath).size;
  if (size > CONTINUUM_MAX_BYTES) throw new Error("the Continuum calendar file is too large");
  return parseIcs(readFileSync(icsPath, "utf8"));
}

async function calendarEvents(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const now = deps.now ?? new Date();
  const days = Math.max(1, Math.min(Number(args.days) || 7, 31));
  const from = now.getTime();
  const to = from + days * DAY_MS;
  const want = String(args.source ?? "");
  const rows: string[] = [];
  const googleToken = settingText(settings, "calendar", "accessToken");
  const icsPath = settingText(settings, "continuum", "icsPath");

  if (want !== "continuum" && googleToken) {
    const evs = await calendarListEvents(
      googleToken,
      new Date(from).toISOString(),
      new Date(to).toISOString(),
      deps.fetch,
    );
    for (const e of evs) rows.push(eventRow(e, "google"));
  }
  let note: string | undefined;
  if (want !== "google" && icsPath) {
    const evs = eventsBetween(expandIcsEvents(readContinuum(icsPath), from, to), from, to);
    for (const e of evs) rows.push(eventRow(e, "continuum"));
    note = syncNote(readContinuumMeta(icsPath), now);
  }
  const tail = note ? `\n${note}` : "";
  if (rows.length === 0) {
    if (want === "google" && !googleToken)
      return "Google Calendar is not connected. Add calendar.accessToken to connectors.json.";
    if (want === "continuum" && !icsPath)
      return "Continuum Calendar is not set up. Add continuum.icsPath to connectors.json.";
    if (!googleToken && !icsPath) {
      return "No calendar is connected. Add calendar.accessToken (Google) or continuum.icsPath to connectors.json.";
    }
    return `No events in the next ${days} day(s).${tail}`;
  }
  return rows.join("\n") + tail;
}

function eventRow(e: IcsEvent, source: string): string {
  const where = e.location ? ` (${e.location})` : "";
  return `- ${e.start} to ${e.end} · ${e.summary}${where} [${source}]`;
}

async function calendarAdd(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const token = settingText(settings, "calendar", "accessToken");
  if (!token)
    return "Google Calendar is not connected. Add calendar.accessToken to connectors.json.";
  const link = await calendarInsertEvent(
    token,
    {
      title: text(args, "title"),
      start: text(args, "start"),
      end: text(args, "end"),
      location: text(args, "location") || undefined,
      notes: text(args, "notes") || undefined,
    },
    deps.fetch,
  );
  return `Added "${text(args, "title")}" to Google Calendar.${link ? ` ${link}` : ""}`;
}

async function githubItems(args: Record<string, unknown>, deps: ConnectorDeps): Promise<string> {
  const kind = String(args.kind ?? "") as GithubItemKind;
  if (!GITHUB_KINDS.includes(kind)) return `kind must be one of: ${GITHUB_KINDS.join(", ")}.`;
  // The bot tool already asked the owner at its approval level, so the connector does not ask again.
  const gh = new GithubConnector({
    level: "turbo",
    ...(deps.githubRunner ? { runner: deps.githubRunner } : {}),
  });
  const out = await gh.read(kind);
  if (out.status !== "done") return out.status === "error" ? out.message : "Held for approval.";
  if (out.value.length === 0) return "Nothing here.";
  return out.value.map((i) => `- #${i.number} ${i.title} (${i.repo}) ${i.url}`).join("\n");
}

/**
 * Runs one GitHub write the owner has already approved. pool-runtime asks at Ask and Auto before the tool
 * runs, and Turbo runs without asking, so the connector's own hold is cleared here in the same call.
 */
async function githubWrite(
  deps: ConnectorDeps,
  start: (gh: GithubConnector) => Promise<GithubOutcome<string>>,
  done: (url: string) => string,
): Promise<string> {
  const gh = new GithubConnector(deps.githubRunner ? { runner: deps.githubRunner } : {});
  const held = await start(gh);
  if (held.status !== "held") return held.status === "error" ? held.message : "Not run.";
  const out = await gh.approve(held.id);
  if (out.status === "error") return out.message;
  if (out.status !== "done") return "Held for approval.";
  return done(typeof out.value === "string" ? out.value.trim() : "");
}

async function githubComment(args: Record<string, unknown>, deps: ConnectorDeps): Promise<string> {
  const kind = text(args, "kind");
  if (kind !== "pr" && kind !== "issue") return "kind must be pr or issue.";
  return githubWrite(
    deps,
    (gh) =>
      gh.comment({
        kind,
        repo: text(args, "repo"),
        number: Number(args.number),
        body: String(args.body ?? ""),
      }),
    (url) => (url ? `Comment posted: ${url}` : "Comment posted."),
  );
}

async function githubPrCreate(args: Record<string, unknown>, deps: ConnectorDeps): Promise<string> {
  return githubWrite(
    deps,
    (gh) =>
      gh.openPr({
        repo: text(args, "repo"),
        base: text(args, "base"),
        head: text(args, "head"),
        title: text(args, "title"),
        body: String(args.body ?? ""),
      }),
    (url) => (url ? `Pull request opened: ${url}` : "Pull request opened."),
  );
}
