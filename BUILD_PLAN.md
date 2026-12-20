# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 2 · LOCAL 2 · CLOUD 0 · AUTO 0 · HUMAN 4 · ADB 0 · **6 open**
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
Not merged in this run: the run was told not to merge Dependabot PRs, so #1 to #3 stay open for the owner to merge.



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
- ❌ [AGENT][LOCAL] **#6** Connect Continuum Calendar for bots: blocked on Continuum repo live `.ics` export (Iris live ICS reader & calendar trigger are ready). — scope: packages/host/src/connectors/ics.ts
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


<!-- open-items-sync:begin -->
## Open items (GitHub sync 2026-12-16)

Source: `edwardlthompson/iris` open issues, open PRs and open Dependabot alerts, read live with `gh api`. Counts: **0** issues · **4** PRs · **1** Dependabot alerts. Re-running the sync replaces this block. Finished rows move to `COMPLETED_TASKS.md`.

Legend: 🔲 todo · ✅ done · ❌ blocked. `[AGENT][LOCAL]` = the agent can fix it in this repo. `[HUMAN]` = needs your decision, a merge, or a GitHub setting.

### Open GitHub issues

_None open._

### Open pull requests

- 🔲 [HUMAN] Review, then merge or close PR #58 (`release-please--branches--main`): chore(main): release 1.2.0 — scope: PR #58
- 🔲 [HUMAN] Review, then merge or close PR #57 (`chore/benchmarks-refresh`): chore(benchmarks): refresh CursorBench — scope: PR #57
- 🔲 [HUMAN] Review, then merge or close PR #54 (`fix/android-ci-maven-429`): fix(ci): cache Gradle and retry Android builds once on rate limits — scope: PR #54
- 🔲 [HUMAN] Review, then merge or close PR #53 (`chore/ladder-snapshot-daily`): chore(benchmarks): refresh the ladder snapshot — scope: PR #53

### Open Dependabot alerts

- 🔲 [AGENT][LOCAL] Clear 1 Dependabot alert(s) for `unzipper` (worst high) in `pnpm-lock.yaml` — scope: .

<!-- open-items-sync:end -->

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


## News Bot to-dos

- [x] Audit `apps/desktop/src-tauri/Cargo.lock` against `RUSTSEC-2026-0649` / `0650` / `0659` (`serde_json`) and update the lockfile to a patched `serde_json` release if affected. — Label: [AGENT][LOCAL] · Priority: P1 · https://rustsec.org/advisories/ (done 2026-12-14)
- [x] Ensure LiteLLM install/upgrade hints and packaging scripts use `litellm[proxy]` (not bare `litellm`) for `>=1.113.3` so startup does not fail on missing `meteorjson`, and evaluate raising `LITELLM_MIN_VERSION` from `1.112.2` to `1.113.3` for the spend-backlog fix. — Label: [AGENT][LOCAL] · Priority: P2 · https://docs.litellm.ai/release_notes (done 2026-12-14)
- [x] Bump the `astral-sh/setup-uv` pin in `.github/workflows/ci.yml` from `0.13.10` to `0.13.15` for tar hard-link extraction hardening (0.13.14) and scoped `--allow-insecure-host` (0.13.15). — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/astral-sh/uv/releases/tag/0.13.15 (done 2026-12-14)
- [x] Add `zotero-mcp-server` (`0.18.1`/`0.18.2`, `MAL-2026-21771`) to the MCP denylist guidance and document `LM Studio >= 0.4.16` in `docs/LOCAL_MODELS.md` for `CVE-2026-133995` (CVSS 9.8 MCP schema RCE). — Label: [AGENT][LOCAL] · Priority: P2 · https://nvd.nist.gov/vuln/detail/CVE-2026-133995 (done 2026-12-14)
- [x] Evaluate pnpm 13 Alpha migration path: test `pnpm install` with `--package-manager pnpm@13.0.0-alpha.0` on a worktree, measure lockfile diff, and document breaking changes for the monorepo. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v13.0.0-alpha.0 (evaluated 2026-12-15: `pnpm@13.0.0-alpha.0` requires `node >=18`; keeping `pnpm@12.29.0` until GA per `docs/DECISIONS.md`)
- [x] Raise LiteLLM floor from 1.113.3 to 1.113.4 if spend-ledger thread fix improves Iris's cost-tracking accuracy under retry backlogs. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/BerriAI/litellm/releases/tag/v1.113.4 (done 2026-12-15: `LITELLM_MIN_VERSION = "1.113.4"` in `packages/pool/src/litellm.ts`)
- [x] Pin Tauri to `2.13.1` in `apps/desktop/src-tauri/Cargo.toml` and rebuild to pick up the MSI registry fix and glib chain update. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.1 (blocked 2026-12-14: `tauri-plugin-notification 2.8.1` pins `tauri-utils ~2.10.2`, conflicts with `tauri 2.13.1` which needs `~2.11.1`. Will unblock when plugins ship a compat release.)
- [ ] Study Obsidian 1.16's Markdown Gamepad and native mobile UX patterns for potential Iris knowledge-base or agent-note features. — Label: [HUMAN] · Priority: P3 · https://obsidian.md/changelog/
- [ ] Track Google Messages Web RCS group controls and @mentions for parity planning in `Google-Messages-For-Desktop`. — Label: [AGENT][LOCAL] · Priority: P3 · https://www.androidauthority.com/google-messages-web-new-ui-rcs-group-controls-3742511/ (external repo: `Google-Messages-For-Desktop`)
- [ ] Evaluate Thunderbird 162's Microsoft Graph / delegated mailbox support for `prism-mail` enterprise connector planning. — Label: [HUMAN] · Priority: P3 · https://www.thunderbird.net/en-US/thunderbird/162.0/releasenotes/
- [ ] Plan Android 18 lock-screen shortcut expansion and Camera1 turndown impact for `QRaft` and `Lineage Lens`. — Label: [AGENT][LOCAL] · Priority: P3 · https://developer.android.com/about/versions/18/release-notes (external repos: `QRaft` / `Lineage Lens`)
- [x] Upgrade Node.js runtime and CI images to 26.15.0 / 24.24.0 / 22.24.0 (Dec 9 security release, incl. CVE-2026-143941 HTTP/2 UAF) — Label: [AGENT][LOCAL] · Priority: P1 · https://nodejs.org/blog/vulnerability/december-2026-security-releases (done 2026-12-15: all Iris CI workflows pin `24.24.0` / `22.24.0`)

## Frontier Rung & Specialty Routing

- [x] Keep every Pareto-optimal model on the frontier as its own rung (`frontierRungs(..., { collapse: false, includeFree: true })` so 10 frontier models = 10 rungs, including $0 local models at Rung 0). — Label: [AGENT][LOCAL] · Priority: P1
- [x] Add continuous `0–100` prompt complexity scoring (`computePromptComplexity` + `complexityIndex`) so trivial tasks route to the lowest/cheapest rungs and every frontier rung is addressable. — Label: [AGENT][LOCAL] · Priority: P1
- [x] Wire `aa_tau2` into `aa_agentic` specialty routing and maintain per-specialty Pareto frontiers across all 8 AA categories. — Label: [AGENT][LOCAL] · Priority: P2
- [x] Support speculative cheap-start + fast mid-turn escalation (`StuckLoopTracker`) when lower rungs hit errors. — Label: [AGENT][LOCAL] · Priority: P2
- [x] Add empirical pass-rate feedback adjustment (`complexityBiasForModel` in `self-bench.ts`) to nudge complexity based on observed model reliability. — Label: [AGENT][LOCAL] · Priority: P2
