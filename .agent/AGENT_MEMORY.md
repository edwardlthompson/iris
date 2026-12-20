# Agent Memory

> Centralized index of tech stack, threat models, persistent context, and retrospectives.
> Update only at session startups, milestone boundaries, or major architectural pivots.

## Tech Stack

| Layer | Technology | Version | Notes |
|-------|-----------|---------|-------|
| Platform | Multi-stack template (Web, Python, Android, Node, optional Lightroom/Blender/Rust/Go) | 1.13.2 | Template maintainer repo |
| License | MIT | - | Pure FOSS |
| Distribution | GitHub Releases + GitHub Pages demo | - | F-Droid/Winget stubs for child repos |
## Active Modules

- ✅ Web / PWA (`modules/web/MODULE.md`)
- ✅ Python (`modules/python/MODULE.md`)
- ✅ Android / F-Droid (`modules/android/MODULE.md`)
- ✅ Node API (`modules/node/MODULE.md`)
- ✅ Lightroom Classic (`modules/lightroom/MODULE.md`)
- ✅ Rust (`modules/rust/MODULE.md`)
- ✅ Go (`modules/go/MODULE.md`)
- ✅ Blender icon factory (`modules/blender/MODULE.md`)

## Threat Model Checklist

- ✅ `docs/THREAT_MODEL.md` drafted (STRIDE, trust boundaries, top abuse cases, OWASP LLM Top 10 walk)
- ✅ No proprietary closed-source SDKs in production path
- ✅ Opt-in only telemetry (GDPR/CCPA compliant); see `docs/PRIVACY.md`
- ✅ Secrets excluded from VCS (Gitleaks pre-commit)
- ✅ Dependency vulnerability scanning enabled (local `update-deps --audit` + CodeQL + Trivy + Dependabot backup)
- ✅ Input validation at all data boundaries
- ✅ `SECURITY.md` and private vulnerability reporting enabled

## Persistent Context

<!-- product-brief-sync:begin -->
_Template maintainer: no product AGENT.md. Children write AGENT.md before init._
<!-- product-brief-sync:end -->

### Project Purpose

FOSS coding-agent bootstrap template: labeled BUILD_PLAN sprints, Golden Path examples, CI guardrails, workspace memory, and design-system cohesion across Web and Android.

### Key Constraints

- Max 300 lines per static data file (UI + i18n), 150 lines per pure logic file
- Trunk-based development with Conventional Commits
- Strict type safety and test coverage budgets
- Android APK builds need JDK 21 (Capacitor 8); JDK 17 fails in `capacitor-android`. Run `pnpm exec cap copy android` in `apps/phone` before each build
- Android foreground service type: `remoteMessaging` from API 35, `dataSync` below. Both need a Play Console declaration before a release (decision logged 2026-11-30, Sprint 24)

### First-run agent

Cline is the first-run agent in Cursor: GitHub sign-in, FREE models, no API keys (no OPENAI_API_KEY and no Codex CLI on the first-time path). Codex remains optional advanced review only (`/codex-review`) and is not part of onboarding, `/tour`, `/prerelease`, or `/ship`.

Golden Path Settings/About/Feedback are a route stack, not three booleans. Web History API and Android BackHandler pop one level; at home Back stays in the app. Persist key `gp.nav.v1` restores location after theme/crash/share-target (web) and rotation/process death (Android). Home chrome is Settings-only; theme, About, and donate live in sectioned Settings/About menus with dropdowns. Ship UI to `docs/ux-ui-guidelines.md`; `/ux-review` uses the same law and writes `UX-NNN` inventory (not Sequential `/build` fuel).

## Session Retrospectives

| 2026-12-05 | Bot parity Phase 0: 0.1 to 0.13d closed; 0.7 part, with the Windows restart hold a HUMAN row | Doc 0.12 written and checked against code and test names. Seven control tests stubbed the permission watch after a full run exited 1 on an unhandled EPERM. Closing gate green: typecheck, lint, 305 files and 2,160 tests, watch OK 10 stages | Earlier full runs failed under load (15 s timeouts, fetch failed) and passed alone, so one green run is not proof of stability. The watch gate's OK does not show the suite's exit code. In a background chain the final echo exits 0, so read each stage's own exit. Six host.alive.json.*.tmp files from failed renames sit in ~/.iris/permissions and were left alone. smoke-sprint --require exits 2 on this board, which has no sprint headings |
| 2026-12-01 | Iris Sprints 27–29 (rows 27–36) | Prompt shaping with "Sent as", usage meter, command parity and slash commands, release watch and celebration, frontier ladder, README rewrite. Row 36 gate OK twice; Sprint 28 and 29 smoke PASS; APK installed on two devices with matching hashes; host restarted via the watchdog | Rows 29 and 33 (live check) and 25 (device smoke) need the owner's OK. Sprint 27 cannot pass smoke until row 29 is done. `agent-run.py` passes flags through, so `watch-agent-gates --help` started a real watch: read the script's options before trying `--help` |
| 2026-11-30 | Iris Sprint 24 (rows 11–14) | Phone diagnosis: each cold open walked the Tailscale rung first (about 12 s to LAN). The walk now starts at the last good rung. The service runs as remoteMessaging on Android 15 and later. Haptics reach the vibrator. The keep-screen-on flag is checked | A warm return cannot show a cold-open reconnect; test with the activity finished, then reopened. A background wrapper that ends early kills its children: start long captures with run_in_background directly. A logcat clear drops a service's first pairing line, so date the instance from `dumpsys` createTime and count starts with `lastStartId` |
| 2026-10-04 | v1.9.0 /ship | Smart local + Cline workflows; RP #119; Windows large-file hygiene fix; SBOM on tag | Opt-in Ollama never required for CI/ship; admin-merge RP when branch workflows are action_required |
| 2026-09-17 | v1.8.0 /ship | M64 cost diet; RP #112; flaky Android instrumented rerun; SBOM+OpenVEX on tag | Leave CodeQL `@v4`; rerun failed CI before admin-merge RP |
| 2026-09-16 | M64 cost diet + brevity | Demote alwaysApply; `brief-replies`; `--agent` pre-commit; LIGHT_PREFIX; ADR-0009 | Do not re-force foss always-on in sync-cursor-features; `/gates --full` for release |
| 2026-09-16 | M63 Local/Cloud venues | `[AGENT][LOCAL\|CLOUD]` + scope; lanes; `check-agent-venue`; `/resume` overlap | Do not claim CLOUD on This Computer; gitignored parallel lock is not cross-venue |
| 2026-09-15 | v1.6.0 /ship | RP #110; construction law + `/ux-review`; `setup-android` `platform-tools` only | Do not install SDK `tools`; dispatch `release.yml` if RP GraphQL flakes after tag |
| 2026-09-15 | M62 UX construction | `docs/ux-ui-guidelines.md` + always-on `ux-ui.mdc`; `/ux-review` writes UX inventory; `/build` does not auto-drain UX-NNN | Do not dump Golden Path findings while landing the law; Status never backlog/later |
| 2026-09-14 | Dependabot #109 | Merged `setup-java` 5→6 after rebase + green Android/upgrade-sim | Temurin + java-version only; do not wait on `/update-deps` for Action majors |
| 2026-09-14 | v1.5.0 /ship | AGENT.md anti-amnesia + Cycles icon factory; RP #108 as 1.5.0 (not 1.4.1); skip blender tests when pruned | Skip `cli` import when blender example pruned |
| 2026-09-13 | Lightroom #29 + icon QA | Plug-in Manager HUMAN replaced by Lua/SDK gates; blender-icons owns raster export | Do not re-open #29 as HUMAN; Adobe host is optional |
| 2026-09-11 | v1.4.0 /ship | Monday child template-gap BUILD_PLAN sync; RP #107; patch/minor deps; leave CodeQL `@v4` | Plan-only gaps; Sacred stays HUMAN; no silent `/upgrade` apply |
| 2026-09-11 | v1.3.0 /push | RP #106 admin-merged; tag+release live; CI green after TBT + instrumented soft skips | Lightroom (#29) stays HUMAN; do not use JUnit Assume on connectedAndroidTest |
| 2026-09-10 | M58–M61 /build | Espresso 3.7 + agent DX; M58–M61 archived; KB-023 path spaces; Release Please #106 open | Do not fold Unreleased until /push+/ship; merge RP is HUMAN |
| 2026-09-10 | M58 Espresso + Android 16 | Pin Espresso 3.7; nav Back smoke on phone; Release checkout order; agent-run PATH/micromamba | Do not empty Unreleased mid-sprint; `/push` then `/ship` owns fold; no `/dev/kvm` → use physical device |
| 2026-09-10 | BUILD_PLAN declutter | Recurring AUTO/AGENT chores left the board; Monday cron owns them | Do not put weekly/monthly 🔲 rows back on BUILD_PLAN or the child template |
| 2026-09-10 | OpenSSF passing | Project 14564 passing; README badge live; Ollama leftover rejected | Do not require Ollama on this template; ADB leftovers need the host with the phones |
| 2026-09-10 | M57 Cursor + docs | Grok Bots, marketplace, skills, registry, Automations, Cloud hooks, Canvas, CLI loop, Settings-only tour/print, optional-stack gaps, ADR-0001 gate, ci-gap registry | Do not treat `/tour` backticks as file paths; do not pre-select ADR-0001 |
| 2026-09-10 | #95/#96 on main | R8 + memory (#95); Settings-only chrome (#96) | Keep minify/shrink + Settings-only chrome; no header ThemeToggle/About/donate |
| 2026-09-09 | M54 Catalog + Lightroom | Lua lint, tagset factory, SDK bump playbook; MODULE sync; catalog navigation + lightroom-plugin | Do not treat bare `feature-catalog.json` as a repo-root path in smoke |
| 2026-09-09 | M53 Android distribution | Landed PR #95 R8; F-Droid/Fastlane/AntiFeatures; UnifiedPush sample; signing runbook | Do not commit keystores or add FCM on the FOSS path |
| 2026-09-09 | Child BUILD_PLAN template | `BUILD_PLAN_TEMPLATE.md` is the product board model; tallies on both plans | Do not put a child playbook back inside this repo’s BUILD_PLAN.md |
| 2026-09-09 | Sprint smoke + board | Slim BUILD_PLAN; M51–M57 = allideas 1–55; `smoke-sprint --require` before next sprint | Do not chain sprints until every ✅ row is smoked (startup + load order) |
| 2026-09-09 | M49 Settings chrome | Home chrome is Settings-only; sectioned menus + dropdowns; ThemeToggle removed | Do not put theme/About/donate back in the header; chips are not settings enums |
| 2026-09-09 | M48 Android runtime budget | Release R8 on; memory limiter/trim Application; Grok Bots optional commercial | Do not add broad keep rules or Credential Manager on FOSS path |
| 2026-09-05 | v1.1.0 /ship | Merged #90/#92/#94; tagged v1.1.0 + GitHub Release; SBOM/OpenVEX on tag; #86 RP blocked on workflow approve; #93 Linux DX pending | Prefer agent release PR when RP workflows need [HUMAN] approve; Unreleased empty before tag |
| 2026-09-01 | M47 Cline-first + GP nav | Cline first-run (no keys); web History + Android BackHandler pop one route; persist gp.nav.v1 | Do not put Codex on /tour /prerelease /ship; device Back smoke is [ADB] |
| 2026-08-28 | v1.0.0 /ship | Cloud agent #81 reviewed+merged; RP #82 cut first stable; Unreleased empty; SBOM+OpenVEX on the tag | Do not merge RP while upgrade-sim still fails on pruned stacks; `Release-As: 1.0.0` beats 0.26.0 |
| 2026-08-28 | /cleanup HUMAN leftovers | Archived 5 script-closed HUMAN rows; CII, Ollama, Android SDK stay 🔲 | Recurring weekly AUTO stays 🔲 |
| 2026-08-28 | HUMAN leftover automation | Scripts close Scorecard, crash-proxy-off, mcp.json copy, weekly Dependabot, CODEOWNERS | CII login, Ollama install, and Android licenses stay HUMAN/ADB |
| 2026-08-28 | /cleanup M46 | Archived M46/M45/M44 AGENT rows; HUMAN leftovers (Scorecard, CII) stay on the board | Recurring weekly AUTO stays 🔲; do not archive Child Playbook templates |
| 2026-08-28 | /build Slack | `--lane auto` on this template; next AGENT is M46-44+ after merge with PC M46 board | Do not run child Sprint 0 init-project on this repo |
| 2026-08-27 | /build scoped gates | Per-row `--scope auto`; failed-stack `--skip-preamble` retry; `/gates` wrap-up stays full | Do not treat docs-only as a skip of Sprint wrap-up `/gates` |
| 2026-08-27 | /build M46 P0 | Force-push deny; go/cargo PATH; System32 bash; Sacred upgrade sim; plugin version; GP JSON schemas | Next: Node/Python About+crash; do not treat /push as force-push approval |
| 2026-08-27 | M46 /allideas board | Uncapped dump command + 75 BUILD_PLAN rows; `/build --lane auto` reads maintainer board | `/ideas` stays the short ranked menu; HUMAN leftovers (Ollama, DPIA, CII) stay off the AGENT queue |
| 2026-08-27 | M45 /ideas round 2 | Health CI filter; init hooks; gates status script; Gradle pins apply; SBOM wait; plugin pack; Rust/Go About+crash; F-Droid+Lightroom gates | Crash-proxy stays off until DPIA; `--force` still matches `git push` approval |
| 2026-08-27 | M44 /ideas ship hygiene | docs/chore no RP bump; Unreleased-first; worktree skip; session-state.json ignore; RP Dependency Review check; Gradle pins; /gates canvas; commit-msg hook | Closed leftover 0.25.1 (#80); local `/gates` needs `pre-commit install --hook-type commit-msg` |
| 2026-08-27 | M43 local resource packing | RAM-capped parallel feature-gate; `/best-of-n` + `/emulator`; Ollama docs no keys | Do not require Ollama/emulator on `/ship`; CI slot cap 2; dummy GUI string never in git |
| 2026-08-27 | M42 local-first deps | `/update-deps` + `upd-cli==0.6.2`; `/ship` uses `--local` gate; Dependabot weekly backup; RP dry-run preview | Do not wait on Dependabot PRs before push; full GH gate stays on `/regress` |
| 2026-08-23 | v0.24.0 /ship | Privacy-feedback feat + TEMPLATE_INDEX fix; RP #72 admin-merge; emptied Unreleased before merge | About-without forbids imports of `about/`; never run that gate via WSL1 `bash` |
| 2026-08-21 | v0.23.0 /ship | Strict pre-release + about-without Windows write retry; RP #71 admin-merge after e2e seed fix | Playwright `addInitScript` re-runs on reload — only seed lastSeen when unset |
| 2026-08-20 | v0.22.0 /ship | Emptied Unreleased before push; RP #70 admin-merge after onStart display-mode fix | `decorView.display` is null in onCreate on the CI emulator — apply `preferredDisplayModeId` in onStart |
| 2026-08-18 | v0.21.0 /ship | CI + Windows upgrade-sim green on feat and fix; RP #69 admin-merge; fold comments leftover notes | Fold is local-only — commit empty Unreleased before push or RP leaves leftovers under the version heading |
| 2026-08-17 | M39 /ideas Windows PATH + ship hygiene | Shared PATH resolver; agent-run drops PYTHONPATH; fold Unreleased onto RP; Q&A GraphQL + HUMAN line | Do not attach Environments to required-check workflows; keep Unreleased empty only after fold+comment |
| 2026-08-17 | M38 /ideas ship-hardening | Branch protection now includes Windows upgrade-sim; Python TEMPLATE_INDEX; RP wait skip; lib files ≤150 | `gh` is not on Git Bash PATH unless Program Files is exported |
| 2026-08-17 | v0.20.0 /ship | Three /ideas rounds + Windows upgrade-sim required; RP #68 admin-merge after CI green on 812a2db | Empty Unreleased before RP; jq.exe CRLF breaks template-index; wait for `release` SBOM |
| 2026-08-17 | /ideas pass 3 | Windows required check; COACH.md; dirty Unreleased notes; weekly AUTO skip; Codespaces verify; citation date; setup-python pin; build_sprint split | Allowlist leftover oversized lib modules; do not pretend they are under 150 |
| 2026-08-17 | /ideas pass 2 | Health template-vs-child; pwsh skip; Windows upgrade-sim CI; UTF-8 health; hint JSON split; root md links; Q&A category; pre-commit | Recurring 🔲 maintenance rows are the honest template next-row |
| 2026-08-17 | /ideas implement-all | Eight ranked items: Windows REPL hang, citation sync, glossary, portable stamp, verify hints, welcome hook, docs links, Discussions | Keep welcome/Discussions opt-in or best-effort; do not fail init when `gh` is missing |
| 2026-08-16 | v0.19.0 /ship | Tour + portable adapters; CI green after push of unpushed feat; RP #67 admin-merge | Hard gate cannot see CI until HEAD is on origin; wait for `release` published SBOM |
| 2026-08-16 | Portable first-run | AGENTS.md SoT + thin pointers; GEMINI.md pointer-only; /tour twin in docs/help | Do not add `.agents/agents.md` (second SoT) |
| 2026-08-16 | Coach layer | BEST_PRACTICES + FIRST_30_DAYS + /coach; justfiles optional | Keep just out of CI |
| 2026-08-16 | M37 gap close | verify.sh + env schema + commit-msg + Dockerfile; post hooks implemented but opt-in | Keep `.agent/` as indexes only |
| 2026-08-16 | M36 bootstrap standards | Extended init-project instead of a second generator; 11 engine unit tests; validate-bootstrap --quick green | Full simulate-template-upgrade still the heavy init dry-run |
| 2026-08-16 | v0.18.3 /ship | Autofix + pre-release green; Codex skip; RP #66 admin-merge; Compose BOM 2026.08.00 | Release assets start empty — wait for `release` published SBOM job |
| 2026-08-16 | v0.18.2 /push | RP #63 admin-merge after maintainer gates; HEAD CI already green; no extra prepare commit | Keep Unreleased empty before RP or notes land under `chore` |
| 2026-08-15 | M35 HUMAN open items | Job-scoped workflow tokens; dismissed 65 PinnedDependencies; merged Dependabot #58–#61; radar max 6 | Rebase Dependabot before Feature Gate on stale lockfiles; Scorecard VulnerabilitiesID lags patched HEAD |
| 2026-08-15 | v0.18.1 /push | `resolve-python.sh` now sets a single executable path so `"$PY"` works; RP #62 admin-merge after CI green | Do not set `PY="py -3"` (quoted invoke fails); keep Unreleased empty before RP or notes land under `chore` |
| 2026-08-15 | M35 /audit | Shared `resolve-python.sh` skips Store stub; About gate restores from HEAD; slim Unreleased; UTF-8 LF rules | Do not run `python3` on Windows PATH; leave Scorecard + Dependabot PRs to HUMAN |
| 2026-08-15 | v0.18.0 /ship | M34 thin steals + extract-zip High cleared via `@puppeteer/browsers` 3.2.0; lockfile needed `proxy-agent` 8 for `npm ci`; RP #56 admin-merge | Generate lockfile with Node 22 / `npm ci` locally after overrides; Windows Store `python3` hangs autofix |
| 2026-08-14 | M34 prior-art thin steals | Honesty labels + handoff + Sacred upgrade column without vendoring cousin repos | Keep fail-open hooks labeled; do not claim `/push` blocks `--force` |
| 2026-08-12 | v0.17.0 /ship | Branding kit + pitch README generator; RP #55 admin-merge; CI green on feat commit | Trigger Release workflow for SBOM if assets empty after tag |
| 2026-08-10 | v0.16.0 /ship | Codex + multi-stack autofix in `/prerelease`; fixed About-without Biome stubs; undici/ip-address/nanoid overrides cleared High alerts after push; RP #51 admin-merge | Prefer Git Bash via agent-run on Windows (System32 bash = WSL1 breaks npm); push security lockfile before expecting Dependabot zero |
| 2026-08-01 | v0.15.2 /ship | Cleared High Dependabot mid-ship (js-yaml, brace-expansion, postcss); RP #50 admin-merge after auto-merge wait | Re-check Dependabot after each push before merge-release-please |
| 2026-07-22 | v0.15.0 /ship | RP #37 merged; fixed duplicate CHANGELOG Unreleased + Node 25 vitest localStorage before CI green | Confirm single Unreleased before push; watch GH Dependabot banner vs triage script |
| 2026-07-21 | M33 Cursor feature integration | Native worktrees + permissions + 7 skills + plugin pack + CLI example; commercial docs deepened | Keep pack script globs wholesale when adding skills; residual Auto-review classifier drift |
| 2026-07-12 | v0.14.1 release | /push merged RP #36; fixed Dependabot alert API + FOSS mcp.json gate | Prefer AUTOMERGE_TOKEN over admin merge fallback for RP |
| 2026-07-12 | M32 audit | Caught GITHUB_TOKEN automerge skipping push CI; Git Bash preference for Windows agent-run | Completed via HUMAN automation; GitHub MCP enabled locally |
| 2026-06-13 | v0.6.0 design system | Cross-stack tokens + i18n scaffold | Restore optional-stack CI jobs after large merge |
| 2026-06-30 | Autonomous /build + HUMAN automation | Grouped human section keeps board readable; automation router backlogs failures only | Release Please PR #20 for 0.12.0 needs human merge |
## Template Provenance

- **Source template:** `edwardlthompson/agent-project-bootstrap` (self-maintained)
- **Template version:** `1.13.2` (see `.template-version`)
- **Last update check:** See `.template-update.json`

### Retrospective — 2026-09-10 (M61)

- M61 allideas 161–200 AGENT rows ✅; smoke-sprint passed; archived @ `ca0edfb`. Open PR #106 merge stays HUMAN.
## Milestone 2026-09-11 — /push toward 1.3.0

- Folded Unreleased; pushing main for Release Please #106.
- UnifiedPush ntfy E2E + BroadcastReceiver discovery; HUMAN/ADB waiting automation.
- About lego: Rust CARGO_PKG_VERSION; Python test_about_parity split.

### Retrospective — 2026-10-07 (M65)

- Parent brand: 2D handshake logo + photoreal README splash in `branding/template/` (not synced to GP assets); child `/brand` + splash playbook; Android SplashScreen stub. Keep parent vs child kits separate.

### Retrospective — 2026-10-16 (v1.10.0 /ship)

- M66 shape/preferences/commercial GP shipped; upd must not rewrite CodeQL `@v4` to `vcodeql-bundle-*`; About keyword echo only when `branding/product.json` mode is `product`; axe 4.14 needs accessible name ⊆ visible text on settings nav.

### Retrospective — 2026-11-09 (Argus Parts 1–5)

- Argus foundation: `brand.json` + `app-icon-1024.png`, contract v2, five hygiene gates; rules SoT + `rules.manifest.json`; fleet/briefs planner; YOLO off by default; remote console `enabled: false`. Template does not ship `yolo.on`.

### Retrospective — 2026-11-25 (Iris Sprint 3)

- `@iris/relay-core`: LAN WSS + XSalsa20-Poly1305, LanDiscovery stub, reconnect backoff; `gate_scope` maps `packages/`+`apps/` → node.

### Retrospective — 2026-11-25 (Iris Sprint 4)

- `@iris/adapter-acp`: NDJSON JSON-RPC + FixtureAgent (stream/approval/cancel); `baseUrlOverride` on Iris capabilities.

### Retrospective — 2026-11-30 (Iris Sprint 22)

- Live view and composer rows 1–6 ✅: agent-stream caps removed (host file-change caps kept on purpose), category filter, steady 34 cps typing with Show all, scroll guard in `follow-scroll.js`, composer gap 0, Stop 44 px, edit and tool lines wrap at 360 px. `smoke-sprint --require` passed (6 items).
- Open: `feed.lastId` never advances in `live-edit-ui.js`; Dual pane leaves the Live feed 22 px tall at 360 px; host rebuild and restart and APK/desktop reinstall not done.

### Retrospective — 2026-11-25 (Iris Sprint 5)

- `@iris/adapter-claude`: FOSS ClaudeRuntime/Stub (no proprietary Agent SDK); quota + baseUrlOverride.

### Retrospective — 2026-11-25 (Iris Sprint 6)

- `@iris/thread` NDJSON store + redaction; vitest `@iris/*` aliases.

### Retrospective — 2026-11-25 (Iris Sprint 7)

- `@iris/ledger`: calibration actuals override leg reference; shadow skips.

### Retrospective — 2026-11-25 (Iris Sprint 8)

- `@iris/pool` chrysaor: direct/pool, health, caps, LiteLLM 127.0.0.1 only.

### Retrospective — 2026-11-25 (Iris Sprint 9)

- `@iris/router` stage1 B1 weights, unsure, overrides + fixtures.

### Retrospective — 2026-11-25 (Iris Sprint 10)

- Venice stage2 + policyGate; 400ms abort → unclassified.

### Retrospective — 2026-11-25 (Iris Sprint 11)

- `apps/remote` cost chip + B8 presets; pin survives storage reload.

### Retrospective — 2026-11-25 (Iris Sprint 12)

- `@iris/handoff` quota handoff + resume at next_step boundary.

### Retrospective — 2026-11-25 (Iris Sprint 13 / MVP)

- refresh-benchmarks.mjs + weekly workflow; BENCHMARKS.md seed; MVP cut 0–13.

### Retrospective — 2026-11-25 (Iris Sprint 14)

- `@iris/adapter-antigravity` headless:false; ide_closed → gate skips; routing continues.

### Retrospective — 2026-11-25 (Iris Sprint 15)

- Capacitor `apps/phone`, packaging dry-run stubs, `@iris/wizard` first-run + optional LiteLLM.

### Retrospective — 2026-11-25 (Iris Sprint 16)

- `@iris/plutus` B9 metrics/dominance/card/pool report; apply tap required.

### Retrospective — 2026-11-25 (Iris Sprint 17)

- Router shadow log + SHADOW_GATE=20 before auto; badge/override notes.

### Retrospective — 2026-11-25 (Iris Sprint 18 / post-MVP)

- `@iris/push` APNs/FCM stubs, deep link, background socket → approval thread.

### Retrospective — 2026-12-01 (Iris Sprints 27–29)

- Rows 27, 28 and 30–36 ✅, each with a green watch gate (8 or 10 stages). Row 36 ran its gate twice: once before the README's JDK line was corrected to 21, and once on the final tree. Smoke: `smoke-sprint --sprint "Sprint 28" --require` and `--sprint "Sprint 29" --require` both PASS (exit 0). Sprint 27 fails with `--require` (row 29 is 🔲, held for the owner's OK).
- Feature docs: `docs/features/readme-refresh.md` (new), `prompt-shaping.md`, `claude-usage-meter.md`, `command-parity.md`, `release-celebration.md`, `frontier-ladder-view.md`.
- Gotcha: `agent-run.py` passes its arguments to the script. `watch-agent-gates --help` started a watch run with no `--once`; it printed nothing for about a minute and was stopped with TaskStop. Read a script's options in its source before trying `--help`.
- Gotcha: `packaging/windows/host-watch.ps1` restarts the host from `packages/host/dist/cli.js` whenever port 7842 closes. Stopping the host PID and its cloudflared child is therefore a restart: the watchdog starts the new host within about 10 s, and the new tunnel rewrites `tunnel-gist.json`. Before a stop, check `~/.iris/cli-runs.json`, the host's agent children, and recent writes to `~/.iris/stream/`.
- Gotcha: the APK needs JDK 21 (see Sprint 23). The debug build ran with `JAVA_HOME` at the Adoptium JDK 21 and `--no-daemon`. The installed copies were verified by pulling `base.apk` and comparing SHA-256 with the build.
- Open (owner's OK): row 29 thinking measurement (it spends weekly usage); row 33 live GitHub check; row 25 device smoke on mobile data. Row 26 (stage-2 backoff) is ✅ in COMPLETED_TASKS.md, so the board keeps no row 26. Phone checks for the celebration, ladder, "Sent as" and the gated `/ship` path wait for someone to open the app; it is installed but was not launched.

### Retrospective — 2026-11-30 (Iris Sprint 25 — control-plane security)

- Rows 15–18 done ahead of Sprint 22: challenge-response pairing, sealed control channel, vendored @noble for the PWA, pure-Java crypto for Android. Feature doc: `docs/features/control-plane-security.md`.
- Gotcha: `pnpm --filter @iris/relay-core build` fails at tsup's `--dts` step (TS6307, not caused by this sprint). `tsup --clean` also deletes the declarations that `tsc -b` needs, so after a tsup build run `pnpm exec tsc -b packages/relay-core --force`.
- Gotcha: `apps/phone/android/app/src/main/assets/public` is a gitignored copy of `apps/phone/www`. Run `pnpm exec cap copy android` in `apps/phone` after a PWA change, before building the APK.

### Retrospective — 2026-11-30 (Iris Sprint 24 — Android device feel)

- Rows 11–14 ✅. Diagnosis (row 11): each cold open walked the remote order from the top (Tailscale first, about 8 s, then the tunnel, then LAN). Fix (row 12): the page walks from its last good rung, and the foreground service runs as `remoteMessaging` on Android 15 and later (`dataSync` below). Haptics (row 13): `View.performHapticFeedback` with one kind-to-constant map in `haptics.js`. Device check (row 14): haptics, the screen flag, and a 10-minute background run with no native link drop. Feature docs: `docs/features/android-background-link.md`, `docs/features/android-haptics.md`, `docs/features/keep-awake.md`.
- Evidence split: row 11 came from captures on the build before Sprint 24; rows 12 and 14 came from the new build. Read the row 11 numbers as the old behaviour.
- Gotcha: `logcat -c` drops a service's first pairing line when the clear runs before the capture. Date a service instance from its `dumpsys` createTime, and count its starts with `lastStartId`.
- Open: the 30-second screen-timeout test and the touch-feedback-off haptic check need the owner's OK, since both change system settings. The PIN-locked screen-off case needs the owner to unlock the phone. The six-hour cap and a cold start after a process kill were not run.
- Open: the page and the service keep separate last good rungs. On the phone the page was on LAN and the service on the tunnel; both stayed connected. Sharing one value would simplify it; not changed.
- Open: Play Console needs `remoteMessaging` and `dataSync` declarations before any release.
- Open: `pnpm test` times out at 5 s in `workspace-file.test.ts` and `cli-runtime-idle.test.ts` under full-suite load. Both pass alone, and neither file changed in this sprint. Not fixed here (same as the Sprint 23 open item).

### Milestone — 2026-12-06 (/audit + Feedback usage/Stop/parity)

- Shipped on `cursor/feedback-usage-stop-parity-64b3` / PR #40: Claude CLI `/usage` polling, Venice remaining USD, Android Allow/Deny vibrate+notify, Stop killTree + `userStopped` latch, Antigravity capability sync + gap doc, pipeline feature notes.
- `/audit`: validate-bootstrap/hygiene/readme OK; feedback-inbox empty; open issues none; Iris typecheck/lint OK; `feature-gate --stack multi` fails only on `examples/node` + `examples/web` missing deps (deferred). Dependabot/CodeQL API 403.
- BUILD_PLAN: Feedback sprint note (no F-xxx); local agent lane archived to COMPLETED_TASKS.
- Open: merge PR #38 [HUMAN]; install example deps before multi-stack gate on cold VMs.

### Retrospective — 2026-11-30 (Iris Sprint 23 — settings, desktop and screen)

- Rows 7–10 ✅: settings rows (`.setRow`; hints beside the name in landscape, under it in portrait, hidden below 360 px); desktop Permissions sheet (`desktop-permissions.js`, boot.js wiring only); keep awake (Android `FLAG_KEEP_SCREEN_ON` in `MainActivity`, PWA wake lock in `wake-lock.js`, no Rust fallback); service-worker precache and shell cache v99. Five new test files, 48 tests. The debug APK builds with JDK 21. Feature docs: `docs/features/settings-sheet.md`, `docs/features/keep-awake.md`.
- Gotcha: Gradle needs JDK 21. With `JAVA_HOME` at JDK 17 (this PC's default), `:capacitor-android:compileDebugJavaWithJavac` fails with `invalid source release: 21`. Build with `JAVA_HOME` set to `C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot`. Use `cap copy`, which copies web assets and `capacitor.config.json` only, rather than `cap sync`.
- Gotcha: a background task reported exit 0 when Gradle had failed. Read the `GRADLE_EXIT=` line in the log, not the notice.
- Open: `packages/host/src/devices-proof.test.ts` fails about 1 run in 16. `token.slice(0, 31) + "0"` equals the original token when its last hex digit is `0`; a replacement digit that differs from `token[31]` fixes it. It is a Sprint 25 test and was not changed here. `cli-runtime-idle.test.ts` and `workspace-file.test.ts` time out under full-suite load and pass when run alone.
- Open: the desktop app was not launched, and the built-in pane refuses the wake lock. "Blocked for this app" has no unblock path (UX-001). PWA Web Notifications (`notifyShade` in `boot.js`) send the reply text as the body. The lock-screen rule covers the Android builders, and this predates Sprint 23.
- Process: rows 8–10 shared one gate run, not one per row.

### Milestone — 2026-12-05 (UX-002, dual-pane Files, load-sensitive tests)

- Row UX-002 ✅: the bot page starts on Compact, with a Comfortable / Compact switch (`bots-density.js`, `bots-tab.js`, `css/bots-tab.css`). Dual pane hides Files unless it is the side view (`css/remote-b.css`). Six test files give their slow tests a 60 s timeout, and the `workspace-lock` git timeout went from 3 s to 10 s. The final full run passes (306 files, 2,170 tests); a loaded run earlier passed 2,167. The watch gate reports OK, 10 stages. Not checked on a device.
- Open: the host's `permissions/host.alive.json` rename can fail with EPERM and crash the host (`~/.iris/host-run.err.log`, last seen 2026-12-04 23:28). The host restarted 2026-12-05 08:12 and has not logged it since. Not fixed.
- Open: `apps/phone/www/ladder-snapshot.json` is rewritten at host startup by `scripts/refresh-benchmarks.mjs` when the snapshot is over 24 h old. It shows as a working-tree change. Left in place and not committed.
- Open: the two ADB rows (a live bot exchange, and saving a document through the file picker) are not run. They change data on the test phone, so they wait for the owner's go-ahead.
- Open: cloudflared remote access was rate-limited by Cloudflare. The local host works.
- Open: `release-prep` is not pushed by this session. The remote is at `52c0a2c`, and the local branch has 13 commits the remote does not have. The newest is `8c92a89`, the merge that resolves the PR #34 conflicts. That merge is local only, so the remote head is still `52c0a2c`. PR #34 (into `main`) and PR #29 (release 0.6.0) are both open.
| 2026-12-14 | Desktop/Android remote-control parity (iris_link bridge) | Desktop Tauri `iris_link.rs` shim + Capacitor bridge; `capture_active_window` consolidated as alias of `active_window`; `node_action` dispatch supports `target`, `node_capabilities`, and `ui_*` selector actions; APK built and installed on 2 devices | Bot default reply tier is now `"auto"` (was `"balanced"`, commit 14fa544) — do not re-flag bots-approval tests. `pnpm sync:apps` skips the desktop step while `~/.iris/stream` is fresh (an Iris run in progress); rerun when idle. Legacy `allow-capture-active-window` stays in `capabilities/default.json` while the alias exists |
| 2026-12-20 | Agent Supervisor, SystemOne, Permanent Usage Meters & Live TTS Pace (#94–#110) | Windows `.cmd` safe CLI runner + fault-isolated `snapshotLegs()` + `fastInitialUsage()` + `iris.lastUsage` fallback chip; date+time turn headers; `packages/host/src/supervisor/*` (`pipeline`, `systemone` JEV client + `refresh-jev.mjs`, calibrated routing, `GIT_INDEX_FILE` base/green checkpoints, `R1..Rn` + `finish_turn`, Cross-Model Adversary + mistake memory, Turbo `ask_user` decider, CLI leg wrapper, Pre-Flight/LSP blast-radius/compaction, local profile, Proof Receipt card, 8-trap + 60-case eval suite); Live view `Keep up with text` TTS pacing (1x–3x + skip-ahead) | Any new `.js` under `apps/phone/www/` must be added to `ASSETS` in `apps/phone/www/sw.js` and synced via `pnpm --filter @iris/phone exec cap copy android`. Device smoke on paired Android phone still advised for native `IrisSpeaker` speech-rate changes (#110) |

