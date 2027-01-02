# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 3 · LOCAL 3 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 0 · **3 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md) · **Finished work:** [COMPLETED_TASKS.md](COMPLETED_TASKS.md) · **Inspiration registry:** [docs/INSPIRATION.md](docs/INSPIRATION.md) · **Product index:** [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md)

This file is the live board. Finished rows move to COMPLETED_TASKS.md.

## Board status (2027-01-01)

**Today (2027-01-01):** completed `8A` live PC-speaker → Android dictation test on `CPH2655` (fixed `voice.js` `addListener` crash + hardened `IrisLinkPlugin.java`), completed `FU-05` / `GAP-09` live CI shade alert (`Iris · CI passed on main` verified on `CPH2655` via `ci-watch-iris`), raised relentless-mode caps across `pool-runtime.ts`, `pipeline-postbody.ts`, `pipeline-prebody.ts`, `goal-loop.ts`, and `claude-turn.ts`, pushed `main` (`7b3fb37`), and archived all completed rows to [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

**Owner steps** (optional, parked):

1. Optional, parked (`6A` / `9A`): enable AMD SVM in the BIOS (or attach an Android 18 device) if you want the Android 18 Beta 2 smoke row; keep Blender (`icon-factory`), `BL-1`, `BL-2`, `BL-6`, `BL-7`, and Tauri `2.14.x` parked until wanted/released.

GitHub (read 2027-01-01): 1 open PR, [#86](https://github.com/edwardlthompson/iris/pull/86) (`chore(main): release 1.10.0`, approving/merging once re-run CI is green; PR [#89](https://github.com/edwardlthompson/iris/pull/89) and [#90](https://github.com/edwardlthompson/iris/pull/90) merged). Parked on purpose: the Backlog below (⏸). Hygiene is owned by the Monday cron and Dependabot.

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
- 🔲 [AGENT][LOCAL] [P3] Benchmark `llama.cpp` `b13842+` speculative-decoding thread-scheduling improvements on Iris's local `llamacpp` leg for lower decode latency and CPU overhead. ([source](https://github.com/ggml-org/llama.cpp/releases)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] Update `docs/THREAT_MODEL.md` to document the Anthropic/Sift metadata boundary (API/CLI unaffected; web/desktop titles and pre-filled URLs exposed) and verify Iris never embeds secrets, tokens, or sensitive prompt excerpts in thread/project/artifact titles or outbound web URLs. ([source](https://claude.com/)) — scope: docs/NEWS_INBOX.md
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

- ⏸ [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) Status: parked 2027-01-01 (`6A`). No Android 18 device is attached. The test phone (model CPH2655) runs Android 17 (API 37), and it passed the read-only check (`node scripts/android-smoke.mjs --model CPH2655`). The `android18-beta2` AVD cannot boot until AMD SVM is enabled in the BIOS (`VirtualizationFirmwareEnabled` is False). Owner: enable SVM, or attach an Android 18 device. Then run `node scripts/android-smoke.mjs --api 38 --apk <debug APK> --launch`. — scope: docs/NEWS_INBOX.md
- ⏸ [HUMAN] Provide Google Cloud OAuth client / refresh token in `~/.iris/connectors.json` (unblocks live smoke of `#134`, never paste into chat or repo; `BL-1`) — scope: none (owner action)
- ⏸ [HUMAN] Provide Slack token & SMTP password in `~/.iris/connectors.json` (unblocks live smoke of `#135`–`#136`; `BL-2`) — scope: none (owner action)
- ⏸ [AGENT][LOCAL] macOS desktop packaging, `caffeinate` power-inhibit, macOS Quick Capture hotkey & macOS notarization (`D-006`/`C-027`/`D-009`/`D-007` macOS, `BL-6`) — scope: apps/desktop/,packages/host/src/
- ⏸ [AGENT][LOCAL] iOS companion app (`D-011` iOS, `BL-7` — requires macOS/Xcode + \$99/yr Apple Developer) — scope: apps/phone/
- ⏸ Bump Tauri to `2.14.x` when crates.io lists it. Blocked: the newest `tauri` 2.x on crates.io is `2.13.1` (checked 2026-12-23). The removed runtime types are unused in Iris; see [docs/specs/tauri-2-14-bump-plan.md](docs/specs/tauri-2-14-bump-plan.md). — Label: [AGENT][LOCAL] · Priority: P2 · https://v2.tauri.app/release/tauri-runtime-wry/ Re-checked 2026-12-26: crates.io still lists 2.13.1 as the newest stable release. Re-checked 2027-01-01: the newest stable `tauri` on crates.io is still `2.13.1`; the newest version overall is `3.0.0-alpha.7`.

## Inspiration Parity Gaps (audited 2026-12-27 from `docs/INSPIRATION.md`)

_All 39 rows (`INSP-01`–`INSP-39`) completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._

## News Bot to-dos

_All News Bot to-dos (including 2026-12-28 items, LiteLLM floor `1.115.1`, and `docs/THREAT_MODEL.md` Anthropic/Sift audit) are completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._

## UX, Live View, Badges & Next-Step Bubble Plan (2026-12-28)

_All 16 rows (`UX-01`–`UX-14`, `UX-A1`–`UX-A2`, plus `OD-5`/`OD-6`) completed (`UI 388` / `iris-shell-v388`), verified on PWA, Windows desktop, OnePlus 13 and Galaxy Tab S7, and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). Full spec: ux-and-workflow-plan.md (a local file, not in this repo)._

## Real-Time Streaming Speech-to-Text (STT) Plan (2026-12-28)

_All 10 rows (`STT-01`–`STT-09`, `STT-A1`, plus `OD-4` Option B) completed and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). Warm `sherpa-onnx` v2.0.4 daemon running live on `127.0.0.1:8082` (`nemotron-3.5-asr-streaming-0.6b-160ms-int8-2026-06-11`, CPU, 0 MB VRAM, 16 word-by-word partials / 155 ms final settle)._

## Shared Bots, Guest Pairing & Chef Bot Plan (2027-01-01)

_All 8 rows (`CB-01`–`CB-08`) completed (`UI 410` / `iris-shell-v410`), verified on PWA, desktop and Android, and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._

## Synced status

Auto-managed. Do not hand-edit inside the markers.

**Open PRs:**

<!-- open-prs-sync:begin -->
- ⏸ [AGENT][LOCAL] Merge release [#86](https://github.com/edwardlthompson/iris/pull/86) (chore(main): release 1.10.0) Build pass (2027-01-01): Parked: the merge needs the owner's yes. Release PRs get no CI run, so read CI on main first. — scope: .
<!-- open-prs-sync:end -->

**Template gaps:**

<!-- template-gaps-sync:begin -->
Parent `1.13.2` → `1.13.2` (edwardlthompson/agent-project-bootstrap)

#### Golden Path features
- ⏸ [AGENT][LOCAL] Feature gap: [icon-factory — Photoreal icon factory](docs/features/icon-factory.md) Build pass (2027-01-01): Parked: Blender is not installed, and installing it needs the owner's permission. — scope: docs/features/icon-factory.md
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