# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 27 · LOCAL 27 · CLOUD 0 · AUTO 4 · HUMAN 2 · ADB 0 · **33 open**
<!-- /remaining-tally -->



**Sprint state:** [`docs/STATE.md`](docs/STATE.md) · **Decisions:** [`docs/DECISIONS.md`](docs/DECISIONS.md)

This file is the live board. The product work order (sprints 0–21) is [docs/PRODUCT_WORK_ORDER.md](docs/PRODUCT_WORK_ORDER.md). Finished work: [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

**Who:** `AGENT` code · `HUMAN` person · `ADB` device · `AUTO` CI/scripts  
**Venue (AGENT only):** `[LOCAL]` This Computer · `[CLOUD]` Cursor Cloud  
**State:** 🔲 open · ✅ done · ❌ blocked — reason · ⏸ backlog (parked until an OAuth or credential design exists; not counted as open)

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
- 🔲 [AUTO] Merge Dependabot [#52](https://github.com/edwardlthompson/iris/pull/52) (chore(deps): bump glob and @lhci/cli in /examples/web)
- 🔲 [AUTO] Merge Dependabot [#48](https://github.com/edwardlthompson/iris/pull/48) (chore(deps): bump the github-actions group with 2 updates)
- 🔲 [AUTO] Merge Dependabot [#47](https://github.com/edwardlthompson/iris/pull/47) (chore(deps-dev): bump the web-dependencies group in /examples/web with 3 updates)
- 🔲 [AUTO] Merge Dependabot [#46](https://github.com/edwardlthompson/iris/pull/46) (chore(deps): bump androidx.compose:compose-bom from 2026.09.00 to 2026.12.00 in /examples/android in the android-dependencies group)
<!-- open-prs-sync:end -->



### Template gaps (synced)

> Auto-managed. Do not hand-edit inside markers.



<!-- template-gaps-sync:begin -->
Parent `1.13.2` → `1.13.2` (edwardlthompson/agent-project-bootstrap)

#### Golden Path features
- 🔲 [AGENT][LOCAL] Feature gap: [icon-factory — Photoreal icon factory](docs/features/icon-factory.md) — scope: docs/features/icon-factory.md
<!-- template-gaps-sync:end -->



### UX & UI inventory



<!-- ux-inventory:begin -->
_No UX inventory items._
<!-- ux-inventory:end -->



### Local agent (This Computer)

Standing queue for This Computer. Rows: `🔲 [AGENT][LOCAL] … — scope: path`. Finished rows move to [COMPLETED_TASKS.md](COMPLETED_TASKS.md) (2026-12-04 cleanup).

Bot parity plan: [docs/specs/bot-parity-plan.md](docs/specs/bot-parity-plan.md). Feature gaps: [GAP_LIST.md](GAP_LIST.md) — **when any** `[P0]`**–**`[P3]` **row below is marked ✅ done, also mark the matching item ✅ in** `GAP_LIST.md`**.**



<!-- local-agent-lane:begin -->
- ✅ [AGENT][LOCAL] [P0] Auto-detect lost/expired CLI leg auth (Claude Code, Antigravity/`agy`, Cursor, Grok), show a red dot on the leg + persistent notification banner until resolved, trigger one-tap reauthorization, and recognize `agy` so Antigravity appears in Legs and the manual model picker — scope: packages/host/src/cli-leg-registry.ts,packages/host/src/legs.ts,apps/phone/www/tools-ui.js,apps/phone/www/boot.js
- ✅ [AGENT][LOCAL] [P0] Fix Auto mode failover pipeline when Venice runs out of tokens (hold all `venice/*` models on 402/insufficient balance) or Claude CLI is unauthenticated (`dead.add(leg)` + readiness cache clear) so routing advances cleanly to the next funded model (Antigravity, Cursor, Grok, or Ollama) — scope: packages/host/src/control.ts,packages/host/src/credit-memory.ts,packages/host/src/route-prompt.ts
- ✅ [AGENT][LOCAL] [P1] Add Delete Bot action (with confirmation) to the `⚙` bot settings cog menu/edit form and long-press / context-menu on `.botCard` for chatbots and strategy bots — scope: apps/phone/www/bots-tab.js,apps/phone/www/bots-tab-form.js
- ✅ [AGENT][LOCAL] [P1] Wire `~/.iris/skills/*.md` into Coding Chat, Chatbots, and Strategy Bots (UI picker + `manage_skills` tool + prompt injection) and pre-seed 12 baked-in starter skills (`code-reviewer`, `test-first-verifier`, `bug-triager`, `refactor-architect`, `security-auditor`, `performance-profiler`, `api-integrator`, `strategy-analyst`, `deep-researcher`, `daily-digest`, `release-manager`, `doc-writer`) — scope: packages/host/src/bot-skills.ts,packages/host/src/bot-run.ts,packages/host/src/control.ts,apps/phone/www/bots-tab-form.js
- ✅ [AGENT][LOCAL] [P1] Implement OTA UI updates (Host-served `/ui/` + `/ui-manifest.json` with SHA-256 verification and bundled `www/` offline fallback) for Android (Capacitor) and Desktop (Tauri) so UI updates apply on reload without rebuilding `.apk` or `.exe` — scope: packages/host/src/control.ts,apps/phone/android,apps/desktop/src-tauri,apps/phone/www
- ✅ [AGENT][LOCAL] [P3] Bump `packageManager` to `pnpm@12.28.0` (or later 12.x) and the `pnpm/action-setup` `version: 12.25.1` pin in .github/workflows/ci.yml ([source](https://github.com/pnpm/pnpm/releases/tag/v12.28.0)) — scope: docs/NEWS_INBOX.md
- ✅ [AGENT][LOCAL] [P3] Teach the ACP adapter to read the unstable `quota/status` method and `quota/status_update` notification when an agent's `initialize` reply advertises `quota`, map its pools/meters into the router's quota view, and treat error `-32003` as quota exceeded ([source](https://github.com/agentclientprotocol/agent-client-protocol/pull/3069)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] Check Antigravity sign-in with agy login --status exit code instead of an ACP handshake, sign in with agy login (--no-browser when headless), require agy 1.5.28+ — scope: packages/host/src/cli-setup-catalog.ts,packages/host/src/cli-install-runtime.ts (news P2, 2026-12-10) https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28
- 🔲 [AGENT][LOCAL] Connect Continuum Calendar for bots: the earlier build assumed an `.ics` export file. Read how Continuum Calendar stores or exposes events in the Continuum Calendar repo on the PC (this session could not open it), then replace the stand-in with its real export or API. Read-only first — scope: packages/host/src/connectors/ics.ts,packages/host/src/connectors/tools.ts
- 🔲 [AGENT][LOCAL] GitHub writes: post PR and issue comments and open new PRs for bots, each behind the approval card. Starts after the write-approval design is decided (see Owner decisions) — scope: packages/host/src/connectors/tools.ts,packages/host/src/approval-ladder.ts
- ✅ [AGENT][LOCAL] Collapse model tiers from four to three: drop Performance, keep Savings, Balanced and price-based Expensive (renamed from Max). Move Performance models to Balanced or Expensive by their AA output price bands ($1.5 / $3.5 / $5 unchanged). Update all tier logic, routing, saved bot tiers and Chat prefs (map old `performance` to the new tier), the ladder chart and cards, and the tests in bot-router-tier.test.ts and bot-chat-prefs.test.ts (bot-router-tier tests cover `tierCandidates` in bot-router.ts). Tiers stay price-based; reason: the data shows Performance has a lower median score (22.9) than Balanced (25.5), so the step buys no capability. Keep the effort word out of the tier lookup (Haiku 5.5 · max is Savings, not Expensive) — scope: packages/host/src/aa-tier.ts,packages/host/src/aa-prices.ts,packages/host/src/tier-shift.ts,packages/host/src/bot-router.ts,packages/host/src/bot-chat-prefs.ts,packages/host/src/prefs.ts,packages/host/src/ladder-plan.ts,packages/host/src/model-ladder.ts,apps/phone/www/ladder-build.js,apps/phone/www/ladder-view.js,docs/MODEL_LADDER.md Done: Performance is removed; Max is renamed Expensive; bands are $1.50 and $5 by AA output price, with Performance models moving to Balanced; saved tier names map on read. See docs/DECISIONS.md (2026-12-11).
- 🔲 [AGENT][LOCAL] Add a Venice Pool refresh to the daily benchmarks job (`.github/workflows/benchmarks-daily.yml` → `scripts/refresh-benchmarks.mjs`): fetch the current Venice model list, add new models, and drop ones Venice has retired (for example MiniMax M2.5, retired 3 Dec 2026), so the worker model list stays current. Output goes into the same snapshot PR — scope: scripts/refresh-benchmarks.mjs,.github/workflows/benchmarks-daily.yml,packages/host/src/venice-featured.ts
- 🔲 [AGENT][LOCAL] [P1] Pin CI Node (`node-version` "22" and 24.22.3) to 22.24.0 and 24.24.0 for the 9 December 2026 Node.js security release (high: CVE-2026-143941, CVE-2026-143942, CVE-2026-143943, CVE-2026-143948) ([source](https://nodejs.org/en/blog/vulnerability/december-2026-security-releases)) — scope: .github/workflows/ci.yml
- 🔲 [AGENT][LOCAL] [P2] On Antigravity CLI 1.5.28 or newer, show the opt-in usage indicators (context window, model quota, quota reset) on the phone dial, and confirm startup no longer resumes unrelated `agy acp` conversations ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28)) — scope: apps/phone/www/ag-dial.js
- 🔲 [AGENT][LOCAL] [P3] Let the phone branch an Antigravity ACP session after a chosen turn using `session/fork` and the step `messageId` added in 1.5.28 ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28)) — scope: packages/adapter-antigravity/src/session.ts
- 🔲 [AGENT][LOCAL] [P2] On Antigravity CLI 1.5.29 or newer, do not send sign-in, sign-out, or plan changes over Remote Control, and reject remote-agent inline attachments above 8 MiB before upload ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29)) — scope: packages/adapter-antigravity/src/session.ts,packages/host/src/control.ts
- 🔲 [AGENT][LOCAL] [P2] When Claude Code 2.1.345 or newer asks a question, drop the other actions it planned in that same reply until it decides again with the answer ([source](https://code.claude.com/docs/en/changelog)) — scope: packages/adapter-claude/src/session.ts
- 🔲 [AGENT][LOCAL] [P2] Treat Codex 0.176.0 and newer as sending approval requests to the user by default, and keep the live reply when the phone switches Codex threads (0.177.0) ([source](https://github.com/openai/codex/releases/tag/rust-v0.176.0)) — scope: packages/adapter-acp/src
- 🔲 [AGENT][LOCAL] Raise .cursor/mcp-allowlist.json pins to mcp-server-fetch 2026.12.11 and server-filesystem 2.4.3 (mcp-server-git 2026.12.11 if listed) — scope: .cursor/mcp-allowlist.json (news P2, 2026-12-11) https://github.com/modelcontextprotocol/servers/releases/tag/v2.8.0
- 🔲 [AGENT][LOCAL] Bump the Gradle wrapper 8.14.8 (apps/phone/android), 9.9.3 (examples/android) → 8.14.9 for apps/phone/android and 9.9.4 for examples/android and commit the regenerated wrapper jar and distributionSha256Sum (Critical Kotlin DSL plugin-accessor code injection, High includeModule regex filter) — scope: apps/phone/android, examples/android (news P1, 2026-12-11) https://docs.gradle.org/9.9.4/release-notes.html
- 🔲 [AGENT][LOCAL] [P3] Let the Antigravity ACP leg send audio, video and PDF attachments as ACP prompt resources when `agy`'s `initialize` reply advertises them, instead of Iris's own extraction, and surface `-32602` media rejections in the run card ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.27)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] On Antigravity CLI 1.5.29 or newer, do not send sign-in, sign-out, or plan changes over Remote Control, and reject remote-agent inline attachments above 8 MiB before upload. ([source](https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] When Claude Code 2.1.345 or newer asks a question, drop the other actions it planned in that same reply until it decides again with the answer. ([source](https://code.claude.com/docs/en/changelog)) — scope: docs/NEWS_INBOX.md
- 🔲 [AGENT][LOCAL] [P2] Treat Codex 0.176.0 and newer as sending approval requests to the user by default, and keep the live reply when the phone switches Codex threads (0.177.0). ([source](https://github.com/openai/codex/releases/tag/rust-v0.176.0)) — scope: docs/NEWS_INBOX.md
<!-- local-agent-lane:end -->



### Cloud Mode (Pure API)

When the PC host is unreachable, the phone, PWA and desktop keep working through cloud/API paths. Default is always Local. Cloud and Auto are explicit choices that need confirmation. Spec: [docs/features/cloud-mode.md](docs/features/cloud-mode.md) (to be written with the feature tests).

- ✅ [AGENT][LOCAL] Cloud Mode preference (Local / Cloud / Auto), Local default, persisted. Pure model and tests are in `apps/phone/www/cloud-mode-model.js` (done); still to do: save to `localStorage` under `iris.cloudMode` and load it on boot — scope: apps/phone/www/boot.js, apps/phone/www/cloud-mode-model.js, apps/phone/src/cloud-mode-model.test.ts
- 🔲 [AGENT][LOCAL] Always-visible mode badge (PC HOST green, CLOUD MODE warning) plus the confirmation modal for Cloud and Auto, and the persistent Cloud banner. — scope: apps/phone/www (header, banners, Settings)
- 🔲 [AGENT][LOCAL] Detect host unreachable and show a "Switch to Cloud?" prompt, or auto-switch only when Auto is chosen. — scope: apps/phone/www/boot.js, phone link and relay-core connection status
- 🔲 [AGENT][LOCAL] Pure-API Cloud coding adapters (Cursor Cloud Agents, Claude cloud sessions, Antigravity managed agent) with launch and status polling. — scope: packages/adapter-cloud (new), routing for coding
- 🔲 [AGENT][LOCAL] Cloud chat path over direct model APIs, keeping conversation history on the client for the locked chat. — scope: packages/adapter-cloud (new), apps/phone/www/chat-ui.js
- 🔲 [AGENT][LOCAL] Cloud schedule bot execution with the same bot definitions, schedules and result delivery; queue fired schedules while offline. — scope: packages/host/src/bot-run.ts, packages/adapter-cloud (new)
- 🔲 [AGENT][LOCAL] Cloud image generation through cloud image APIs into the existing image gallery. — scope: apps/phone/www/images-tab.js, packages/adapter-cloud (new)
- 🔲 [AGENT][LOCAL] Cloud-mode routing: the existing rules classifier picks the best cloud path (AA score, capabilities, remaining budget), then locks to it for the work. — scope: packages/host/src/approval-ladder.ts, packages/host/src/bot-router.ts
- 🔲 [AGENT][LOCAL] Per-path token and budget meters, near-exhaustion notice with stop-and-switch, and an optional daily cloud spend cap. — scope: apps/phone/www/budget-ui.js, apps/phone/www/cost-ui.js, apps/phone/www/live-ui.js
- 🔲 [AGENT][LOCAL] Rank cloud models and agents by AA score and a capability matrix (coding, chat, image) for the router. — scope: packages/host/src/aa-prices.ts, packages/host/src/aa-tier.ts
- 🔲 [AGENT][LOCAL] Cloud coding works on GitHub repos only: GitHub read, write and PR, web search, sandbox file ops where supported. No local shell or filesystem. — scope: packages/adapter-cloud (new)
- ✅ [AGENT][LOCAL] Feature doc and tests for Cloud Mode. Scope: docs/features/cloud-mode.md, apps/phone/src/cloud-mode-model.test.ts

### Owner decisions and device checks

Rows: `🔲 [HUMAN]` needs a decision from the owner. `🔲 [ADB]` needs the paired test phone, addressed with `adb -s <serial>`. Finished rows live in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

- 🔲 [HUMAN] Continuum Calendar: confirm how it exposes events (an `.ics` export file, a local API, or something else). If it has no export, say so and an export or API will be added to Continuum Calendar first — scope: none (owner decision; the agent row above reads the repo on the PC)
- 🔲 [HUMAN] Write approvals for connectors: decide which bot writes ask at Ask and Auto (drafts, new calendar events, GitHub comments and PRs, Slack and Teams posts, Notion and Linear edits). Blocks the GitHub, Slack, Notion, Linear, Teams writes — scope: none (owner decision)
### Backlog (OAuth and credentials)

Parked on purpose. Every row here needs OAuth or a credential store in Iris, and the owner isn't ready for that yet. Rows use `⏸`, so the tally does not count them as open. Restore a row to `🔲` when its credential design is decided.

- ⏸ [AGENT][LOCAL] Google refresh-token flow for Gmail and Calendar: exchange a stored refresh token for a new access token before it expires (about 1 hour) and retry once on 401, so bot calls stop failing until the owner pastes a new token — scope: packages/host/src/connectors/google.ts,packages/host/src/connectors/config.ts
- ⏸ [AGENT][LOCAL] Slack connector for bots: read channels and DMs; post messages behind the approval card. Needs a Slack token — scope: packages/host/src/connectors/slack.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Notion connector for bots: search and read pages and databases; create or edit pages behind the approval card. Needs a Notion integration token — scope: packages/host/src/connectors/notion.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Linear connector for bots: list and read issues; create or comment on issues behind the approval card. Needs a Linear API key — scope: packages/host/src/connectors/linear.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Outlook connector for bots over Microsoft Graph: read mail and calendar; drafts behind the approval card. Needs an Azure app and token — scope: packages/host/src/connectors/outlook.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Microsoft Teams connector for bots over Microsoft Graph: read chats and channels; post behind the approval card. Needs the same Azure app as Outlook — scope: packages/host/src/connectors/teams.ts (new),packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] Google Drive connector for bots: search and read files and Docs/Sheets text. Needs the Drive scope on the Google OAuth client — scope: packages/host/src/connectors/google.ts,packages/host/src/connectors/tools.ts
- ⏸ [AGENT][LOCAL] MCP over Streamable HTTP with OAuth so bots can use remote MCP servers that need sign-in. Needs the OAuth design decided — scope: packages/host/src/connectors/mcp-http.ts (new),packages/host/src/bot-tool-defs.ts
- ⏸ [HUMAN] Google OAuth: create a Google Cloud OAuth client for Gmail, Calendar and Drive, sign in once, and add the refresh token to `~/.iris/connectors.json` (never paste it into chat or the repo). Blocks the Google refresh-token row — scope: none (owner action)
- ⏸ [HUMAN] Thunderbird sending: Thunderbird has no headless send path. Deciding whether bots may send through the account's SMTP settings (which needs the owner to store the SMTP password locally) is parked with the credential work — scope: none (owner decision)
- ⏸ [HUMAN] Tokens for Slack, Notion, Linear, Outlook/Teams (an Azure app), and Google Drive. Each service needs its own app or token, added to `~/.iris/connectors.json` by hand — scope: none (owner action; each connector row above needs its token first)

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
