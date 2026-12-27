# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 2 · LOCAL 2 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 1 · **3 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md) · **Finished work:** [COMPLETED_TASKS.md](COMPLETED_TASKS.md) · **Product index:** [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md)

This file is the live board. Finished rows move to COMPLETED_TASKS.md.

## Board status (2026-12-26)

**Today (2026-12-26):** archived as done: #172, #174 (re-verified on OnePlus `8bf09993`: `9 funded of 11 rungs`, Antigravity `AA 54%` ranked #4 ahead of Venice #5), #177, #186 (superseded), #187, #188, #189, #190, #191, #192, #193, #194 (`UI 369` signed APK installed and verified on both `8bf09993` and `R52T10C5SEP`), #195, #196, `S87-01`–`S87-22` (merged to `main` from `sprint/87-ledger`, `sprint/88-feed`, `sprint/89-openui`), `S87-H1`, `S87-H2`, and pre-merge checks `S87-A1`, `S87-A2`, `S87-A3`, `S87-A4` (see [COMPLETED_TASKS.md](COMPLETED_TASKS.md)). Owner confirmed #197 stays paused (skip, save 15.7 GB disk). All active lanes are empty (`0 open`).

**Paused (⏸, 2026-12-25, at the owner's request):** the Android 18 Beta 2 smoke, blocked on device OTA / BIOS AMD SVM; the owner thinks it duplicates another row. All **41** promoted roadmap rows **`#117`–`#157`** finished, verified (`24/24` test files / `157/157` tests, `30/30` asset/version tests, `typecheck ok: 15`, `cargo check --offline`, Desktop `UI 323` & `UI 325`, Android `R52T10C5SEP` & `8bf09993`), and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). Release 1.3.0 shipped from PR #67 (`v1.3.0`). Rows **#158–#161** (the four open Iris problems from the run monitoring) were finished on 2026-12-25 and archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md). **#162** (the Legs sheet as one list) is checked in the browser pane (UI 352); the desktop app that embeds that UI was swapped in at 17:42 and is connected to the host; the Android app was rebuilt and checked on both phones on 2026-12-25, so it is archived; **#163** (the CI audit for fork-PR triggers) finished 2026-12-25 and is archived; the next new row takes **#186**; earlier archive entries reuse 58–65, so check COMPLETED_TASKS.md before citing an old number.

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
- ✅ [AGENT][LOCAL] **S90-01** Source id, vendor derivation and default order (pure) — depends: none · scope: packages/host/src/route-source.ts, packages/host/src/route-source.test.ts
- ✅ [AGENT][LOCAL] **S90-02** `legOrder` in prefs, fail-closed, with reset — depends: S90-01 · scope: packages/host/src/prefs.ts, packages/host/src/prefs.test.ts
- ✅ [AGENT][LOCAL] **S90-03** Router: order candidates by source, keep the tier ceiling — depends: S90-02 · scope: packages/host/src/route-prompt.ts, packages/host/src/route-source-order.test.ts
- ✅ [AGENT][LOCAL] **S90-04** Skip an exhausted source without ending the walk — depends: S90-03 · scope: packages/host/src/route-prompt.ts, packages/host/src/route-source-order.test.ts
- ✅ [AGENT][LOCAL] **S90-05** `snapTier` and `shiftRung` keep source order — depends: S90-04 · scope: packages/host/src/tier-shift.ts, packages/host/src/tier-shift.test.ts
- ✅ [AGENT][LOCAL] **S90-06** Route reason names the source and the fall-through — depends: S90-05 · scope: packages/host/src/route-prompt.ts, packages/host/src/route-note.ts, packages/host/src/route-source-order.test.ts
- ✅ [AGENT][LOCAL] **S90-07** Routing menu: the order list, arrows first — depends: S90-06 · scope: apps/phone/www/tools-ui.js, apps/phone/www/routing-source-order-model.js, apps/phone/src/routing-order-menu.test.ts
- ✅ [AGENT][LOCAL] **S90-08** Routing menu: first choice per enabled tier — depends: S90-07 · scope: apps/phone/www/tools-ui.js, apps/phone/www/routing-source-order-model.js, apps/phone/src/routing-order-menu.test.ts
- ✅ [AGENT][LOCAL] **S90-09** Routing menu: drag, with repaint suppressed while dragging — depends: S90-08 · scope: apps/phone/www/tools-ui.js, apps/phone/www/ladder-plan-view.js, apps/phone/src/routing-order-menu.test.ts
- ✅ [AGENT][LOCAL] **S90-10** Ladder page: "My order" list mode — depends: S90-09 · scope: apps/phone/www/ladder-plan-model.js, apps/phone/www/ladder-plan-view.js, apps/phone/www/ladder-routing-chart.js
- ✅ [AGENT][LOCAL] **S90-11** Correct the four "not an order" strings — depends: S90-10 · scope: apps/phone/www/ladder-plan-model.js, apps/phone/www/ladder-plan-view.js, apps/phone/www/ladder-routing-chart.js
- ✅ [AGENT][LOCAL] **S90-12** PNG export follows the order — depends: S90-11 · scope: apps/phone/www/ladder-routing-chart.js, apps/phone/www/ladder-plan-view.js
- ✅ [AGENT][LOCAL] **S90-13** Empty, single-source and all-exhausted states — depends: S90-12 · scope: apps/phone/www/routing-source-order-model.js, apps/phone/www/tools-ui.js, apps/phone/www/ladder-plan-view.js
- ✅ [AGENT][LOCAL] **S90-14** Accessibility pass on the order list — depends: S90-13 · scope: apps/phone/www/tools-ui.js, apps/phone/src/routing-order-menu.test.ts
- ✅ [AGENT][LOCAL] **S90-15** Docs, CHANGELOG, version — depends: S90-14 · scope: docs/features/routing-source-order.md, README.md, CHANGELOG.md, apps/phone/www/app-version.js, apps/phone/www/sw.js
- ✅ [AGENT][LOCAL] **S91-01** Hide unconnected legs in the Routing source sorting menu (keep saved `legOrder` intact for reconnects) — depends: S90-15 · scope: apps/phone/www/routing-source-order-model.js, apps/phone/www/tools-ui.js, apps/phone/www/boot.js, apps/phone/src/routing-order-menu.test.ts
- ✅ [AGENT][LOCAL] **S91-02** Audit Antigravity/Anthropic model catalog & AA pricing for Helium, Hydrogen, Flash, GPT-OSS 120B, and Haiku; added live `agy models` entries `ag:gemini-helium` (unpriced, `balanced` after fixing `\b` word boundary in `aa-tier.ts` so `ge[mini]` no longer matches `mini`) and `ag:gemini-4-hydrogen` (AA `46.2`, `$7.50/M`, `expensive`). Noted `agy models` no longer lists `gpt-oss-120b` or `gemini-3.8-flash` — depends: S91-01 · scope: packages/host/src/model-ladder.ts, packages/host/src/cli-leg-specs.ts, packages/host/src/aa-tier.ts
- ✅ [AGENT][LOCAL] **S91-03** Routing menu restructure: `Spending` heading, keep `Auto` + `Manual` only (remove static `Savings`/`Balanced`/`Expensive`), nest `Tiers Auto may use` under `Auto`, and add `Source order` `Auto` toggle (`legOrderAuto` in prefs/host/phone) that grays out and disables source sorting below when on — depends: S91-02 · scope: packages/host/src/prefs.ts, packages/host/src/control.ts, apps/phone/www/routing-source-order-model.js, apps/phone/www/tools-ui.js, apps/phone/www/boot.js, apps/phone/src/routing-menu.test.ts, apps/phone/src/shell-chrome.test.ts
- ✅ [AGENT][LOCAL] **S91-04** Harden exhaustion/cooldown fallback & automatic recovery back to top source (fix non-frontier `picked` metadata in `route-prompt.ts` and test token exhaustion, time-hold cooldown, and hold-expiry recovery) — depends: S91-03 · scope: packages/host/src/route-prompt.ts, packages/host/src/route-source-order.test.ts
- ✅ [AGENT][LOCAL] **S91-05** Add `Source order` (`Ladder`) sort option to bottom usage dials and usage sheet following the user's source ladder — depends: S91-04 · scope: apps/phone/www/list-sort.js, apps/phone/www/tools-ui.js, apps/phone/www/boot.js, apps/phone/src/list-sort.test.ts
- ✅ [AGENT][LOCAL] **S91-06** Mobile portrait tab titles as emojis (`💻` Code, `📁` Files, `🤖` Bots, `🖼️` Media, `🎵` Audio, `🔔` Feed) with `aria-label`/`title` preserved and text kept in landscape/desktop — depends: S91-05 · scope: apps/phone/www/index.html, apps/phone/www/css/remote-a.css, apps/phone/src/shell-chrome.test.ts
- ✅ [AGENT][LOCAL] **S91-07** Tests, Prettier/typecheck/lint, bump `UI 379`, commit, rebuild & install Desktop + connected Android, `WD-1` check, and live browser smoke (desktop + 360px portrait) — scope: apps/phone/www/app-version.js, apps/phone/www/sw.js
- ✅ [AGENT][LOCAL] **S92-01** (brief S91-01) Register the `llamacpp` leg with capability profile — scope: packages/host/src/llamacpp-leg.ts, packages/host/src/model-ladder.ts, apps/phone/www/ladder-plan-model.js
- ✅ [AGENT][LOCAL] **S92-02** (brief S91-02) Supervise `llama-server`: locate, spawn, health, stop — scope: packages/host/src/llamacpp-server.ts
- ✅ [AGENT][LOCAL] **S92-03** (brief S91-03) Canonical launch flags, context pref, port pref — scope: packages/host/src/llamacpp-flags.ts
- ✅ [AGENT][LOCAL] **S92-04** (brief S91-04) VRAM guard and ComfyUI contention — scope: packages/host/src/llamacpp-vram-guard.ts
- ✅ [AGENT][LOCAL] **S92-05** (brief S91-05) Catalog entry for Muse Glimmer 1.5, pinned and checksummed — scope: packages/host/src/llamacpp-catalog.ts
- ✅ [AGENT][LOCAL] **S92-06** (brief S91-06) Download, verify, install and select — scope: packages/host/src/llamacpp-install.ts
- ✅ [AGENT][LOCAL] **S92-07** (brief S91-07, updated per `LL-2`) Uninstall Qwen from disk/Ollama only (keep Qwen in `local-llm-catalog.ts` per owner decision; depends on S92-10 passing) — scope: docs/features/llamacpp-leg.md, docs/DECISIONS.md
- ✅ [AGENT][LOCAL] **S92-08** (brief S91-08) Leg health and failure reasons in the UI — scope: apps/phone/www/llamacpp-health-model.js
- ✅ [AGENT][LOCAL] **S92-09** (brief S91-09) Labels: `LEG_NAMES`, route state, frontier view, `leg:llamacpp` — scope: apps/phone/www/ladder-plan-model.js, packages/host/src/route-source.ts, apps/phone/www/routing-source-order-model.js
- ✅ [AGENT][LOCAL] **S92-10** (brief S91-10) Migration on this PC, with a smoke prompt (`1.2.0-dev` Vulkan RTX 4090, `-fa on`, `42.55 tok/s`, TTFT `216–407 ms`) — scope: docs/features/llamacpp-leg.md
- ✅ [AGENT][LOCAL] **S92-11** (brief S91-11) Docs, CHANGELOG, version — scope: docs/features/llamacpp-leg.md, README.md, CHANGELOG.md
- ✅ [AGENT][LOCAL] **S93-01** (brief S92-01) Licence table, `NOTICE`, and `docs/features/adaptations.md` — scope: docs/features/adaptations.md, NOTICE, docs/DECISIONS.md
- ✅ [AGENT][LOCAL] **S93-02** (brief S92-02) Quant-to-VRAM fit table and `minFreeVramGb` (llmfit) — scope: packages/host/src/local-fit.ts, packages/host/src/llamacpp-catalog.ts
- ✅ [AGENT][LOCAL] **S93-03** (brief S92-03) Score a local model so it can earn a rung (whichllm) — scope: packages/host/src/local-score.ts, packages/host/src/model-ladder.ts, packages/host/src/ladder-plan.ts
- ✅ [AGENT][LOCAL] **S93-04** (brief S92-04) Multi-engine supervision states (LLM-Manager) — scope: packages/host/src/engine-supervisor.ts
- ✅ [AGENT][LOCAL] **S93-05** (brief S92-05) Blind relay as a tunnel rung (opencode-remote, AGPL reference only) — scope: packages/host/src/blind-relay.ts
- ❌ [AGENT][LOCAL] **S93-06** (brief S92-06) "Ready for instructions" push state — stopped: `ArmorerLabs/Armorer-Gauntlet` HTTP 404 / licence unreadable — scope: none
- ✅ [AGENT][LOCAL] **S93-07** (brief S92-07) Router eval harness with cost-quality threshold (RouteLLM) — scope: packages/host/src/router-eval.ts
- ✅ [AGENT][LOCAL] **S93-08** (brief S92-08) `cascade` as a route verb (llm-cost-gateway) — scope: packages/host/src/route-cascade.ts
- ✅ [AGENT][LOCAL] **S93-09** (brief S92-09) Circuit breaker and per-source monthly budget (model-router) — scope: packages/host/src/source-breaker.ts
- ✅ [AGENT][LOCAL] **S93-10** (brief S92-10) Memory decay and extractive compression (ai-memory) — scope: packages/host/src/bot-memory.ts
- ✅ [AGENT][LOCAL] **S93-11** (brief S92-11) Protected-branch push guard (agent-guardrails) — scope: packages/host/src/branch-guard.ts
- ✅ [AGENT][LOCAL] **S93-12** (brief S92-12) Argument-level allowlist matching (local-agent-guard) — scope: packages/host/src/arg-allowlist.ts, packages/host/src/pool-tools.ts
- ✅ [AGENT][LOCAL] **S93-13** (brief S92-13) Task to branch to worktree on a ledger row (agent-orchestrator) — scope: packages/host/src/ledger-worktree.ts
- ✅ [AGENT][LOCAL] **S93-14** (brief S92-14) Multi-dialect adapter note and llamafile distribution note — scope: docs/features/adaptations.md
<!-- local-agent-lane:end -->

### Cloud agent (Cursor Cloud)

<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->

### Owner decisions and device checks

Rows here are `🔲 [HUMAN]` (a decision from the owner) or `🔲 [ADB]` (the paired test phone).

_None prior. The restart approval in #191 covers repeat host restarts. #186 is superseded and archived._

_None open._

- ✅ [ADB] **S90-A1** Order list at 360 px, arrows reachable — verified live 2026-12-27 on `8bf09993` (rows single-line, `↑`/`↓` reachable, `↑` reordered & updated First choice per tier)
- ❌ [ADB] **S90-A2** Drag while a status repaint lands — failed live 2026-12-27 on `8bf09993`: `tools-ui.js` uses HTML5 `dragstart`/`dragover`/`drop`, which Android WebView touch swipes do not fire (needs pointer-event touch handler)
- ✅ [HUMAN] **S90-H1** Confirm: source vocabulary and default order (owner confirmed 2026-12-27: keep CLI legs → pool → ollama; `OD-1`)
- ✅ [ADB] **S92-A1** (brief S91-A1) Cold start to first token — verified RTX 4090 Vulkan0 (`82.5s` cold, `407 ms` TTFT, `42.55 tok/s`; `llama.cpp (local)` `Active ✓` live)
- ✅ [ADB] **S92-A2** (brief S91-A2) Idle stop releases VRAM — verified (`2.0s` stop releases `:8080`, `20,044 MiB` free when stopped)
- ✅ [ADB] **S92-A3** (brief S91-A3) ComfyUI holds VRAM, leg reports it — verified live 2026-12-27 (ComfyUI PID `58028` + desktop apps leave `19.5 GB` free `< 20 GB`; guard reports `ComfyUI is holding VRAM (19.5 GB free, 20 needed)`)
- ✅ [HUMAN] **S92-H1** (brief S91-H1) Confirm the quant and whether to keep the Ollama leg (owner confirmed 2026-12-27: keep Q4_K_M & Ollama leg; `OD-2`)

### Backlog (paused rows, grouped 2026-12-26 — `BL-1`, `BL-2`, `BL-6`, `BL-7`)

Parked on purpose per [docs/DECISIONS.md](docs/DECISIONS.md) (`BL-1`–`BL-8`). Outlook/Teams (`#154`), WhatsApp/Signal/iMessage (`#155`), Jira/Asana/Trello/Apple Mail (`#156`), and OSS Windows code signing (`#157`) were promoted to the active lane above.

- ⏸ [HUMAN] Provide Google Cloud OAuth client / refresh token in `~/.iris/connectors.json` (unblocks live smoke of `#134`, never paste into chat or repo; `BL-1`) — scope: none (owner action)
- ⏸ [HUMAN] Provide Slack token & SMTP password in `~/.iris/connectors.json` (unblocks live smoke of `#135`–`#136`; `BL-2`) — scope: none (owner action)
- ⏸ [AGENT][LOCAL] macOS desktop packaging, `caffeinate` power-inhibit, macOS Quick Capture hotkey & macOS notarization (`D-006`/`C-027`/`D-009`/`D-007` macOS, `BL-6`) — scope: apps/desktop/,packages/host/src/
- ⏸ [AGENT][LOCAL] iOS companion app (`D-011` iOS, `BL-7` — requires macOS/Xcode + \$99/yr Apple Developer) — scope: apps/phone/
- ⏸ [AGENT][LOCAL] [P2] Smoke the Android app on Android 18 Beta 2 (API 38, build DP21.261204.009). Beta 2 is mostly fixes. Check background-service memory, main-thread MessageQueue assumptions, and share or capture intents that rely on an implicit URI grant. ([source](https://developer.android.com/about/versions/18/release-notes)) — scope: docs/NEWS_INBOX.md Blocked on device/BIOS (re-checked 2026-12-20): `8bf09993` (`CPH2655`) is still on Android 17 (API 37, `CP2A.260605.016`), `R52T10C5SEP` (`SM_T875`) is on Android 13 (API 33), and `VirtualizationFirmwareEnabled=False` prevents booting `android18-beta2.avd` until AMD SVM is enabled in BIOS. Paused 2026-12-26: needs a device or emulator that runs Android 18. The attached phones run Android 17 (8bf09993) and Android 13 (R52T10C5SEP), and the Android 18 AVD does not boot until AMD SVM is enabled in the BIOS, which is an owner change.
- ⏸ Bump Tauri to `2.14.x` when crates.io lists it. Blocked: the newest `tauri` 2.x on crates.io is `2.13.1` (checked 2026-12-23). The removed runtime types are unused in Iris; see [docs/specs/tauri-2-14-bump-plan.md](docs/specs/tauri-2-14-bump-plan.md). — Label: [AGENT][LOCAL] · Priority: P2 · https://v2.tauri.app/release/tauri-runtime-wry/ Re-checked 2026-12-26: crates.io still lists 2.13.1 as the newest stable release.
- ⏸ [AGENT][LOCAL] [P2] **#197** Muse Glimmer 1.5 install by GGUF import. Ollama cannot pull its build by tag (the 15.7 GB Q4_K file in meta-models/Muse-Glimmer-1.5-30B-GGUF is not a valid tag), so the only route is downloading that file and importing it into Ollama from the local file. That keeps about 15.7 GB on disk. Paused 2026-12-26 (confirmed by owner): skip / leave paused to save 15.7 GB disk; the owner's download approval covers test files that are deleted afterwards. — scope: packages/host/src/local-llm-install.ts, apps/phone/www/legs-list-model.js

## News Bot to-dos

_Finished News Bot items are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md)._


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

## Ongoing Maintenance

Not a checklist. Monday cron and Dependabot own hygiene. Product sprints are in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).

## Archive

Sprints 0–40, the 2026-12-03 and 2026-12-06 feedback rounds, and the Phone UI absorb are archived in [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (@ `d1c692b`). Product work order: [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).