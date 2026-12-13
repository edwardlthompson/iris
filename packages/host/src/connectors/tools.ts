/**
 * The connector tools bots can call: mail (Thunderbird and Gmail), calendars (Google and Continuum)
 * and GitHub reads. Each runs headless and returns short text for the model. Reads run at any
 * approval level that allows reads. Writes (a draft, a new event) ask under the usual rules.
 */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { GithubConnector, type GithubItemKind, type GithubRunner } from "../github-connector.js";
import { redactDiagnostic } from "../error-redact.js";
import { eventsBetween, parseIcs, type IcsEvent } from "./ics.js";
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
  if (want !== "google" && icsPath) {
    for (const e of eventsBetween(readContinuum(icsPath), from, to))
      rows.push(eventRow(e, "continuum"));
  }
  if (rows.length === 0) {
    if (want === "google" && !googleToken)
      return "Google Calendar is not connected. Add calendar.accessToken to connectors.json.";
    if (want === "continuum" && !icsPath)
      return "Continuum Calendar is not set up. Add continuum.icsPath to connectors.json.";
    if (!googleToken && !icsPath) {
      return "No calendar is connected. Add calendar.accessToken (Google) or continuum.icsPath to connectors.json.";
    }
    return `No events in the next ${days} day(s).`;
  }
  return rows.join("\n");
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
