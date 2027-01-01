# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 7 · LOCAL 7 · CLOUD 0 · AUTO 1 · HUMAN 0 · ADB 0 · **8 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md) · **Finished work:** [COMPLETED_TASKS.md](COMPLETED_TASKS.md) · **Inspiration registry:** [docs/INSPIRATION.md](docs/INSPIRATION.md) · **Product index:** [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md)

This file is the live board. Finished rows move to COMPLETED_TASKS.md.

## Board status (2026-12-27)

**Today (2026-12-27):** completed and archived all 39 **Inspiration Parity Gaps** (`INSP-01`–`INSP-39`, `UI 383` / `iris-shell-v383`) into [COMPLETED_TASKS.md](COMPLETED_TASKS.md), alongside `ECC-01`–`ECC-07`, `S90-01`–`S90-15`, `S91-01`–`S91-07`, `S92-01`–`S92-11`, `S93-01`–`S93-05` & `S93-07`–`S93-14`, Argus CLI timeout/cancellation fix (`99172c5`), manual `legOrder` bot routing (`cdf7ed4`), cross-bot read-only feed awareness (`feed-context.ts`), `S90-H1`/`S92-H1` (`OD-1`/`OD-2`), `S90-A1`, `S90-A2`, and `S92-A1`–`S92-A3`. Only the 2 externally blocked rows remain on the live board below (Android 18 Beta 2 device/BIOS and `S93-06` `ArmorerLabs/Armorer-Gauntlet` HTTP 404).

**Prior (2026-12-26):** archived as done: #172, #174, #177, #186 (superseded), #187–#196, `S87-01`–`S87-22`, `S87-H1`/`H2`, and `S87-A1`–`A4` (see [COMPLETED_TASKS.md](COMPLETED_TASKS.md)). `#117`–`#157`, `#158`–`#163` are also archived. Owner confirmed `BL-1` (Google Cloud OAuth), `BL-2` (Slack/SMTP), and `#197` stay paused in Backlog.

GitHub (read 2026-12-20): 0 issues · 0 open PRs · 0 Dependabot alerts. Parked on purpose: the Backlog below (⏸). Hygiene is owned by the Monday cron and Dependabot.

## How to read this board

| Mark | Meaning |
| ---- | ------- |
| 🔲 · ✅ · ❌ | open · done · blocked (with a reason) |
| ⏸ | parked by the owner, or until an OAuth, credential or hardware prerequisite exists; not counted as open |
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
- 🔲 [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md
- ❌ [AGENT][LOCAL] **S93-06** (brief S92-06) "Ready for instructions" push state — stopped: `ArmorerLabs/Armorer-Gauntlet` HTTP 404 / licence unreadable — scope: none
- 🔲 [AGENT][LOCAL] [P2] Re-verify whether `pnpm permissions check` ships in `pnpm@12.31.0` against the official changelog. If it does, add it to CI, and correct the 2026-12-28 note. ([source](https://newreleases.io/project/npm/pnpm/release/12.31.0)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] Evaluate bumping `LITELLM_MIN_VERSION` from `1.115.1` to `1.116.0` (29 December 2026: Claude on Google Cloud provider with failover, thinking-block tool-call fix, PgBouncer passwordless collector fix). ([source](https://github.com/BerriAI/litellm/releases/tag/v1.116.0)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P3] Benchmark `llama.cpp` `b13842+` speculative-decoding thread-scheduling improvements on Iris's local `llamacpp` leg for lower decode latency and CPU overhead. ([source](https://github.com/ggml-org/llama.cpp/releases)) — scope: docs/NEWS_INBOX.md
<!-- local-agent-lane:end -->

### Cloud agent (Cursor Cloud)

<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->

### Owner decisions and device checks

Rows here are `🔲 [HUMAN]` (a decision from the owner) or `🔲 [ADB]` (the paired test phone).

_None prior. The restart approval in #191 covers repeat host restarts. #186 is superseded and archived._

_None open._

### Backlog (paused rows, grouped 2026-12-26 — `BL-1`, `BL-2`, `BL-6`, `BL-7`)

Parked on purpose per [docs/DECISIONS.md](docs/DECISIONS.md) (`BL-1`–`BL-8`). Outlook/Teams (`#154`), WhatsApp/Signal/iMessage (`#155`), Jira/Asana/Trello/Apple Mail (`#156`), and OSS Windows code signing (`#157`) were promoted to the active lane above.

- ⏸ [HUMAN] Provide Google Cloud OAuth client / refresh token in `~/.iris/connectors.json` (unblocks live smoke of `#134`, never paste into chat or repo; `BL-1`) — scope: none (owner action)
- ⏸ [HUMAN] Provide Slack token & SMTP password in `~/.iris/connectors.json` (unblocks live smoke of `#135`–`#136`; `BL-2`) — scope: none (owner action)
- ⏸ [AGENT][LOCAL] macOS desktop packaging, `caffeinate` power-inhibit, macOS Quick Capture hotkey & macOS notarization (`D-006`/`C-027`/`D-009`/`D-007` macOS, `BL-6`) — scope: apps/desktop/,packages/host/src/
- ⏸ [AGENT][LOCAL] iOS companion app (`D-011` iOS, `BL-7` — requires macOS/Xcode + \$99/yr Apple Developer) — scope: apps/phone/
- ⏸ [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md Blocked on device/BIOS (re-checked 2026-12-20): `<phone-serial>` (`CPH2655`) is still on Android 17 (API 37, `CP2A.260605.016`), `<tablet-serial>` (`SM_T875`) is on Android 13 (API 33), and `VirtualizationFirmwareEnabled=False` prevents booting `android18-beta2.avd` until AMD SVM is enabled in BIOS. Paused 2026-12-26: needs a device or emulator that runs Android 18. The attached phones run Android 17 (`<phone-serial>`) and Android 13 (`<tablet-serial>`), and the Android 18 AVD does not boot until AMD SVM is enabled in the BIOS, which is an owner change.
- ⏸ Bump Tauri to `2.14.x` when crates.io lists it. Blocked: the newest `tauri` 2.x on crates.io is `2.13.1` (checked 2026-12-23). The removed runtime types are unused in Iris; see [docs/specs/tauri-2-14-bump-plan.md](docs/specs/tauri-2-14-bump-plan.md). — Label: [AGENT][LOCAL] · Priority: P2 · https://v2.tauri.app/release/tauri-runtime-wry/ Re-checked 2026-12-26: crates.io still lists 2.13.1 as the newest stable release.
- ⏸ [AGENT][LOCAL] [P2] **#197** Muse Glimmer 1.5 install by GGUF import. Ollama cannot pull its build by tag (the 15.7 GB Q4_K file in meta-models/Muse-Glimmer-1.5-30B-GGUF is not a valid tag), so the only route is downloading that file and importing it into Ollama from the local file. That keeps about 15.7 GB on disk. Paused 2026-12-26 (confirmed by owner): skip / leave paused to save 15.7 GB disk; the owner's download approval covers test files that are deleted afterwards. — scope: packages/host/src/local-llm-install.ts, apps/phone/www/legs-list-model.js

## Inspiration Parity Gaps (audited 2026-12-27 from `docs/INSPIRATION.md`)

_All 39 rows (`INSP-01`–`INSP-39`) completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._

## News Bot to-dos

_Finished News Bot items are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._

_All 2026-12-28 News Bot to-dos completed and decided (see [COMPLETED_TASKS.md](COMPLETED_TASKS.md))._

- [ ] Evaluate bumping `LITELLM_MIN_VERSION` from `1.115.1` to `1.116.0` (29 December 2026: Claude on Google Cloud provider with failover, thinking-block tool-call fix, PgBouncer passwordless collector fix). — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/BerriAI/litellm/releases/tag/v1.116.0
- [ ] Benchmark `llama.cpp` `b13842+` speculative-decoding thread-scheduling improvements on Iris's local `llamacpp` leg for lower decode latency and CPU overhead. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/ggml-org/llama.cpp/releases

## UX, Live View, Badges & Next-Step Bubble Plan (2026-12-28)

_All 16 rows (`UX-01`–`UX-14`, `UX-A1`–`UX-A2`, plus `OD-5`/`OD-6`) completed (`UI 388` / `iris-shell-v388`), verified on PWA, Windows desktop, OnePlus 13 and Galaxy Tab S7, and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). Full spec: ux-and-workflow-plan.md (a local file, not in this repo)._

## Real-Time Streaming Speech-to-Text (STT) Plan (2026-12-28)

_All 10 rows (`STT-01`–`STT-09`, `STT-A1`, plus `OD-4` Option B) completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). Warm `sherpa-onnx` v2.0.4 daemon running live on `127.0.0.1:8082` (`nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11`, CPU, 0 MB VRAM, 16 word-by-word partials / 155 ms final settle)._


## Synced status

Auto-managed. Do not hand-edit inside the markers.

**Open PRs:**

<!-- open-prs-sync:begin -->
- 🔲 [AUTO] Merge Dependabot [#89](https://github.com/edwardlthompson/iris/pull/89) (chore(deps): bump amannn/action-semantic-pull-request from 6.1.4 to 6.1.5 in the github-actions group)
- 🔲 [AGENT][LOCAL] Merge release [#86](https://github.com/edwardlthompson/iris/pull/86) (chore(main): release 1.10.0) — scope: .
<!-- open-prs-sync:end -->

**Template gaps:**

<!-- template-gaps-sync:begin -->
Parent `1.13.2` → `1.13.2` (edwardlthompson/agent-project-bootstrap)

#### Golden Path features
- 🔲 [AGENT][LOCAL] Feature gap: [icon-factory — Photoreal icon factory](docs/features/icon-factory.md) — scope: docs/features/icon-factory.md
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