# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 3 · LOCAL 3 · CLOUD 0 · AUTO 4 · HUMAN 0 · ADB 0 · **7 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md) · **Finished work:** [COMPLETED_TASKS.md](COMPLETED_TASKS.md) · **Product index:** [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md)

This file is the live board. Finished rows move to COMPLETED_TASKS.md.

## Board status (2026-12-20)

**1 open row:** the Android 18 Beta 2 smoke (blocked on device OTA / BIOS AMD SVM). All **41** promoted roadmap rows **`#117`–`#157`** finished, verified (`24/24` test files / `157/157` tests, `30/30` asset/version tests, `typecheck ok: 15`, `cargo check --offline`, Desktop `UI 323` & `UI 325`, Android `R52T10C5SEP` & `8bf09993`), and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). Release 1.3.0 shipped from PR #67 (`v1.3.0`). The next new row takes **#158**; earlier archive entries reuse 58–65, so check COMPLETED_TASKS.md before citing an old number.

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
- 🔲 [AGENT][LOCAL] [P1] Audit CI workflows for `pull_request_target` jobs that run unmerged fork-PR code (Miasma pattern); convert to `pull_request` + approval gates where found, and rotate any CI-readable secrets as a precaution. ([source](https://thehackernews.com/2026/12/attackers-run-malicious-code-in-gemini.html)) — scope: docs/NEWS_INBOX.md
<!-- local-agent-lane:end -->

### Cloud agent (Cursor Cloud)

<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->

### Owner decisions and device checks

_None open._ Rows here are `🔲 [HUMAN]` (a decision from the owner) or `🔲 [ADB]` (the paired test phone).

### Backlog (Parked by Owner Decision — `BL-1`, `BL-2`, `BL-6`, `BL-7`)

Parked on purpose per [docs/DECISIONS.md](docs/DECISIONS.md) (`BL-1`–`BL-8`). Outlook/Teams (`#154`), WhatsApp/Signal/iMessage (`#155`), Jira/Asana/Trello/Apple Mail (`#156`), and OSS Windows code signing (`#157`) were promoted to the active lane above.

- ⏸ [HUMAN] Provide Google Cloud OAuth client / refresh token in `~/.iris/connectors.json` (unblocks live smoke of `#134`, never paste into chat or repo; `BL-1`) — scope: none (owner action)
- ⏸ [HUMAN] Provide Slack token & SMTP password in `~/.iris/connectors.json` (unblocks live smoke of `#135`–`#136`; `BL-2`) — scope: none (owner action)
- ⏸ [AGENT][LOCAL] macOS desktop packaging, `caffeinate` power-inhibit, macOS Quick Capture hotkey & macOS notarization (`D-006`/`C-027`/`D-009`/`D-007` macOS, `BL-6`) — scope: apps/desktop/,packages/host/src/
- ⏸ [AGENT][LOCAL] iOS companion app (`D-011` iOS, `BL-7` — requires macOS/Xcode + \$99/yr Apple Developer) — scope: apps/phone/
- ⏸ [AGENT][LOCAL] Evaluate **Freefall** (FOSS voice + screen-control desktop agent, MCP stdio/HTTP, dry-run default, double-`Esc` kill switch) and **Opensky** (`saadkamal/opensky`, MIT cross-platform computer-use agent with Ollama/Whisper local mode) for optional integration into Iris as a one-stop AI hub (`BL-9`) — scope: packages/host/src/

## News Bot to-dos

_Finished News Bot items are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._

- [ ] Bump Tauri to `2.14.x` when crates.io lists it. Blocked: the newest `tauri` 2.x on crates.io is `2.13.1` (checked 2026-12-23). The removed runtime types are unused in Iris; see [docs/specs/tauri-2-14-bump-plan.md](docs/specs/tauri-2-14-bump-plan.md). — Label: [AGENT][LOCAL] · Priority: P2 · https://v2.tauri.app/release/tauri-runtime-wry/

## Synced status

Auto-managed. Do not hand-edit inside the markers.

**Open PRs:**

<!-- open-prs-sync:begin -->
- 🔲 [AUTO] Merge Dependabot [#79](https://github.com/edwardlthompson/iris/pull/79) (chore(deps): bump the github-actions group with 2 updates)
- 🔲 [AUTO] Merge Dependabot [#78](https://github.com/edwardlthompson/iris/pull/78) (chore(deps-dev): bump the web-dependencies group in /examples/web with 5 updates)
- 🔲 [AUTO] Merge Dependabot [#77](https://github.com/edwardlthompson/iris/pull/77) (chore(deps): bump the node-dependencies group in /examples/node with 4 updates)
- 🔲 [AUTO] Merge Dependabot [#76](https://github.com/edwardlthompson/iris/pull/76) (chore(deps): bump androidx.core:core-ktx from 1.19.1 to 1.20.0 in /examples/android in the android-dependencies group)
- 🔲 [AGENT][LOCAL] Merge release [#75](https://github.com/edwardlthompson/iris/pull/75) (chore(main): release 1.6.0) — scope: .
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

## Ongoing Maintenance

Not a checklist. Monday cron and Dependabot own hygiene. Product sprints are in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).

## Archive

Sprints 0–40, the 2026-12-03 and 2026-12-06 feedback rounds, and the Phone UI absorb are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (@ `d1c692b`). Product work order: [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).