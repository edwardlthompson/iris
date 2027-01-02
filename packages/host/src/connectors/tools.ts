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
import { linearCommentIssue, linearCreateIssue, linearListIssues } from "./linear.js";
import {
  callMcpStreamableHttp,
  readMcpOAuthTokens,
  refreshMcpToken,
  saveMcpOAuthToken,
} from "./mcp-http.js";
import { notionAppendPage, notionReadPage, notionSearch } from "./notion.js";
import {
  irisHomeDir,
  readConnectorSettings,
  settingText,
  type ConnectorSettings,
} from "./config.js";
import {
  searchThunderbirdMail,
  thunderbirdCalendarFiles,
  thunderbirdMailRoots,
  thunderbirdSqliteEvents,
  writeMailDraft,
} from "./thunderbird.js";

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
    "List the owner's calendar events from the next few days. Sources: google, continuum, thunderbird, or all when omitted.",
    {
      source: { type: "string", enum: ["google", "continuum", "thunderbird"] },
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
  fn("linear_issues", "List or search Linear issues using the owner's Personal API key.", {
    query: { type: "string", description: "Optional search query" },
    limit: { type: "number", description: "How many to return (1-20, default 10)" },
  }),
  fn(
    "linear_create_issue",
    "Create a new Linear issue. The owner is asked first at Ask and Auto.",
    {
      title: { type: "string" },
      description: { type: "string" },
      teamId: { type: "string", description: "Optional Linear team ID (defaults to first team)" },
    },
    ["title"],
  ),
  fn(
    "linear_comment",
    "Post a comment on a Linear issue. The owner is asked first at Ask and Auto.",
    {
      issueId: { type: "string", description: "Linear issue ID" },
      body: { type: "string" },
    },
    ["issueId", "body"],
  ),
  fn("notion_search", "Search Notion pages and databases accessible to the owner's integration.", {
    query: { type: "string" },
    limit: { type: "number", description: "How many to return (1-20, default 10)" },
  }),
  fn(
    "notion_read_page",
    "Read the plain text blocks of a Notion page.",
    {
      pageId: { type: "string" },
    },
    ["pageId"],
  ),
  fn(
    "notion_append_page",
    "Append a paragraph to a Notion page. The owner is asked first at Ask and Auto.",
    {
      pageId: { type: "string" },
      text: { type: "string" },
    },
    ["pageId", "text"],
  ),
  fn(
    "mcp_http_list_tools",
    "List tools on a configured remote Streamable HTTP MCP server (with OAuth token if connected).",
    {
      server: { type: "string", description: "Server name under mcpServers in connectors.json" },
    },
    ["server"],
  ),
  fn(
    "mcp_http_call",
    "Call a tool on a configured remote Streamable HTTP MCP server. The owner is asked first at Ask and Auto.",
    {
      server: { type: "string", description: "Server name under mcpServers in connectors.json" },
      tool: { type: "string", description: "Remote MCP tool name" },
      arguments: { type: "object", description: "JSON arguments for the tool" },
    },
    ["server", "tool"],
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
    case "linear_issues":
      return linearIssuesTool(args, deps, settings);
    case "linear_create_issue":
      return linearCreateTool(args, deps, settings);
    case "linear_comment":
      return linearCommentTool(args, deps, settings);
    case "notion_search":
      return notionSearchTool(args, deps, settings);
    case "notion_read_page":
      return notionReadTool(args, deps, settings);
    case "notion_append_page":
      return notionAppendTool(args, deps, settings);
    case "mcp_http_list_tools":
      return mcpHttpListTools(args, deps, settings);
    case "mcp_http_call":
      return mcpHttpCallTool(args, deps, settings);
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

  if ((!want || want === "google") && googleToken) {
    const evs = await calendarListEvents(
      googleToken,
      new Date(from).toISOString(),
      new Date(to).toISOString(),
      deps.fetch,
    );
    for (const e of evs) rows.push(eventRow(e, "google"));
  }
  let note: string | undefined;
  if ((!want || want === "continuum") && icsPath) {
    const evs = eventsBetween(expandIcsEvents(readContinuum(icsPath), from, to), from, to);
    for (const e of evs) rows.push(eventRow(e, "continuum"));
    note = syncNote(readContinuumMeta(icsPath), now);
  }
  const tbSeen = new Set<string>();
  const tbCalFiles =
    !want || want === "thunderbird"
      ? thunderbirdCalendarFiles({ profileDir: settingText(settings, "thunderbird", "profileDir") })
      : [];
  for (const calFile of tbCalFiles) {
    try {
      const evs = eventsBetween(expandIcsEvents(readContinuum(calFile), from, to), from, to);
      for (const e of evs) {
        const key = `${String(e.summary || "")
          .trim()
          .toLowerCase()}|${e.start}`;
        if (tbSeen.has(key)) continue;
        tbSeen.add(key);
        rows.push(eventRow(e, "thunderbird"));
      }
    } catch {
      // ignore unreadable Thunderbird .ics cache
    }
  }
  const tbSqliteEvs =
    !want || want === "thunderbird"
      ? await thunderbirdSqliteEvents({
          profileDir: settingText(settings, "thunderbird", "profileDir"),
          fromMs: from,
          toMs: to,
        })
      : [];
  for (const e of tbSqliteEvs) {
    const key = `${String(e.summary || "")
      .trim()
      .toLowerCase()}|${e.start}`;
    if (tbSeen.has(key)) continue;
    tbSeen.add(key);
    rows.push(eventRow(e, "thunderbird"));
  }
  const tail = note ? `\n${note}` : "";
  if (rows.length === 0) {
    if (want === "google" && !googleToken)
      return "Google Calendar is not connected. Add calendar.accessToken to connectors.json.";
    if (want === "continuum" && !icsPath)
      return "Continuum Calendar is not set up. Add continuum.icsPath to connectors.json.";
    if (want === "thunderbird" && tbCalFiles.length === 0 && tbSqliteEvs.length === 0)
      return "No Thunderbird calendar events were found for this window.";
    if (!googleToken && !icsPath && tbCalFiles.length === 0 && tbSqliteEvs.length === 0) {
      return "No calendar is connected. Add calendar.accessToken (Google), continuum.icsPath, or thunderbird.profileDir to connectors.json.";
    }
    return `No events in the next ${days} day(s).${tail}`;
  }
  return rows.join("\n") + tail;
}

function eventRow(
  e: { summary: string; start: string; end: string; location?: string },
  source: string,
): string {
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

export function linearApiKey(settings: ConnectorSettings): string | undefined {
  return (
    settingText(settings, "linear", "apiKey") || process.env.LINEAR_API_KEY?.trim() || undefined
  );
}

async function linearIssuesTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const apiKey = linearApiKey(settings);
  if (!apiKey)
    return "Linear is not connected. Add linear.apiKey to connectors.json (or LINEAR_API_KEY).";
  const issues = await linearListIssues({
    apiKey,
    query: text(args, "query") || undefined,
    limit: limitOf(args.limit),
    fetch: deps.fetch,
  });
  if (issues.length === 0) return "No matching Linear issues.";
  return issues.map((i) => `- [${i.identifier}] ${i.title} (${i.state}) · ${i.url}`).join("\n");
}

async function linearCreateTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const apiKey = linearApiKey(settings);
  if (!apiKey)
    return "Linear is not connected. Add linear.apiKey to connectors.json (or LINEAR_API_KEY).";
  const created = await linearCreateIssue({
    apiKey,
    title: text(args, "title"),
    description: text(args, "description") || undefined,
    teamId: text(args, "teamId") || undefined,
    fetch: deps.fetch,
  });
  return `Created ${created.identifier}: ${created.title} (${created.url})`;
}

async function linearCommentTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const apiKey = linearApiKey(settings);
  if (!apiKey)
    return "Linear is not connected. Add linear.apiKey to connectors.json (or LINEAR_API_KEY).";
  const out = await linearCommentIssue({
    apiKey,
    issueId: text(args, "issueId"),
    body: String(args.body ?? ""),
    fetch: deps.fetch,
  });
  return `Linear comment posted (${out.id}).`;
}

function notionToken(settings: ConnectorSettings): string | undefined {
  return settingText(settings, "notion", "token") || process.env.NOTION_TOKEN?.trim() || undefined;
}

async function notionSearchTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const token = notionToken(settings);
  if (!token)
    return "Notion is not connected. Add notion.token to connectors.json (or NOTION_TOKEN).";
  const hits = await notionSearch({
    token,
    query: text(args, "query") || undefined,
    limit: limitOf(args.limit),
    fetch: deps.fetch,
  });
  if (hits.length === 0) return "No matching Notion pages.";
  return hits.map((h) => `- ${h.title} (${h.object}, id: ${h.id}) · ${h.url}`).join("\n");
}

async function notionReadTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const token = notionToken(settings);
  if (!token)
    return "Notion is not connected. Add notion.token to connectors.json (or NOTION_TOKEN).";
  const body = await notionReadPage({ token, pageId: text(args, "pageId"), fetch: deps.fetch });
  return body || "(empty Notion page)";
}

async function notionAppendTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const token = notionToken(settings);
  if (!token)
    return "Notion is not connected. Add notion.token to connectors.json (or NOTION_TOKEN).";
  const out = await notionAppendPage({
    token,
    pageId: text(args, "pageId"),
    text: String(args.text ?? ""),
    fetch: deps.fetch,
  });
  return `Appended ${out.blockCount} block(s) to Notion page.`;
}

async function resolveMcpServerAuth(
  serverName: string,
  settings: ConnectorSettings,
  fetchFn?: FetchFn,
): Promise<{ url: string; token?: string } | string> {
  const servers = settings.mcpServers as
    Record<string, { url?: string; token?: string }> | undefined;
  const entry = servers?.[serverName];
  const url = typeof entry?.url === "string" ? entry.url.trim() : "";
  if (!url) {
    return `Remote MCP server '${serverName}' is not configured. Add mcpServers.${serverName}.url to connectors.json.`;
  }
  const staticToken = typeof entry?.token === "string" ? entry.token.trim() : "";
  if (staticToken) return { url, token: staticToken };
  const stored = readMcpOAuthTokens()[serverName];
  if (!stored) return { url };
  if (stored.expiresAt && stored.expiresAt < Date.now() + 60_000 && stored.refreshToken) {
    const refreshed = await refreshMcpToken(stored, fetchFn);
    if (refreshed) {
      saveMcpOAuthToken(serverName, refreshed);
      return { url, token: refreshed.accessToken };
    }
  }
  return { url, token: stored.accessToken };
}

async function mcpHttpListTools(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const server = text(args, "server");
  const resolved = await resolveMcpServerAuth(server, settings, deps.fetch);
  if (typeof resolved === "string") return resolved;
  const res = await callMcpStreamableHttp<{
    tools?: Array<{ name: string; description?: string }>;
  }>({
    url: resolved.url,
    method: "tools/list",
    token: resolved.token,
    fetch: deps.fetch,
  });
  const tools = res.tools || [];
  if (tools.length === 0) return `No tools exposed by ${server}.`;
  return tools.map((t) => `- ${t.name}${t.description ? `: ${t.description}` : ""}`).join("\n");
}

async function mcpHttpCallTool(
  args: Record<string, unknown>,
  deps: ConnectorDeps,
  settings: ConnectorSettings,
): Promise<string> {
  const server = text(args, "server");
  const tool = text(args, "tool");
  const resolved = await resolveMcpServerAuth(server, settings, deps.fetch);
  if (typeof resolved === "string") return resolved;
  const toolArgs =
    args.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments)
      ? (args.arguments as Record<string, unknown>)
      : {};
  const res = await callMcpStreamableHttp<{ content?: Array<{ text?: string }> }>({
    url: resolved.url,
    method: "tools/call",
    params: { name: tool, arguments: toolArgs },
    token: resolved.token,
    fetch: deps.fetch,
  });
  const txt = (res.content || [])
    .map((c) => c.text || "")
    .filter(Boolean)
    .join("\n");
  return txt || JSON.stringify(res);
}
