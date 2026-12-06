# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 4 · LOCAL 4 · CLOUD 0 · AUTO 0 · HUMAN 0 · ADB 2 · **6 open**
<!-- /remaining-tally -->

**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md)

This file is the live board. The product work order (sprints 0–21) is [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md). Finished work: [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

**Who:** `AGENT` code · `HUMAN` person · `ADB` device · `AUTO` CI/scripts
**Venue (AGENT only):** `[LOCAL]` This Computer · `[CLOUD]` Cursor Cloud
**State:** 🔲 open · ✅ done · ❌ blocked — reason

Format: `🔲 [AGENT][LOCAL] Short task — scope: path/prefix`. Sequential `[AGENT]` first.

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

> **Feedback fixes & feature plan (2026-12-03)** archived in COMPLETED_TASKS.md @ `8c378d9`.

### Open PRs (synced)

> Auto-managed. Do not hand-edit rows inside the markers.

<!-- open-prs-sync:begin -->
- ✅ [AUTO] Merge Dependabot [#36](https://github.com/edwardlthompson/iris/pull/36) (chore(deps): bump minimatch from 11.0.9 to 11.0.10 in /examples/web). Done 2026-12-06 01:25 UTC (S86-41): squash-merged at 797bfe9 after the owner approved merging with CI red. The same jobs failed on main's latest CI run (5110096), so they are not new to this PR; the Dependabot auto-merge check failed on the PR only, so the merge was manual. Pushing to main started CI, CodeQL, Security Scan and Release Please runs at 797bfe9; their results are not checked here.
<!-- open-prs-sync:end -->

### Template gaps (synced)

> Auto-managed. Do not hand-edit inside markers.

<!-- template-gaps-sync:begin -->
_No template gaps; .template-version matches upstream (or template maintainer N/A)._
<!-- template-gaps-sync:end -->

### UX & UI inventory

<!-- ux-inventory:begin -->
### UX-002 — Add a density control to the bot page
- **Status:** done 2026-12-05. The Compact default and the Comfortable / Compact switch shipped. Not checked on a device.
- **Source:** Earlier session's check of the bot page against docs/ux-ui-guidelines.md
- **Severity:** Medium
- **Effort:** S
- **Impact:** 5
- **Where:** `apps/phone/www/css/bots-tab.css`, `apps/phone/www/bots-tab.js`
- **What's wrong:** The bot page is compact by default, and there is no control to change its density.
- **Why:** `docs/ux-ui-guidelines.md` says comfortable is the default and compact needs an explicit density control. The owner asked for the compact layout, so the control must start on Compact.
- **Fix:** Add a Comfortable / Compact switch to the bot page, defaulting to Compact.
- **Pattern:** `docs/ux-ui-guidelines.md`, Density
- **Success:** The bot page shows a Comfortable / Compact switch that starts on Compact, and both states render.
<!-- ux-inventory:end -->

### Local agent (This Computer)

Standing queue for This Computer. Rows: `🔲 [AGENT][LOCAL] … — scope: path`. Finished rows move to [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (2026-12-04 cleanup).

Bot parity plan: [docs/specs/bot-parity-plan.md](docs/specs/bot-parity-plan.md). Its Phase 0 rows come first, in order, then the later phases in the spec's sequencing.

<!-- local-agent-lane:begin -->
- ❌ [AGENT][LOCAL] P2 ComfyUI SD 1.5 & SDXL-Turbo live PNG smoke (Rows 83–85 merged) — scope: `packages/host/src/image-comfy-live.test.ts`. Unit tests & `D:\ComfyUI` checkpoints verified; blocked only by host RAM/commit pressure when heavy apps are open. Automated via `scripts/smoke-comfy-lowmem.ps1`; optional post-wrapup run.
- ❌ [AGENT][LOCAL] Post-v1: Hybrid ML-KEM-768 SPAKE2+ session key — scope: `packages/host/src/`. Deferred post-release (current SPAKE2+ / X25519 / XSalsa20-Poly1305 is already active; requires coordinated phone+host protocol bump & new dependency).
- ❌ [AGENT][LOCAL] Post-v1: Antigravity ACP `autoReview` metadata — scope: `packages/adapter-acp/src/`. Blocked on upstream `antigravity` CLI 1.5.25+ binary (not installed on this PC).
- ❌ [AGENT][LOCAL] Post-v1: Android 18 Beta 1 emulator WebView meminfo — scope: `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java`. Proactive `onTrimMemory()` OkHttp pool eviction added; full emulator check deferred until Android 18 SDK image is installed.
<!-- local-agent-lane:end -->

### Owner decisions and device checks

Rows: `🔲 [HUMAN]` needs a decision from the owner. `🔲 [ADB]` needs the paired test phone, addressed with `adb -s <serial>`. Finished rows live in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

- 🔲 [ADB] P2 Run a live bot exchange on the phone: a bot asks another bot, and the peer answer shows in its thread. Use the test phone's serial with `adb -s`. — scope: `apps/phone/www/bots-tab.js`. Scope widened on 2026-12-05 to `packages/host/src/control.ts`, `packages/host/src/pool-runtime.ts`, `apps/phone/www/boot.js`, `apps/phone/www/bot-approval-sheet.js` (new), `apps/phone/www/sw.js` and `apps/phone/www/app-version.js` (v155). Code and tests are in. The device check is not run: it needs a host restart, a new APK on 8bf09993, and the owner's Allow taps.
- 🔲 [ADB] P2 Save a bot document through the phone's system file picker and open it. Use the test phone's serial with `adb -s`. — scope: `apps/phone/www/bot-documents.js`, `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java`

### Cloud agent (Cursor Cloud)

Standing queue for Cursor Cloud. Rows: `🔲 [AGENT][CLOUD] … — scope: path`.

<!-- cloud-agent-lane:begin -->
_No cloud agent items._
<!-- cloud-agent-lane:end -->

---

## Ongoing Maintenance

Not a checklist. Monday cron and Dependabot own hygiene. Product sprints are in [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md).

## Archive

Sprints 0–20 and Phone UI absorb: see [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (@ `d1c692b`).

**Archived Sprints**

| Sprint                                | Complete   | COMPLETED_TASKS.md |
| ------------------------------------- | ---------- | ------------------ |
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
