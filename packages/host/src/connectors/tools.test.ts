import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { botToolKind, needsPhoneApproval } from "../approval-ladder.js";
import { BOT_TOOLS } from "../bot-tool-defs.js";
import { BOT_TOOL_NAMES, runBotToolCall } from "../bot-peer-tools.js";
import { CONNECTOR_TOOL_NAMES, runConnectorTool } from "./tools.js";

let home: string;
let prevHome: string | undefined;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "iris-conn-"));
  prevHome = process.env.IRIS_HOME;
  process.env.IRIS_HOME = home;
});

afterEach(() => {
  if (prevHome === undefined) delete process.env.IRIS_HOME;
  else process.env.IRIS_HOME = prevHome;
  rmSync(home, { recursive: true, force: true });
});

function writeConnectors(settings: Record<string, unknown>): void {
  writeFileSync(join(home, "connectors.json"), JSON.stringify(settings));
}

const noFetch = (async () => {
  throw new Error("network should not be used here");
}) as unknown as typeof fetch;

describe("connector tool offers", () => {
  it("adds every connector tool to the bot tool list and routes it to the connector", () => {
    const offered = new Set(BOT_TOOLS.map((t) => t.function.name));
    for (const name of CONNECTOR_TOOL_NAMES) {
      expect(offered.has(name)).toBe(true);
      expect(BOT_TOOL_NAMES.has(name)).toBe(true);
    }
  });

  it("runs a connector call from a bot turn through the bot tool runner", async () => {
    const out = await runBotToolCall(
      "mail_draft",
      { to: "ana@example.com", subject: "Via bot", body: "hi" },
      {
        ownerId: "b1",
        listBots: () => [],
        chain: ["b1"],
        budget: { left: 4 },
        ask: async () => ({ text: "", ok: false, attachments: [] }),
        documents: [],
      },
    );
    expect(out).toMatch(/Draft saved/);
  });

  it("gives reads no approval at Ask and writes an approval", () => {
    expect(needsPhoneApproval("ask", botToolKind("mail_search"))).toBe(false);
    expect(needsPhoneApproval("ask", botToolKind("calendar_events"))).toBe(false);
    expect(needsPhoneApproval("ask", botToolKind("github_items"))).toBe(false);
    expect(needsPhoneApproval("ask", botToolKind("mail_draft"))).toBe(true);
    expect(needsPhoneApproval("ask", botToolKind("calendar_add_event"))).toBe(true);
    expect(needsPhoneApproval("auto", botToolKind("calendar_add_event"))).toBe(true);
  });

  // BUILD_PLAN #34 (decided 2026-12-12): a write that reaches another person or service asks at Auto
  // and Ask. An unsent local draft is an edit, so it asks at Ask only. A write tool not yet in the
  // map (GitHub comments and PRs, Slack and Teams posts, Notion and Linear edits) counts as other.
  it("asks at Auto for an outgoing write, and leaves an unsent draft to Ask", () => {
    expect(needsPhoneApproval("auto", botToolKind("mail_draft"))).toBe(false);
    expect(needsPhoneApproval("auto", botToolKind("calendar_add_event"))).toBe(true);
    for (const name of [
      "github_comment",
      "github_pr_create",
      "slack_post",
      "teams_post",
      "notion_edit",
      "linear_edit",
    ]) {
      expect(botToolKind(name), name).toBe("other");
      expect(needsPhoneApproval("auto", botToolKind(name)), name).toBe(true);
      expect(needsPhoneApproval("ask", botToolKind(name)), name).toBe(true);
      expect(needsPhoneApproval("turbo", botToolKind(name)), name).toBe(false);
    }
  });
});

describe("runConnectorTool", () => {
  it("says so when no calendar is connected", async () => {
    // An empty Thunderbird profile, so the test never reads this PC's real calendar.
    writeConnectors({ thunderbird: { profileDir: join(home, "empty-profile") } });
    const out = await runConnectorTool("calendar_events", {}, { fetch: noFetch });
    expect(out).toMatch(/No calendar is connected/);
  });

  it("reads the Continuum calendar from its ICS file", async () => {
    const icsPath = join(home, "continuum.ics");
    writeFileSync(
      icsPath,
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "SUMMARY:Team sync",
        "DTSTART:2026-12-11T14:00:00",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    writeConnectors({ continuum: { icsPath } });
    const now = new Date("2026-12-10T12:00:00");
    const out = await runConnectorTool(
      "calendar_events",
      { source: "continuum", days: 7 },
      { fetch: noFetch, now },
    );
    expect(out).toContain("Team sync");
    expect(out).toContain("continuum");
  });

  it("shows each occurrence of a recurring Continuum event and how old the sync is", async () => {
    const icsPath = join(home, "continuum.ics");
    writeFileSync(
      icsPath,
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "SUMMARY:Standup",
        "DTSTART:20261208T090000",
        "DTEND:20261208T093000",
        "RRULE:FREQ=DAILY;COUNT=5",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    writeFileSync(`${icsPath}.meta.json`, JSON.stringify({ lastSyncedAt: "2026-12-10T11:30:00" }));
    writeConnectors({ continuum: { icsPath } });
    const now = new Date("2026-12-10T12:00:00");
    const out = await runConnectorTool(
      "calendar_events",
      { source: "continuum", days: 7 },
      { fetch: noFetch, now },
    );
    expect(out.match(/Standup/g)).toHaveLength(2);
    expect(out).toContain("Continuum last synced 30 min ago.");
  });

  it("warns that Continuum events may be stale when the sync is old", async () => {
    const icsPath = join(home, "continuum.ics");
    writeFileSync(
      icsPath,
      [
        "BEGIN:VCALENDAR",
        "BEGIN:VEVENT",
        "SUMMARY:Review",
        "DTSTART:20261211T140000",
        "END:VEVENT",
        "END:VCALENDAR",
      ].join("\r\n"),
    );
    writeFileSync(`${icsPath}.meta.json`, JSON.stringify({ lastSyncedAt: "2026-12-09T12:00:00" }));
    writeConnectors({ continuum: { icsPath } });
    const out = await runConnectorTool(
      "calendar_events",
      { source: "continuum", days: 7 },
      { fetch: noFetch, now: new Date("2026-12-10T12:00:00") },
    );
    expect(out).toContain("Review");
    expect(out).toMatch(/so events may be out of date/);
  });

  it("reads Google Calendar with the stored token", async () => {
    writeConnectors({ calendar: { accessToken: "tok-cal" } });
    const seen: string[] = [];
    const f = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      seen.push(String(input));
      expect((init!.headers as Record<string, string>).Authorization).toBe("Bearer tok-cal");
      return new Response(
        JSON.stringify({
          items: [
            {
              summary: "Dentist",
              start: { dateTime: "2026-12-11T10:00:00Z" },
              end: { dateTime: "2026-12-11T11:00:00Z" },
            },
          ],
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const out = await runConnectorTool(
      "calendar_events",
      { source: "google" },
      { fetch: f, now: new Date("2026-12-10T12:00:00Z") },
    );
    expect(out).toContain("Dentist");
    expect(seen).toHaveLength(1);
  });

  it("drafts mail as a file and returns where it is", async () => {
    const out = await runConnectorTool(
      "mail_draft",
      { to: "ana@example.com", subject: "Lunch", body: "Friday?" },
      { fetch: noFetch },
    );
    expect(out).toMatch(/Draft saved/);
    expect(readdirSync(join(home, "outbox", "drafts"))).toHaveLength(1);
  });

  it("searches Thunderbird mail from the configured profile", async () => {
    const profile = join(home, "profile");
    mkdirSync(join(profile, "Mail", "Local Folders"), { recursive: true });
    writeFileSync(
      join(profile, "Mail", "Local Folders", "Inbox"),
      "From a Mon\nFrom: Ana <ana@example.com>\nSubject: Invoice March\nDate: Mon, 7 Dec 2026 09:00:00 +0000\n\nAttached.\n",
    );
    writeConnectors({ thunderbird: { profileDir: profile } });
    const out = await runConnectorTool("mail_search", { query: "invoice" }, { fetch: noFetch });
    expect(out).toContain("Invoice March");
  });

  it("says when Thunderbird is not set up", async () => {
    // mailRoots is empty here so the test never reads the real Thunderbird profile on this PC.
    const out = await runConnectorTool(
      "mail_search",
      { query: "x" },
      { fetch: noFetch, mailRoots: [] },
    );
    expect(out).toMatch(/No Thunderbird mail was found/);
  });

  it("reads GitHub items through the connector at the owner's level", async () => {
    const out = await runConnectorTool(
      "github_items",
      { kind: "review_requests" },
      {
        fetch: noFetch,
        githubRunner: async () =>
          JSON.stringify([
            {
              number: 7,
              title: "Fix routing",
              url: "https://github.com/o/r/pull/7",
              repository: { nameWithOwner: "o/r" },
              updatedAt: "2026-12-09T00:00:00Z",
            },
          ]),
      },
    );
    expect(out).toContain("#7 Fix routing (o/r)");
  });

  it("refuses an unknown kind of GitHub item", async () => {
    const out = await runConnectorTool("github_items", { kind: "merge_all" }, { fetch: noFetch });
    expect(out).toMatch(/kind must be one of/);
  });

  it("returns a plain message for a name it does not own", async () => {
    expect(await runConnectorTool("not_a_tool", {}, { fetch: noFetch })).toMatch(/Unknown/);
  });

  it("never echoes a token in an error", async () => {
    writeConnectors({ gmail: { accessToken: "tok-leak-check" } });
    const f = (async () => new Response("denied", { status: 403 })) as unknown as typeof fetch;
    const out = await runConnectorTool("gmail_search", { query: "x" }, { fetch: f });
    expect(out).toMatch(/403/);
    expect(out).not.toContain("tok-leak-check");
  });
});

// BUILD_PLAN #7 (write approvals decided 2026-12-12). The bot run asks the owner before a GitHub write
// at Ask and Auto (pool-runtime); at Turbo it runs without asking. The connector's own hold is cleared
// in the same call, so the owner is asked once, not twice.
describe("GitHub writes for bots", () => {
  it("offers the comment and pull request tools, and counts them as outgoing writes", () => {
    const offered = new Set(BOT_TOOLS.map((t) => t.function.name));
    expect(offered.has("github_comment")).toBe(true);
    expect(offered.has("github_pr_create")).toBe(true);
    expect(botToolKind("github_comment")).toBe("other");
    expect(botToolKind("github_pr_create")).toBe("other");
    expect(needsPhoneApproval("ask", botToolKind("github_comment"))).toBe(true);
    expect(needsPhoneApproval("auto", botToolKind("github_pr_create"))).toBe(true);
    expect(needsPhoneApproval("turbo", botToolKind("github_pr_create"))).toBe(false);
  });

  it("posts a comment on a pull request through gh", async () => {
    const calls: string[][] = [];
    const out = await runConnectorTool(
      "github_comment",
      { kind: "pr", repo: "o/r", number: 7, body: "Looks good" },
      {
        githubRunner: async (args) => {
          calls.push([...args]);
          return "https://github.com/o/r/pull/7#issuecomment-1\n";
        },
      },
    );
    expect(out).toBe("Comment posted: https://github.com/o/r/pull/7#issuecomment-1");
    expect(calls).toEqual([["pr", "comment", "7", "--repo", "o/r", "--body", "Looks good"]]);
  });

  it("opens a pull request through gh from the named branches", async () => {
    const calls: string[][] = [];
    const out = await runConnectorTool(
      "github_pr_create",
      { repo: "o/r", base: "main", head: "feature/x", title: "Add X", body: "Why" },
      {
        githubRunner: async (args) => {
          calls.push([...args]);
          return "https://github.com/o/r/pull/9\n";
        },
      },
    );
    expect(out).toBe("Pull request opened: https://github.com/o/r/pull/9");
    expect(calls).toEqual([
      [
        "pr",
        "create",
        "--repo",
        "o/r",
        "--base",
        "main",
        "--head",
        "feature/x",
        "--title",
        "Add X",
        "--body",
        "Why",
      ],
    ]);
  });

  it("refuses a bad kind, repo, number or branch before gh runs", async () => {
    const runner = async (): Promise<string> => {
      throw new Error("gh should not run");
    };
    const deps = { githubRunner: runner };
    expect(
      await runConnectorTool(
        "github_comment",
        { kind: "gist", repo: "o/r", number: 3, body: "x" },
        deps,
      ),
    ).toMatch(/kind must be pr or issue/);
    expect(
      await runConnectorTool(
        "github_comment",
        { kind: "issue", repo: "not a repo", number: 3, body: "x" },
        deps,
      ),
    ).toMatch(/invalid repo name/);
    expect(
      await runConnectorTool(
        "github_comment",
        { kind: "issue", repo: "o/r", number: 0, body: "x" },
        deps,
      ),
    ).toMatch(/invalid number/);
    expect(
      await runConnectorTool(
        "github_pr_create",
        { repo: "o/r", base: "-x", head: "y", title: "t", body: "b" },
        deps,
      ),
    ).toMatch(/invalid base branch/);
  });

  it("reports a gh failure without echoing the comment body", async () => {
    const out = await runConnectorTool(
      "github_comment",
      { kind: "issue", repo: "o/r", number: 3, body: "secret-body-text" },
      {
        githubRunner: async () => {
          throw new Error("gh: HTTP 403");
        },
      },
    );
    expect(out).toMatch(/HTTP 403/);
    expect(out).not.toContain("secret-body-text");
  });
});
