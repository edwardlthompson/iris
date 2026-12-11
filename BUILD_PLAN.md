# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 3 · LOCAL 3 · CLOUD 0 · AUTO 3 · HUMAN 0 · ADB 0 · **6 open**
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

> **Feedback audit 2026-12-06** — inbox empty (no F-xxx). Usage/Stop/parity ✅ archived in COMPLETED_TASKS.md.

## Feedback fixes (audit 2026-12-06)

Inbox empty (`feedback-inbox`: no `fixes` / `features` / `blocked` / `security_suspect`). No F-xxx rows this cycle. See gitignored `CODE_REVIEW.md`.

### Open PRs (synced)

> Auto-managed. Do not hand-edit rows inside the markers.

<!-- open-prs-sync:begin -->
- 🔲 [AUTO] Merge Dependabot [#48](https://github.com/edwardlthompson/iris/pull/48) (chore(deps): bump the github-actions group with 2 updates)
- 🔲 [AUTO] Merge Dependabot [#47](https://github.com/edwardlthompson/iris/pull/47) (chore(deps-dev): bump the web-dependencies group in /examples/web with 3 updates)
- 🔲 [AUTO] Merge Dependabot [#46](https://github.com/edwardlthompson/iris/pull/46) (chore(deps): bump androidx.compose:compose-bom from 2026.09.00 to 2026.12.00 in /examples/android in the android-dependencies group)
<!-- open-prs-sync:end -->

### Template gaps (synced)

> Auto-managed. Do not hand-edit inside markers.

<!-- template-gaps-sync:begin -->
_No template gaps; .template-version matches upstream (or template maintainer N/A)._
<!-- template-gaps-sync:end -->

### UX & UI inventory

<!-- ux-inventory:begin -->
_No UX inventory items._
<!-- ux-inventory:end -->

### Local agent (This Computer)

Standing queue for This Computer. Rows: `🔲 [AGENT][LOCAL] … — scope: path`. Finished rows move to [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (2026-12-04 cleanup).

Bot parity plan: [docs/specs/bot-parity-plan.md](docs/specs/bot-parity-plan.md). Feature gaps: [GAP_LIST.md](GAP_LIST.md) — **when any `[P0]`–`[P3]` row below is marked ✅ done, also mark the matching item ✅ in `GAP_LIST.md`.**

<!-- local-agent-lane:begin -->
- ✅ [AGENT][LOCAL] [P0] Auto-detect lost/expired CLI leg auth (Claude Code, Antigravity/`agy`, Cursor, Grok), show a red dot on the leg + persistent notification banner until resolved, trigger one-tap reauthorization, and recognize `agy` so Antigravity appears in Legs and the manual model picker — scope: packages/host/src/cli-leg-registry.ts,packages/host/src/legs.ts,apps/phone/www/tools-ui.js,apps/phone/www/boot.js
- ✅ [AGENT][LOCAL] [P0] Fix Auto mode failover pipeline when Venice runs out of tokens (hold all `venice/*` models on 402/insufficient balance) or Claude CLI is unauthenticated (`dead.add(leg)` + readiness cache clear) so routing advances cleanly to the next funded model (Antigravity, Cursor, Grok, or Ollama) — scope: packages/host/src/control.ts,packages/host/src/credit-memory.ts,packages/host/src/route-prompt.ts
- ✅ [AGENT][LOCAL] [P1] Add Delete Bot action (with confirmation) to the `⚙` bot settings cog menu/edit form and long-press / context-menu on `.botCard` for chatbots and strategy bots — scope: apps/phone/www/bots-tab.js,apps/phone/www/bots-tab-form.js
- ✅ [AGENT][LOCAL] [P1] Wire `~/.iris/skills/*.md` into Coding Chat, Chatbots, and Strategy Bots (UI picker + `manage_skills` tool + prompt injection) and pre-seed 12 baked-in starter skills (`code-reviewer`, `test-first-verifier`, `bug-triager`, `refactor-architect`, `security-auditor`, `performance-profiler`, `api-integrator`, `strategy-analyst`, `deep-researcher`, `daily-digest`, `release-manager`, `doc-writer`) — scope: packages/host/src/bot-skills.ts,packages/host/src/bot-run.ts,packages/host/src/control.ts,apps/phone/www/bots-tab-form.js
- ✅ [AGENT][LOCAL] [P1] Implement OTA UI updates (Host-served `/ui/` + `/ui-manifest.json` with SHA-256 verification and bundled `www/` offline fallback) for Android (Capacitor) and Desktop (Tauri) so UI updates apply on reload without rebuilding `.apk` or `.exe` — scope: packages/host/src/control.ts,apps/phone/android,apps/desktop/src-tauri,apps/phone/www
- ✅ [AGENT][LOCAL] [P3] Bump `packageManager` to `pnpm@12.28.0` (or later 12.x) and the `pnpm/action-setup` `version: 12.25.1` pin in .github/workflows/ci.yml ([source](https://github.com/pnpm/pnpm/releases/tag/v12.28.0)) — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P3] Teach the ACP adapter to read the unstable `quota/status` method and `quota/status_update` notification when an agent's `initialize` reply advertises `quota`, map its pools/meters into the router's quota view, and treat error `-32003` as quota exceeded ([source](https://github.com/agentclientprotocol/agent-client-protocol/pull/3069)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] Check Antigravity sign-in with agy login --status exit code instead of an ACP handshake, sign in with agy login (--no-browser when headless), require agy 1.5.28+ — scope: packages/host/src/cli-setup-catalog.ts,packages/host/src/cli-install-runtime.ts (news P2, 2026-12-10) https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28
- 🔲 [AGENT][LOCAL] Raise .cursor/mcp-allowlist.json pins to mcp-server-fetch 2026.12.11 and server-filesystem 2.4.3 (mcp-server-git 2026.12.11 if listed) — scope: .cursor/mcp-allowlist.json (news P2, 2026-12-11) https://github.com/modelcontextprotocol/servers/releases/tag/v2.8.0
- 🔲 [AGENT][LOCAL] Bump the Gradle wrapper 8.14.8 (apps/phone/android), 9.9.3 (examples/android) → 8.14.9 for apps/phone/android and 9.9.4 for examples/android and commit the regenerated wrapper jar and distributionSha256Sum (Critical Kotlin DSL plugin-accessor code injection, High includeModule regex filter) — scope: apps/phone/android, examples/android (news P1, 2026-12-11) https://docs.gradle.org/9.9.4/release-notes.html
<!-- local-agent-lane:end -->

### Owner decisions and device checks

Rows: `🔲 [HUMAN]` needs a decision from the owner. `🔲 [ADB]` needs the paired test phone, addressed with `adb -s <serial>`. Finished rows live in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

_All ADB and owner checks complete._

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
