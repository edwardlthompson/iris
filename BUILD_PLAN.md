# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 4 · LOCAL 4 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **4 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md) · **Finished work:** [COMPLETED_TASKS.md](COMPLETED_TASKS.md) · **Product index:** [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md)

This file is the live board. Finished rows move to COMPLETED_TASKS.md.

## Board status (2026-12-20)

**1 open row:** the Android 18 Beta 2 smoke, waiting for the CPH2655 phone to get the update. Rows #58–#110 are done and archived. Release 1.3.0 shipped from PR #67 (`v1.3.0`). The next new row takes **#111**; earlier archive entries reuse 58–65, so check COMPLETED_TASKS.md before citing an old number.

GitHub (read 2026-12-20): 0 issues · 0 open PRs · 0 Dependabot alerts. Parked on purpose: the Backlog below (⏸). Hygiene is owned by the Monday cron and Dependabot.

## How to read this board

| Mark | Meaning |
| ---- | ------- |
| 🔲 · ✅ · ❌ | open · done · blocked (with a reason) |
| ⏸ | parked until an OAuth or credential design exists; not counted as open |
| `AGENT` · `HUMAN` · `ADB` · `AUTO` | code · a person · the paired test phone (`adb -s <serial>`) · CI or scripts |
| `[LOCAL]` · `[CLOUD]` | AGENT rows only: This Computer · Cursor Cloud |

Row format: `🔲 [AGENT][LOCAL] Short task — scope: path/prefix`. Sequential `[AGENT]` first. Each open row has a number, `**#N**`, so it can be called out in chat.

**Smoke gate (hard stop):** after every `[AGENT]` row, `pnpm typecheck`, `pnpm lint` and `pnpm test` must pass. Template gates: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto` when touching template paths.

**Product (do not drift)** — auto-managed from `AGENT.md`; do not hand-edit inside the markers. Read `AGENT.md` before any sprint row.

<!-- product-brief-sync:begin -->
Self-hosted phone remote for coding agents with cost-aware routing (direct or pool).
Keywords: iris, remote, pwa, routing, acp, e2ee, litellm, pool, proteus, chrysaor
<!-- product-brief-sync:end -->

## Open work

### Local agent (This Computer)

Bot parity plan: [docs/specs/bot-parity-plan.md](docs/specs/bot-parity-plan.md). Feature gaps: [GAP_LIST.md](GAP_LIST.md) — **when any** `[P0]`**–**`[P3]` **row below is marked ✅ done, also mark the matching item ✅ in** `GAP_LIST.md`**.**

<!-- local-agent-lane:begin -->
- 🔲 [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md Waiting on the CPH2655 getting the Android 18 update (owner, 2026-12-20); the AVD needs AMD SVM in the BIOS.
- ✅ [AGENT][LOCAL] **#111** (done 2026-12-20: code chats and every bot thread now share `.chatNewLine`, an accent rule with a centered "NEW" pill; the bot divider had no CSS before. Live view gets it with #113.) Universal "New" line, Cursor style: a thin accent rule across the thread with a small right-aligned accent "New" pill (not plain white text), drawn above the first unread item. One shared helper (`chat-new-line.js` + one CSS class with tokens) used by code chats, Live view, chatbots, scheduled bots and news bots — scope: apps/phone/www/chat-new-line.js,apps/phone/www/css,apps/phone/www/bots-thread-html.js,apps/phone/www/chat-ui.js
- 🔲 [AGENT][LOCAL] **#112** Read status synced across phone, PWA and desktop through the PC host: host stores `lastReadAt` per thread (code chat, chatbot, scheduled bot, news bot) in `~/.iris/read-state.json`, a sealed `read_mark` message updates it, the host broadcasts `read_state` to every paired device, and the phone keeps localStorage only as an offline cache (last write wins by timestamp). Replaces `iris.botsLastSeen` — scope: packages/host/src/read-state.ts (new),packages/host/src/control.ts,packages/protocol/src,apps/phone/www/bots-tab.js,apps/phone/www/boot.js
- 🔲 [AGENT][LOCAL] **#113** Unread for coding chats: count assistant turns and live steps after `lastReadAt`, show the "New" line there when returning to the app (visibilitychange/resume), and mark read only once the line has been scrolled into view — scope: apps/phone/www/chat-ui.js,apps/phone/www/boot.js
- 🔲 [AGENT][LOCAL] **#114** "Jump to first unread" floating button: an up-arrow FAB mirroring the existing jump-to-bottom FAB (same size, tokens and placement, stacked above it) with a numeric badge of unread items; tapping scrolls to the New line; it hides when nothing is unread or the line is on screen. Code chat, Live view and all bot threads — scope: apps/phone/www/jump-unread.js (new),apps/phone/www/css,apps/phone/www/sw.js
- ✅ [AGENT][LOCAL] **#115** (done 2026-12-20: `run-time.js` + `run-time.test.ts`; bot replies show "5 min ago" / "Yesterday 8:02 PM" with the full date in the tooltip, "took 12 s" when the run reports a duration, and Today/Yesterday/date pills between days) Better time and date stamps on scheduled-bot and chatbot runs: relative time for recent runs ("5 min ago", "Yesterday 8:02 PM"), the full local date and time on tap or hover, the run duration, and a day separator ("Today", "Yesterday", "Mon, Dec 14") between runs on different days — scope: apps/phone/www/bots-thread-html.js,apps/phone/www/bots-tab-form.js
<!-- local-agent-lane:end -->

### Cloud agent (Cursor Cloud)

<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->

### Owner decisions and device checks

_None open._ Rows here are `🔲 [HUMAN]` (a decision from the owner) or `🔲 [ADB]` (the paired test phone).

### Backlog (OAuth and credentials)

Parked on purpose. Every row here needs OAuth or a credential store in Iris, and the owner isn't ready for that yet. Restore a row to `🔲` when its credential design is decided.

- ⏸ [AGENT][LOCAL] Google refresh-token flow for Gmail and Calendar: exchange a stored refresh token for a new access token before it expires (about 1 hour) and retry once on 401, so bot calls stop failing until the owner pastes a new token — scope: packages/host/src/connectors/google.ts,packages/host/src/connectors/config.ts
- ⏸ [AGENT][LOCAL] Slack connector for bots: read channels and DMs; post messages behind the approval card. Needs a Slack token — scope: packages/host/src/connectors/slack.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Outlook connector for bots over Microsoft Graph: read mail and calendar; drafts behind the approval card. Needs an Azure app and token — scope: packages/host/src/connectors/outlook.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Microsoft Teams connector for bots over Microsoft Graph: read chats and channels; post behind the approval card. Needs the same Azure app as Outlook — scope: packages/host/src/connectors/teams.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Google Drive connector for bots: search and read files and Docs/Sheets text. Needs the Drive scope on the Google OAuth client — scope: packages/host/src/connectors/google.ts,packages/host/src/connectors/tools.ts
- ⏸ [HUMAN] Google OAuth: create a Google Cloud OAuth client for Gmail, Calendar and Drive, sign in once, and add the refresh token to `~/.iris/connectors.json` (never paste it into chat or the repo). Blocks the Google refresh-token row — scope: none (owner action)
- ⏸ [HUMAN] Thunderbird sending: Thunderbird has no headless send path. Deciding whether bots may send through the account's SMTP settings (which needs the owner to store the SMTP password locally) is parked with the credential work — scope: none (owner decision)
- ⏸ [HUMAN] Tokens for Slack, Outlook/Teams (an Azure app), and Google Drive. Each service needs its own app or token, added to `~/.iris/connectors.json` by hand — scope: none (owner action; each connector row above needs its token first)

## Synced status

Auto-managed. Do not hand-edit inside the markers.

**Open PRs:**

<!-- open-prs-sync:begin -->
_No open Dependabot or Release Please PRs._
<!-- open-prs-sync:end -->

**Template gaps:**

<!-- template-gaps-sync:begin -->
Parent `1.13.2` → `1.13.2` (edwardlthompson/agent-project-bootstrap)

#### Golden Path features
<!-- template-gaps-sync:end -->

**UX & UI inventory:**

<!-- ux-inventory:begin -->
_No UX inventory items._
<!-- ux-inventory:end -->

## Notes

- **Feedback audit (2026-12-06):** inbox empty, no F-xxx rows. See gitignored `CODE_REVIEW.md`.
- **Cloud Mode (Pure API):** when the PC host is unreachable, the phone, PWA and desktop keep working through cloud/API paths. Default is always Local; Cloud and Auto need confirmation. Spec: [docs/features/cloud-mode.md](docs/features/cloud-mode.md), judgment calls in [that doc](docs/features/cloud-mode.md#judgment-calls-2026-12-12). Not in that doc: the bot monthly caps in `bot-multimodel.ts` still use UTC months, as a separate ledger left for a follow-up.
- **Image generator gaps (audit 2026-12-12):** no open rows. Rows 35 and 36 are archived.

## News Bot to-dos

_The open item is mirrored in the local agent lane above._

## Ongoing Maintenance

Not a checklist. Monday cron and Dependabot own hygiene. Product sprints are in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).

## Archive

Sprints 0–40, the 2026-12-03 and 2026-12-06 feedback rounds, and the Phone UI absorb are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (@ `d1c692b`). Product work order: [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).
