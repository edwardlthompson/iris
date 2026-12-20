# Bot connectors (mail, calendars, GitHub)

Chat bots and scheduled bot runs can reach the owner's mail, calendars and GitHub. Everything runs
headless on the PC: no window opens, and no sign-in happens during a turn. Setup is one file,
`connectors.json`, in the Iris home folder (`IRIS_HOME`, or `~/.iris`). Each tool call reads the file
again, so a change needs no restart.

Spec rows: [bot-parity-plan](../specs/bot-parity-plan.md) Phase 3 (connectors). GitHub comments and
new PRs are in the table below (BUILD_PLAN #7), and each waits for the owner's approval.

## Tools

| Tool | Connector | Kind (approval ladder) | What it does |
|------|-----------|------------------------|--------------|
| `mail_search` | Thunderbird | read | Words in subject, sender, recipient or body, across local and IMAP folders, newest first |
| `mail_draft` | Thunderbird | edit | Saves an unsent `.eml` in `~/.iris/outbox/drafts/`. Thunderbird opens it as a draft. Nothing is sent |
| `gmail_search` | Gmail | read | Gmail search syntax; headers and a snippet |
| `calendar_events` | Google Calendar, Continuum | read | Events in the next N days (default 7, max 31) |
| `calendar_add_event` | Google Calendar | other | Adds one event to the primary calendar |
| `github_items` | GitHub (`gh` CLI) | read | Your PRs, PRs awaiting your review, issues, or mentions |
| `github_comment` | GitHub (`gh` CLI) | other | Posts a comment on an issue or a pull request in a `owner/name` repo |
| `github_pr_create` | GitHub (`gh` CLI) | other | Opens a new pull request from an existing branch into a base branch |

Reads run at Ask, as reads do. A new event asks at Ask and Auto, as other writes that reach someone do. A draft is an unsent local file, so it asks at Ask only. GitHub comments and new PRs are other, so they ask at Ask and Auto, and Turbo runs them. A write that is not yet in the table (Slack and Teams posts, Notion and Linear edits) counts as other by default and asks at Ask and Auto. The rule is in [DECISIONS.md](../DECISIONS.md) under 2026-12-12.
Turbo runs them without asking, as it does for every tool. The phone's approval card shows the
recipient and subject of a draft, and the title, start and end of an event.

## connectors.json

```json
{
  "thunderbird": { "profileDir": "C:\\Users\\you\\AppData\\Roaming\\Thunderbird\\Profiles\\abc.default" },
  "gmail": { "accessToken": "<token>" },
  "calendar": { "accessToken": "<token>" },
  "continuum": { "icsPath": "C:\\path\\to\\continuum-export.ics" }
}
```

- **Continuum.** Point `icsPath` at the `.ics` file Continuum writes. Recurring events are expanded inside the window (daily, weekly with `BYDAY`, monthly, yearly, with `INTERVAL`, `COUNT` and `UNTIL`). If Continuum wrote a sidecar `<icsPath>.meta.json` with `lastSyncedAt`, each answer says how long ago the last sync was, and warns after two hours. The plan for the Continuum side is in [continuum-live-feed](continuum-live-feed.md).
- **Thunderbird.** Without `profileDir`, the host looks in every profile under
  `%APPDATA%\Thunderbird\Profiles` (Windows), `~/Library/Thunderbird/Profiles` (macOS) or
  `~/.thunderbird` (Linux). It reads the `Mail` and `ImapMail` folders only, and skips index files.
- **Gmail and Google Calendar.** Use an OAuth access token with the read scopes (and calendar write
  for adding events). The existing Connectors page only shows whether a token is present. It does
  not write one, so add the token to this file yourself. Do not paste it into a chat.
- **Continuum Calendar.** Read from an `.ics` export. Read-only. Recurring events give their first
  occurrence only.

Keep `connectors.json` out of git. The tools never log its values, and error text leaves out tokens.

## Acceptance criteria

- A tool with no connector set up says so and names the setting. It does not fail the turn.
- A read at Ask runs without asking. A draft or a new event is held at Ask.
- A draft refuses a recipient that is not an address, and cannot add headers through the subject.
- A Google error reports the HTTP status only. The token never appears in the text.
- Scheduled bot runs and chat bot turns both get the connector tools, through the same bot turn path.

## Smoke scenario

1. Put a `connectors.json` with a `thunderbird` profile in `IRIS_HOME`, then ask a chat bot "find mail about invoices".
   The `mail_search` tool runs at Ask without a prompt and lists the newest matches.
2. Ask the bot to draft a reply. The approval card shows the recipient and subject. Approve it, and an unsent `.eml`
   appears in `~/.iris/outbox/drafts/`.
3. Remove the `thunderbird` entry, then ask again. The reply names the missing setting and the turn still completes.

## Container map

| Layer | Path |
|-------|------|
| Connector tools and approval kinds | `packages/host/src/connectors/tools.ts` |
| Config read (each call, no restart) | `packages/host/src/connectors/config.ts` |
| Thunderbird reader and draft writer | `packages/host/src/connectors/thunderbird.ts`, `mail-parse.ts` |
| Google (Gmail, Calendar) | `packages/host/src/connectors/google.ts` |
| Continuum `.ics` reader | `packages/host/src/connectors/ics.ts` |
| Bot turn path that carries the tools | `packages/host/src/bot-peer-tools.ts` |

## Tests

Automated: yes

- `packages/host/src/connectors/*.test.ts` (thunderbird, mail-parse, google, ics, tools).
- `packages/host/src/bot-peer-tools.test.ts` for the routing through the bot turn path.

## Fallback validation

```
pnpm exec vitest run packages/host/src/connectors packages/host/src/bot-peer-tools.test.ts && bash scripts/check-feature-specs.sh
```

## Limits

- **Google tokens expire** (about an hour). Without a refresh token, calls fail with HTTP 401 until
  the owner pastes a new token. A refresh flow is the next step.
- **Mail is read from disk.** Thunderbird must have synced the folder. A message is shown as its
  plain-text part. HTML-only messages have an empty snippet.
- **Times.** Floating and `TZID` times count as the PC's local time. Recurring events are read as
  their first occurrence.
- **Thunderbird sends nothing.** It cannot be driven headless without a send path. A draft is the
  supported way out.

## Not yet (rest of the Grok connector list)

Slack, Notion, Linear, Outlook, Teams, Google Drive,
and MCP over Streamable HTTP with OAuth 2.1. Each needs its own OAuth app or token, and some need the
approval design from Phase 3b.
