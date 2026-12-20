# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 1 · LOCAL 1 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **1 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md) · **Finished work:** [COMPLETED_TASKS.md](COMPLETED_TASKS.md) · **Product index:** [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md)

This file is the live board. Finished rows move to COMPLETED_TASKS.md.

## Board status (2026-12-20)

**1 open row:** the Android 18 Beta 2 smoke, blocked until CPH2655 gets the Android 18 update or AMD SVM is enabled in BIOS for `android18-beta2.avd`. Rows #58–#116 are done and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). Release 1.3.0 shipped from PR #67 (`v1.3.0`). The next new row takes **#117**; earlier archive entries reuse 58–65, so check COMPLETED_TASKS.md before citing an old number.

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
- 🔲 [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md Blocked on device/BIOS (re-checked 2026-12-20): `8bf09993` (`CPH2655`) is still on Android 17 (API 37, `CP2A.260605.016`), `R52T10C5SEP` (`SM_T875`) is on Android 13 (API 33), and `VirtualizationFirmwareEnabled=False` prevents booting `android18-beta2.avd` until AMD SVM is enabled in BIOS.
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
