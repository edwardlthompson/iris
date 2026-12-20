# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 5 · LOCAL 5 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **5 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md)

This file is the live board. The product work order (sprints 0–21) is [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md). Finished work: [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

**Who:** `AGENT` code · `HUMAN` person · `ADB` device · `AUTO` CI/scripts
**Venue (AGENT only):** `[LOCAL]` This Computer · `[CLOUD]` Cursor Cloud
**State:** 🔲 open · ✅ done · ❌ blocked — reason · ⏸ backlog (parked until an OAuth or credential design exists; not counted as open)

Format: `🔲 [AGENT][LOCAL] Short task — scope: path/prefix`. Sequential `[AGENT]` first.
Each open row has a number, `**#N**`, so it can be called out in chat. Numbers run top to bottom; new rows take the next number.

## Smoke gate (hard stop)

After every `[AGENT]` row: `pnpm typecheck`, `pnpm lint`, and `pnpm test` must pass (Iris stack). Template gates: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto` when touching template paths.

### Product (do not drift)

> Auto-managed from `AGENT.md`. Do not hand-edit inside markers. Read `AGENT.md` before any sprint row.

<!-- product-brief-sync:begin -->
Self-hosted phone remote for coding agents with cost-aware routing (direct or pool).
Keywords: iris, remote, pwa, routing, acp, e2ee, litellm, pool, proteus, chrysaor
<!-- product-brief-sync:end -->

> Full product index is in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md) (§A3). Finished rows live in COMPLETED_TASKS.md.

> Sprints 21–40 are completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

## Feedback fixes (audit 2026-12-06)

Inbox empty (`feedback-inbox`: no `fixes` / `features` / `blocked` / `security_suspect`). No F-xxx rows this cycle. See gitignored `CODE_REVIEW.md`.

### Open PRs (synced)

> Auto-managed. Do not hand-edit rows inside the markers.

<!-- open-prs-sync:begin -->
_No open Dependabot or Release Please PRs._
<!-- open-prs-sync:end -->

### Template gaps (synced)

> Auto-managed. Do not hand-edit inside markers.

<!-- template-gaps-sync:begin -->
Parent `1.13.2` → `1.13.2` (edwardlthompson/agent-project-bootstrap)

#### Golden Path features
<!-- template-gaps-sync:end -->

### UX & UI inventory

<!-- ux-inventory:begin -->
_No UX inventory items._
<!-- ux-inventory:end -->

### Local agent (This Computer)

Standing queue for This Computer. Rows: `🔲 [AGENT][LOCAL] … — scope: path`. Finished rows move to [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (2026-12-04 cleanup).

Bot parity plan: [docs/specs/bot-parity-plan.md](docs/specs/bot-parity-plan.md). Feature gaps: [GAP_LIST.md](GAP_LIST.md) — **when any** `[P0]`**–**`[P3]` **row below is marked ✅ done, also mark the matching item ✅ in** `GAP_LIST.md`**.**

<!-- local-agent-lane:begin -->
- 🔲 [AGENT][LOCAL] [P2] If the Iris host is running Node 26, upgrade that runtime to 26.15.1 for CVE-2026-143945. CI pins 22.24.0 and 24.24.0 are not affected. ([source](https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] On Antigravity CLI 1.6.1 or newer, do not expect line-number prefixes in read_file output, pass the new cwd on ACP session load or resume, hide headless print sessions from the phone conversation list until they are resumed, and do not offer localhost links over Remote Control. ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.6.1)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] On Claude Code 2.1.353 or newer, read earlier_results from claude -p JSON output when background work starts another turn, instead of treating the latest object as the only answer. ([source](https://github.com/anthropics/claude-code/releases/tag/v2.1.353)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] On Codex 0.179.0 or newer, ask for a fresh approval when a sandboxed command is retried outside the sandbox, and do not treat a symlink path as a way around a read-only sandbox. ([source](https://github.com/openai/codex/releases/tag/rust-v0.179.0)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md
<!-- local-agent-lane:end -->

### Cloud Mode (Pure API)

When the PC host is unreachable, the phone, PWA and desktop keep working through cloud/API paths. Default is always Local. Cloud and Auto are explicit choices that need confirmation. Spec: [docs/features/cloud-mode.md](docs/features/cloud-mode.md).

- **Judgment calls (2026-12-12):** recorded in [docs/features/cloud-mode.md](docs/features/cloud-mode.md#judgment-calls-2026-12-12). Not in that doc: the bot monthly caps in `bot-multimodel.ts` still use UTC months, as a separate ledger left for a follow-up.

### Image generator gaps (audit 2026-12-12)

Gap list from reading the Iris image generator against top image generators (Midjourney, Firefly, Leonardo, Ideogram, ChatGPT). Priority order, highest first. Rows 35 and 36 (Studio controls the host ignored) are done and archived in COMPLETED_TASKS.md.

_No open image gap rows._

### Owner decisions and device checks

Rows: `🔲 [HUMAN]` needs a decision from the owner. `🔲 [ADB]` needs the paired test phone, addressed with `adb -s <serial>`. Finished rows live in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

### Backlog (OAuth and credentials)

Parked on purpose. Every row here needs OAuth or a credential store in Iris, and the owner isn't ready for that yet. Rows use `⏸`, so the tally does not count them as open. Restore a row to `🔲` when its credential design is decided.

- ⏸ [AGENT][LOCAL] Google refresh-token flow for Gmail and Calendar: exchange a stored refresh token for a new access token before it expires (about 1 hour) and retry once on 401, so bot calls stop failing until the owner pastes a new token — scope: packages/host/src/connectors/google.ts,packages/host/src/connectors/config.ts
- ⏸ [AGENT][LOCAL] Slack connector for bots: read channels and DMs; post messages behind the approval card. Needs a Slack token — scope: packages/host/src/connectors/slack.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Outlook connector for bots over Microsoft Graph: read mail and calendar; drafts behind the approval card. Needs an Azure app and token — scope: packages/host/src/connectors/outlook.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Microsoft Teams connector for bots over Microsoft Graph: read chats and channels; post behind the approval card. Needs the same Azure app as Outlook — scope: packages/host/src/connectors/teams.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Google Drive connector for bots: search and read files and Docs/Sheets text. Needs the Drive scope on the Google OAuth client — scope: packages/host/src/connectors/google.ts,packages/host/src/connectors/tools.ts
- ⏸ [HUMAN] Google OAuth: create a Google Cloud OAuth client for Gmail, Calendar and Drive, sign in once, and add the refresh token to `~/.iris/connectors.json` (never paste it into chat or the repo). Blocks the Google refresh-token row — scope: none (owner action)
- ⏸ [HUMAN] Thunderbird sending: Thunderbird has no headless send path. Deciding whether bots may send through the account's SMTP settings (which needs the owner to store the SMTP password locally) is parked with the credential work — scope: none (owner decision)
- ⏸ [HUMAN] Tokens for Slack, Outlook/Teams (an Azure app), and Google Drive. Each service needs its own app or token, added to `~/.iris/connectors.json` by hand — scope: none (owner action; each connector row above needs its token first)

### Cloud agent (Cursor Cloud)

Standing queue for Cursor Cloud. Rows: `🔲 [AGENT][CLOUD] … — scope: path`.

<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->

---

## Board status (2026-12-20)

**Open rows: none.** Every row from #58 to #110 is done and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (2026-12-20 cleanup). Release 1.2.0 shipped from PR #65 (`v1.2.0`). The next new row takes **#111**; earlier archive entries reuse the numbers 58–65, so check COMPLETED_TASKS.md before citing an old number.

Parked on purpose: the Backlog (OAuth and credentials) above, marked ⏸. Hygiene is owned by the Monday cron and Dependabot.

<!-- open-items-sync:begin -->
## Open items (GitHub sync 2026-12-20)

Source: `edwardlthompson/iris`, read live with `gh` on 2026-12-20 after the merge into main. Counts: **0** issues · **0** PRs · **0** open Dependabot alerts. Finished rows are marked ✅ in place.

Legend: 🔲 todo · ✅ done · ❌ blocked. `[AGENT][LOCAL]` = the agent can fix it in this repo. `[HUMAN]` = needs your decision, a merge, or a GitHub setting.

### Open GitHub issues

_None open._

### Open pull requests

- ✅ PR #53, #54, #57 and #65 (release 1.2.0) were merged into main on 2026-12-20. PR #58 was closed, superseded by #65.

### Open Dependabot alerts

- ✅ `unzipper` (high) is fixed: `pnpm-lock.yaml` on main pins 0.12.5. No Dependabot alerts are open.

<!-- open-items-sync:end -->


## News Bot to-dos
- [x] If the Iris host is running Node 26, upgrade that runtime to 26.15.1 for CVE-2026-143945. CI pins 22.24.0 and 24.24.0 are not affected. — Label: [HUMAN] · Priority: P2 · https://nodejs.org/en/blog/vulnerability/december-2026-json-parse-vulnerability
- [x] On Antigravity CLI 1.6.1 or newer, do not expect line-number prefixes in read_file output, pass the new cwd on ACP session load or resume, hide headless print sessions from the phone conversation list until they are resumed, and do not offer localhost links over Remote Control. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/google-antigravity/antigravity-cli/releases/tag/1.6.1
- [x] On Claude Code 2.1.353 or newer, read earlier_results from claude -p JSON output when background work starts another turn, instead of treating the latest object as the only answer. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/anthropics/claude-code/releases/tag/v2.1.353
- [x] On Codex 0.179.0 or newer, ask for a fresh approval when a sandboxed command is retried outside the sandbox, and do not treat a symlink path as a way around a read-only sandbox. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/openai/codex/releases/tag/rust-v0.179.0
- [ ] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. — Label: [AGENT][LOCAL] · Priority: P2 · https://developer.android.com/about/versions/18/release-notes — 2026-12-20 static check clean (targetSdk 36; APK install intent grants its URI explicitly; no MessageQueue internals). Device smoke still needs an API 38 device, or AMD SVM enabled in this PC's BIOS so the downloaded `android18-beta2` AVD can boot (no hypervisor is present). 1.3.0 smoked clean on the newest attached phone (CPH2655, Android 17, API 37): foreground link service stays up in the background at about 100 MB PSS, no crashes.
## Ongoing Maintenance

Not a checklist. Monday cron and Dependabot own hygiene. Product sprints are in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).

## Archive

Sprints 0–20 and Phone UI absorb: see [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (@ `d1c692b`).

**Archived Sprints**

| Sprint                                | Complete   | COMPLETED_TASKS.md |
| ------------------------------------- | ---------- | ------------------ |
| Feedback audit (empty inbox) + usage/Stop/parity | 2026-12-06 | yes     |
| Feedback fixes & feature plan         | 2026-12-03 | yes                |
| 21 — Antigravity live                 | 2026-12-01 | yes                |
| 22 — Live view and composer           | 2026-11-30 | yes                |
| 23 — Settings, desktop and screen     | 2026-11-30 | yes                |
| 24 — Android device feel              | 2026-11-30 | yes                |
| 25 — Secure the control plane         | 2026-11-30 | yes                |
| 26 — Off-LAN remote access            | 2026-12-01 | yes                |
| 27 — Prompt shaping and usage         | 2026-12-01 | yes                |
| 28 — Commands, release and ladder     | 2026-12-01 | yes                |
| 29 — README                           | 2026-12-01 | yes                |
| 30 — Fix now: privacy, bugs and build | 2026-12-01 | yes                |
| 35 — Composer buttons and dial spacing| 2026-12-01 | yes                |
| 36 — Settings and usage sheets        | 2026-12-01 | yes                |
| 37 — Model ladder: axes, colour and access | 2026-12-01 | yes           |
| 38 — Slash preview and command glossary | 2026-12-01 | yes               |
| 39 — README refresh                   | 2026-12-01 | yes                |
| 40 — Device checks for Sprints 34–39  | 2026-12-01 | yes                |
Product work order: [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).
