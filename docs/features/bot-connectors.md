# Bot connectors (mail, calendars, GitHub reads)

Chat bots and scheduled bot runs can reach the owner's mail, calendars and GitHub. Everything runs
headless on the PC: no window opens, and no sign-in happens during a turn. Setup is one file,
`connectors.json`, in the Iris home folder (`IRIS_HOME`, or `~/.iris`). Each tool call reads the file
again, so a change needs no restart.

Spec rows: [bot-parity-plan](../specs/bot-parity-plan.md) Phase 3 (connectors). GitHub comments and
new PRs are not in this slice, see Not yet.

## Tools

| Tool | Connector | Kind (approval ladder) | What it does |
|------|-----------|------------------------|--------------|
| `mail_search` | Thunderbird | read | Words in subject, sender, recipient or body, across local and IMAP folders, newest first |
| `mail_draft` | Thunderbird | edit | Saves an unsent `.eml` in `~/.iris/outbox/drafts/`. Thunderbird opens it as a draft. Nothing is sent |
| `gmail_search` | Gmail | read | Gmail search syntax; headers and a snippet |
| `calendar_events` | Google Calendar, Continuum | read | Events in the next N days (default 7, max 31) |
| `calendar_add_event` | Google Calendar | other | Adds one event to the primary calendar |
| `github_items` | GitHub (`gh` CLI) | read | Your PRs, PRs awaiting your review, issues, or mentions |

Reads run at Ask, as reads do. A draft and a new event ask at Ask and Auto, as other writes do.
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

- **Thunderbird.** Without `profileDir`, the host looks in every profile under
  `%APPDATA%\Thunderbird\Profiles` (Windows), `~/Library/Thunderbird/Profiles` (macOS) or
  `~/.thunderbird` (Linux). It reads the `Mail` and `ImapMail` folders only, and skips index files.
- **Gmail and Google Calendar.** Use an OAuth access token with the read scopes (and calendar write
  for adding events). The existing Connectors page only shows whether a token is present. It does
  not write one, so add the token to this file yourself. Do not paste it into a chat.
- **Continuum Calendar.** Read from an `.ics` export. Read-only. Recurring events give their first
  occurrence only.

Keep `connectors.json` out of git. The tools never log its values, and error text leaves out tokens.

## Acceptance checks

- A tool with no connector set up says so and names the setting. It does not fail the turn.
- A read at Ask runs without asking. A draft or a new event is held at Ask.
- A draft refuses a recipient that is not an address, and cannot add headers through the subject.
- A Google error reports the HTTP status only. The token never appears in the text.
- Scheduled bot runs and chat bot turns both get the connector tools, through the same bot turn path.

Tests: `packages/host/src/connectors/*.test.ts`, with `bot-peer-tools` routing checked in `tools.test.ts`.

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

Slack, Notion, Linear, Outlook, Teams, Google Drive, GitHub comments and new PRs (held for approval),
and MCP over Streamable HTTP with OAuth 2.1. Each needs its own OAuth app or token, and some need the
approval design from Phase 3b.
