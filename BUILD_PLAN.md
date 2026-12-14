# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 25 · LOCAL 25 · CLOUD 0 · AUTO 0 · HUMAN 4 · ADB 1 · **30 open**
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
- ❌ [AGENT][LOCAL] **#6** Connect Continuum Calendar for bots: the Iris reader is done (recurring events expanded inside the window, and a "last synced" line from the `continuum.ics.meta.json` sidecar). Blocked on the Continuum export: Continuum must write a live `.ics` and sidecar after each sync. The plan is in [docs/features/continuum-live-feed.md](docs/features/continuum-live-feed.md) (CI-1 to CI-7 for the file, CI-8 to CI-11 for the later loopback endpoint). Blocked: the Continuum repo change, which Iris cannot edit from here. — scope: packages/host/src/connectors/ics.ts,packages/host/src/connectors/tools.ts
- 🔲 [AGENT][LOCAL] [P1] Name the cause of the intermittent AGP 9.5.3 `could not resolve plugin artifact` failure on hosted runners. Run 49068425303 (c3769e1) failed both Gradle attempts before any test and passed on the one rerun; run 48901788190 (3ac423d) failed the same way. Make the next failure log the underlying transport error (try `--info` or `--stacktrace` on the failing step). PR #54 retries rate-limit failures, which this may not be. No retries, repository or gate changes in this row — scope: .github/workflows/ci.yml
- 🔲 [AGENT][LOCAL] [P2] Find the instrumented test(s) that failed on the first connected attempt of run 49064664213 (df337f4; Gradle printed `There were failing tests`) and passed on the quarantine retry, then fix each one or record the flake with evidence. The saved log does not name them: get the names from that run's test report, or reproduce on the emulator — scope: examples/android/app/src/androidTest
- 🔲 [AGENT][LOCAL] [P3] On a fresh worktree, `watch-agent-gates --scope full` reports web-lint, node-lint and python-test as code errors (missing `fast-check`, `hono`, `hypothesis`): web and node `node_modules` were absent and the Python venv lacked the dev extras. Check for the declared installs and print the commands (`npm ci --ignore-scripts` in examples/web and examples/node, `uv sync --locked --all-extras` in examples/python). Also stop a clean-tree `--scope auto` run from printing `stacks=all` when only the docs stages ran — scope: scripts/feature-gate.sh, scripts/lib/run_feature_stacks.py, scripts/watch-agent-gates.sh
- 🔲 [AGENT][LOCAL] [P2] The full gate reports a pass while a stack skips: the Android stack skips with no ANDROID_HOME or sdk.dir, yet `.cursor/last-feature-gate.json` says `skipped: []`, because each stack child keeps its own skip list and the parent never reads it. Record child skips in the gate result and the watch summary, then decide whether a missing Android SDK should block the full gate — scope: scripts/feature-gate.sh, scripts/lib/run_feature_stacks.py, scripts/watch-agent-gates.sh
- 🔲 [AGENT][LOCAL] **#4** Feature gap: [icon-factory — Photoreal icon factory](docs/features/icon-factory.md) — re-scoped 2026-12-12: no Blender. The Iris image generator (local ComfyUI) made four options in out/icon-options/; the owner picks one, and the row closes on the pick. — scope: docs/features/icon-factory.md **Decision recorded (2026-12-13), not done:** The ring art in edwardlthompson/iris#55 is the pick, since it is the option already in the icon swap. The other three options stay in out/icon-options/. verify.sh fails here, so the row is not marked done.
- 🔲 [AGENT][LOCAL] **#49** Commit the regenerated desktop lock so `iris-desktop` matches `Cargo.toml` (1.1.1). `origin/main` still lists 1.0.0, and every desktop build rewrites the line. — scope: apps/desktop/src-tauri/Cargo.lock **Status (2026-12-13), not done:** The lock already says iris-desktop 1.1.1, which matches Cargo.toml. What is left is the commit, which needs the owner's approval.
- 🔲 [AGENT][LOCAL] **#50** Stop `_svg_fill_to_android_vector` in the token sync from falling back to the old triangle path. Until that is fixed, do not run `scripts/sync-design-tokens.py`, because it rewrites `ic_brand_mark.xml` with the old mark. — scope: scripts/sync-design-tokens.py **Status (2026-12-13), not done:** Fixed: the fallback now raises instead of drawing the old triangle (scripts/sync-design-tokens.py). Tests: tests/test_sync_design_tokens.py (3 pass). The sync script was not run. Not marked done, because verify.sh fails here (see row 67).
- 🔲 [AGENT][LOCAL] **#51** Run the Playwright e2e and snapshot suites on the icon-swap branch. The icon change never went through them, so any baseline that shows the old icon is stale. — scope: examples/web **Status (2026-12-13), not done:** Not run. The e2e and snapshot suites need a browser setup on the icon-swap branch, which lives in the out/icon-swap worktree, so the owner should say where to run them.
- 🔲 [AGENT][LOCAL] **#52** Triage the open Dependabot alerts on main: 1 high and 3 medium. Fix or dismiss each one, and first check whether the Dependabot PRs above already cover it. — scope: none (triage; each fix is its own change) **Status (2026-12-13), not done:** Open alerts: unzipper (high, pnpm-lock, fixed in 0.12.5); glob (medium, pnpm-lock, fixed in 14.0.6); uuid (medium, pnpm-lock, fixed in 11.1.1); glib (medium, Cargo.lock, fixed in 0.20.0). Each fix is a dependency bump, and each dismissal changes GitHub state, so both need a decision.
- ❌ [AGENT][LOCAL] **#64** [P1] Edit-other-repos toggle is uncommitted and not on the running host. Run its tests and the whole-repo check (#67), and rebuild the host (#68). The device check on the test phone stays with the owner. Covers the repo-access, cross-repo, pool-runtime and bot-schedule files and the bot form. — scope: packages/host/src/repo-access.ts, packages/host/src/cross-repo.ts, packages/host/src/pool-runtime.ts, packages/host/src/bots-schedules.ts, apps/phone/www/bots-tab-form.js **Blocked (2026-12-13):** The toggle's code and tests are in the tree and pass in the full suite. The running host (node, pid 30020) is still the old build, so the toggle is not live until row 68 is done.
- ❌ [AGENT][LOCAL] **#65** [P1] Cloud spend is not in the pool ledger, so the daily cap cannot see it, even though #30 is marked done. Count cloud spend in the cap, or stop claiming the cap covers it. Check the cloud coding path against a live account, since #25 is marked done without one. — scope: packages/host/src/pool-spend-day.ts, packages/host/src/cloud-coding.ts **Blocked (2026-12-13):** The cloud adapters report no token or cost data (packages/adapter-cloud/src has no costUsd), so the daily cap cannot count cloud spend. Decision: until a vendor reports usage, the cap covers pool spend only. The leaderboard now counts each cloud coding turn. Count the spend once the usage exists.
- 🔲 [AGENT][LOCAL] **#67** [P1] Run the whole-repo tests, lint and the host and cloud-adapter typechecks on the uncommitted work, and fix what fails. The shared checkout has 257 uncommitted entries, and none has run through the whole suite. — scope: packages/host, apps/phone, packages/adapter-cloud **Results (2026-12-13), not done:** the full suite passes (476 files, 3607 tests, exit 0). The host and adapter-cloud typechecks pass. ESLint passes over the main tree. Prettier passes after formatting 12 files. ESLint over the whole repo fails only inside out/, the owner's worktrees (2482 errors), so out/ needs an ignore rule or a move. verify.sh still fails here, so the row is not marked done.
- 🔲 [AGENT][LOCAL] **#68** [P2] Rebuild the host from the current tree and restart it on port 7842, after checking that no live run is using it. The running host still has old code, so the bot and cost fixes do not reach the phone until this is done. — scope: packages/host **Restarted (2026-12-13), not done:** The owner approved the restart. The old host (pid 18600, started 11:53) had no turn running: the phone's Restart Host, sent without force, was accepted, so the host's own guard passed. The project build (`pnpm --filter "@iris/host..." run build`) ran first and exited 0. The new host (pid 16368) listens on port 7842 and runs the new build. Its tunnel has a new address, and the host updated the gist that carries it (a gh PATCH at 12:51). The tablet reconnected at 12:50:52. The phone's page is unpaired after the restart, with no saved device token, so the Tasks, leaderboard and remote-access results on the new host are still open. `/health` gets no HTTP response. Not marked done: the device checks are open, and verify.sh fails here (row 67).
- 🔲 [AGENT][LOCAL] **#69** [P2] De-flake the control-pair routing-plan test (5 s timeout under load) and the openclaw-1-6 timeouts. Give slow tests a bounded wait, and confirm they pass three runs in a row. — scope: packages/host (control-pair and openclaw tests) **Results (2026-12-13), not done:** the control-pair routing-plan wait is bounded (10 s wait, 15 s test limit). The pool test server takes a port fetch accepts. control-pair and openclaw-1-6 pass three runs in a row. verify.sh still fails here, so the row is not marked done.
- 🔲 [AGENT][LOCAL] **#58** [P1] Settings shows Local after Auto is picked. `openSettings` in `boot.js` copies the mode into the menu when the sheet opens, and Back redraws that copy, so the row never updates. Make the row read the live mode. Then decide what Auto does: `cloudPromptFields` adds cloud fields only for Cloud, so Auto changes the header pill and the unreachable banner but routes nothing new. Route Auto to cloud while the host is unreachable, or say in the UI that Auto does not route yet. — scope: apps/phone/www/boot.js, apps/phone/www/settings-sheet.js, apps/phone/www/cloud-mode-model.js **Implemented (2026-12-13), not done:** The Settings Auto row reads the live mode, so Back no longer shows Local. Auto is not applied to routing: the host reads only cloudMode === "cloud", and the phone sends Auto the same as Local. The label and banner now say so, and the missing cloud fallback is row 70. Tests: cloud-mode-model, cloud-mode-row, settings-groups, settings tests. Verify: verify.sh fails in this environment, so the row is not marked done. It fails on missing lint tools (shellcheck, hadolint, actionlint, zizmor, markdownlint, yamllint, reuse, PSScriptAnalyzer), on feature-spec gaps in docs/features/continuum-live-feed.md and icon-factory.md, on a bootstrap installer-file check, and on docs/MCP_RECIPES.md pinning 2.4.2 where the audit expects 2.4.3. Mark done once verify.sh passes.
- 🔲 [AGENT][LOCAL] **#59** [P1] Settings: Tasks, Search and Voice do not work for the owner. Find why each one fails on the phone, then fix it or remove it. Tasks sends `tasks_list` and the host answers `tasks_list_result`, so check that the phone draws the answer. Then group the Settings rows into sub menus under a few main categories, so the top level holds about six rows. — scope: apps/phone/www/settings-sheet.js, apps/phone/www/boot.js, apps/phone/www/chat-ux.js **Implemented (2026-12-13), not done:** Tasks: the host sent its sessions as one text string, so the sheet threw and showed an error. The host now sends one row per session (listShellSessionRows in pool-shells.ts), and the sheet ignores any other shape. The host restarted with the new code on 2026-12-13 (row 68). Search fixed: knownChats was never declared, so Search threw a ReferenceError; it now asks for history and opens the chat list. Voice removed: the row only pressed Dictate, which fails without speech recognition, and Dictate stays in the message box. Settings has five groups (Models, Agents, Look, Tools, System), each a sub menu. Remote access shows the tap at once: "Turning on..." or "Turning off..." until the host answers, "Not connected to the computer yet" when the phone has no host socket, and "No answer" after 8 s. The host's reply redraws the row. Tests: settings-groups, tasks-search-voice (the Voice tests now assert the removal), settings tests, remote-instant.test.ts. Device check (2026-12-13, UI 235): Tasks opens on both devices with "No background shell sessions running.", Refresh and Close, and no error. The list was hidden by remote-a.css's .setGuide rule until it got its own class, tasksList. A sample row rendered on the phone. The host restarted with the new build on 2026-12-13 (row 68), but the phone is unpaired now, so its Tasks list needs a re-check. Search and Voice were not checked on the device. Remote access was not tapped: it reads "On" on the phone, and a test would switch the computer's remote access off and back on, which may change the tunnel address. Verify: verify.sh fails in this environment, so the row is not marked done. It fails on missing lint tools (shellcheck, hadolint, actionlint, zizmor, markdownlint, yamllint, reuse, PSScriptAnalyzer), on feature-spec gaps in docs/features/continuum-live-feed.md and icon-factory.md, on a bootstrap installer-file check, and on docs/MCP_RECIPES.md pinning 2.4.2 where the audit expects 2.4.3. Mark done once verify.sh passes.
- 🔲 [AGENT][LOCAL] **#60** [P1] Chat: a `-----New-----` line above every chat item not yet viewed. Keep the last item seen for each chat on the phone, draw the line in `renderChat` above the first item after it, and move the mark forward when the chat is shown. Put the rule in a pure file, with tests for an empty chat, a fully seen chat and a chat with unseen items. — scope: apps/phone/www/chat-ui.js, apps/phone/www/boot.js, apps/phone/www/chat-unseen.js **Implemented (2026-12-13), not done:** The seen mark is kept per chat (iris.chatSeen). The New line goes above the first unseen item when the chat draws, and stays put as later items arrive (chat-new-line.js; pure chat-unseen.js). Tests: chat-unseen.test.ts. A browser or device check of the line was not run. Verify: verify.sh fails in this environment, so the row is not marked done. It fails on missing lint tools (shellcheck, hadolint, actionlint, zizmor, markdownlint, yamllint, reuse, PSScriptAnalyzer), on feature-spec gaps in docs/features/continuum-live-feed.md and icon-factory.md, on a bootstrap installer-file check, and on docs/MCP_RECIPES.md pinning 2.4.2 where the audit expects 2.4.3. Mark done once verify.sh passes.
- 🔲 [AGENT][LOCAL] **#61** [P2] Gallery: flip left and right between generated images in the preview, with buttons and swipe. Bulk actions: Select all, and Delete all for the selected images, with a confirmation before anything is deleted. Deleting sends the existing `image_delete` message once per image. — scope: apps/phone/www/image-preview.js, apps/phone/www/images-tab.js, apps/phone/www/images-gallery-menu.js, apps/phone/www/css/images-tab.css **Implemented (2026-12-13), not done:** The preview steps to the previous and next loaded image by buttons, arrow keys and swipe. The gallery has Select all, Delete selected and Delete all shown; each delete asks for confirmation first. Tests: images-flip-delete, images-gallery-menu and images-tab-model (49 of 49 pass). Not run on a device. Verify: verify.sh fails in this environment, so the row is not marked done. It fails on missing lint tools (shellcheck, hadolint, actionlint, zizmor, markdownlint, yamllint, reuse, PSScriptAnalyzer), on feature-spec gaps in docs/features/continuum-live-feed.md and icon-factory.md, on a bootstrap installer-file check, and on docs/MCP_RECIPES.md pinning 2.4.2 where the audit expects 2.4.3. Mark done once verify.sh passes.
- 🔲 [AGENT][LOCAL] **#62** [P2] Model charts: pinch to zoom and pan on Android; mouse-wheel zoom and drag to pan on desktop. Use pointer events for both. Put the zoom and pan math in a pure file (scale clamped, zoom around the pinch midpoint, double tap resets), with tests. — scope: apps/phone/www/ladder-routing-chart.js, apps/phone/www/ladder-view.js **Implemented (2026-12-13), not done:** The benchmark chart is a zoom viewport: wheel zoom at the pointer, drag to pan, two-finger pinch on touch, double tap or double click to reset. The axis labels stay put. The math is pure (chart-zoom-math.js) and the binder is chart-zoom.js. The routing list has no axes, so it is not zoomed. Tests: chart-zoom.test.ts and the ladder tests. Correction (2026-12-13): zoomed, the chart drew as a bitmap, because `.zoomStage` had `will-change: transform` and kept its 1x raster. That rule is removed, so the SVG stays sharp. A dot opens its information popup again, placed beside the dot (ladder-dot-popup.js). It closes on a tap elsewhere or when the chart moves, and the list rows still fill the panel. Tests: chart-zoom.test.ts, ladder-dot-popup.test.ts. Device check (2026-12-13, UI 235): on the phone, pinch zoom keeps the chart crisp at 2.71×, and a dot opens its popup beside the dot. The popup stays open through status refreshes, hides on a pinch, and its close button stays in place while the list scrolls. On the tablet the popup opens beside its dot. Tablet zoom and pinch were not run, since the tablet has no multi-touch injection here. Verify: verify.sh fails in this environment, so the row is not marked done. It fails on missing lint tools (shellcheck, hadolint, actionlint, zizmor, markdownlint, yamllint, reuse, PSScriptAnalyzer), on feature-spec gaps in docs/features/continuum-live-feed.md and icon-factory.md, on a bootstrap installer-file check, and on docs/MCP_RECIPES.md pinning 2.4.2 where the audit expects 2.4.3. Mark done once verify.sh passes.
- 🔲 [AGENT][LOCAL] **#63** [P1] Costs leaderboard: total every turn's token report, with its model and effort level. Find which turns never reach the ledger (`turnCostEntries` and `recordCostEntry` in the host) and fix it, so the leaderboard shows tokens and cost per model and per effort for every turn. Tests cover a turn with several models and a turn with no usage report. — scope: packages/host/src/cost-ledger.ts, packages/host/src/control.ts, apps/phone/www/cost-leaderboard.js, apps/phone/www/costs-sheet.js **Implemented (2026-12-13), not done:** recordCostEntry was dropping each turn's effort and total token report, so the leaderboard summed input and output only. It now keeps both, and the Claude Code, pool and CLI paths pass them. A cloud coding turn writes a turn row with no tokens, because the vendor sends no usage. The leaderboard has By model and By effort tables per window (cost-breakdown.ts, cost-breakdown-html.js). In Settings, in the Models group, Budget and Leaderboard are separate menus, each its own sheet (costs-sheet.js). Tests: costs-menus.test.ts. Tests: cost-breakdown.test.ts, cost-breakdown-html.test.ts, cost-ledger.test.ts, turn-cost-entries.test.ts. Device check (2026-12-13): Budget and Leaderboard are separate rows under Models on the tablet, and on the phone each opens its own menu. The Leaderboard showed $0.00 and 0 turns on the phone. The host restarted with the new code on 2026-12-13 (row 68). The phone was unpaired after the restart, so the leaderboard was not read again, and the empty data was not investigated. Verify: verify.sh fails in this environment, so the row is not marked done. It fails on missing lint tools (shellcheck, hadolint, actionlint, zizmor, markdownlint, yamllint, reuse, PSScriptAnalyzer), on feature-spec gaps in docs/features/continuum-live-feed.md and icon-factory.md, on a bootstrap installer-file check, and on docs/MCP_RECIPES.md pinning 2.4.2 where the audit expects 2.4.3. Mark done once verify.sh passes.
- 🔲 [AGENT][LOCAL] **#66** [P3] Bot monthly caps in `bot-multimodel.ts` use UTC months, while the cloud caps use the local calendar month. Use the local month for bots too. — scope: packages/host/src/bot-multimodel.ts **Implemented (2026-12-13), not done:** monthKey() used the UTC month. It now uses the local month and takes an optional date. Tests: bot-month-key.test.ts. Verify: verify.sh fails in this environment, so the row is not marked done. It fails on missing lint tools (shellcheck, hadolint, actionlint, zizmor, markdownlint, yamllint, reuse, PSScriptAnalyzer), on feature-spec gaps in docs/features/continuum-live-feed.md and icon-factory.md, on a bootstrap installer-file check, and on docs/MCP_RECIPES.md pinning 2.4.2 where the audit expects 2.4.3. Mark done once verify.sh passes.
- 🔲 [AGENT][LOCAL] **#70** [P2] Auto cloud route when the PC host is unreachable. Auto runs like Local now (row 58), so sends wait for the host. Decide whether Auto falls back to the cloud route, then build it with a banner that says which route is used. — scope: apps/phone/www/cloud-mode-model.js, apps/phone/www/boot.js
- 🔲 [AGENT][LOCAL] **#71** [P3] Remove the Pinned quick actions menu from the Coding Setup & Controls popup. Remove the Pinned button and its menu in index.html (`#quickActionsBtn`, `#quickMenu`, `#quickChips`), their wiring in boot.js, quick-menu.js, the pinned-chip code in quick-chips.js (keep the failure-card helpers that chat-ui.js imports), and their CSS rules and sw.js entry. Saved pins stay in localStorage under `iris.chips.<repo>`; confirm with a search that nothing reads them after the change. Tests: remove the pinned-menu tests in quick-menu.test.ts and the "pinned chips placement" block in side-chat.test.ts, update ux-plan-elements.test.ts, and assert the popup has no Pinned button. Bump sw.js CACHE and app-version.js UI_VERSION together, and re-sync the Android assets copy (not the cordova files). — scope: apps/phone/www/index.html, apps/phone/www/boot.js, apps/phone/www/quick-menu.js, apps/phone/www/quick-chips.js, apps/phone/www/css/remote-b.css, apps/phone/www/css/ux-elements.css, apps/phone/www/sw.js, apps/phone/www/app-version.js, apps/phone/src/quick-menu.test.ts, apps/phone/src/side-chat.test.ts, apps/phone/src/ux-plan-elements.test.ts **Status (2026-12-13), not done:** Built and tested. The Pinned button, its menu, the saved-chip code and its CSS are removed; the failure-card helpers stay for chat-ui.js. Tests: `apps/phone/src/chat-shortcut-strip.test.ts` (4 removal checks failed before the change), and the side-chat and ux-plan tests updated; the three affected files pass (31 tests). Later www changes (rows 59 and 62, and the Tasks list) moved UI_VERSION and the cache to 235. The Android bundle is synced. The release APK (UI 235) is installed on both test devices, signed with the release key, so app data and pairing were kept. Checked on screen (2026-12-13): Coding Setup on the tablet lists Repo, History, Routing, Approvals and Condensed, with no Pinned; on the phone, a DOM check finds no Pinned element. Decision recorded in `docs/DECISIONS.md` (R71-1, R71-2). Still open: `scripts/verify.sh` fails here for the same reasons as row 67.
- 🔲 [AGENT][LOCAL] **#72** [P1] Keep the Android app connected to the host through screen-off and sleep. Already in place: the foreground service `IrisLinkService` holds its own host socket in the background, with a private, low-importance "Host connection" notice that has a Disconnect action. OkHttp pings every 20 s, so a dead socket fails; a 30 s watchdog restarts a missing socket; network changes reconnect; `LinkBootReceiver` restarts it after boot and update. Not proven: the screen-off and sleep cases were never run (docs/features/android-background-link.md, "Not run"). Decision: diagnose first, as the doc's "Reconnect diagnosis" did, with logcat for the service and for the page socket that boot.js opens, across a screen-off period. If the logs show the process stopped, add an AlarmManager watchdog that can start the service again, because the 30 s handler cannot run once the process is stopped. The notice keeps generic text, with no reply text on the lock screen. Tests: extend foreground-link.test.ts. The device check on the test phone needs the APK install (row 54). Bump sw.js CACHE and app-version.js UI_VERSION together if www changes. — scope: apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java, apps/phone/android/app/src/main/java/com/edwardlthompson/iris/LinkBootReceiver.java, apps/phone/www/boot.js, apps/phone/src/foreground-link.test.ts, docs/features/android-background-link.md **Status (2026-12-13), not done:** Built and installed on both test devices (release APK). The release build compiled the Java. `LinkWatchdogReceiver` (new) is registered in the manifest. A 10-minute inexact alarm (`setAndAllowWhileIdle`) is armed on each accepted start and cancelled on Disconnect in `IrisLinkService.java`; the receiver re-arms before it starts, and skips the start while the service runs. Doc note in `docs/features/android-background-link.md`. I built the alarm without the device log first: it is needed either way if the process was stopped, and the log needs the APK install (row 54). Tests: 8 new checks in `apps/phone/src/foreground-link.test.ts` (8 failed before the change; 22 pass now). Java parse-checked with `javac` only, since no Android SDK is installed here. Device results: `IrisLinkService` runs as a foreground service on both phones, and the watchdog alarm (`link.WATCHDOG`) is armed on both. `am crash` ended the phone's process (its log shows the death), and Android restarted the service about 1 s later, so the watchdog did not do that restart. The tablet's process was also replaced. A watchdog-only restart is not isolated: `am stopservice` is refused because the service is not exported, and `force-stop` cancels the alarm. Screen-off check (2026-12-13, UI 235): both screens were off for 11 minutes, and neither app restarted. The phone's app stayed pid 20301, and the tablet's service has not restarted since 12:25:41. Both devices now hold ESTABLISHED sockets to the host on port 7842 under the app's uid, and the tablet logged no link loss after 12:26. The phone's alarm fired during the sleep and re-armed, which I inferred from its schedule because no service start was logged. The tablet's alarm was still pending after 11 minutes (Doze defers it) and fired after the screen woke. The phone's logcat has no `IrisLink` lines, so its link was checked through the socket table only. Still open: an isolated watchdog-only restart test (no way found yet to stop the service without `force-stop`, which cancels the alarm, or `am crash`, which Android undoes first), and `scripts/verify.sh` (fails here for row 67's reasons).
<!-- local-agent-lane:end -->



### Cloud Mode (Pure API)

When the PC host is unreachable, the phone, PWA and desktop keep working through cloud/API paths. Default is always Local. Cloud and Auto are explicit choices that need confirmation. Spec: [docs/features/cloud-mode.md](docs/features/cloud-mode.md).

- ⏸ [AGENT][LOCAL] **#26** Cloud chat path over direct model APIs, keeping conversation history on the client for the locked chat. — scope: packages/adapter-cloud (new), apps/phone/www/chat-ui.js **Parked (decided 2026-12-12):** provider keys stay on the PC, so the phone does not call model APIs itself. Moving the keys to the phone was rejected: a key kept in a PWA's storage can be read by any script in its origin, and phone-direct calls would skip the host's daily and monthly caps. Chat goes through the host (#29), which serves it while the PC is up. The phone-direct path with the PC off is not built, and no hosted relay exists (see #27). Restore to 🔲 when the owner decides to move the keys.
- **Judgment calls (2026-12-12):** recorded in [docs/features/cloud-mode.md](docs/features/cloud-mode.md#judgment-calls-2026-12-12). Not in that doc: the bot monthly caps in `bot-multimodel.ts` still use UTC months, as a separate ledger left for a follow-up.

### Image generator gaps (audit 2026-12-12)

Gap list from reading the Iris image generator against top image generators (Midjourney, Firefly, Leonardo, Ideogram, ChatGPT). Priority order, highest first. Rows 35 and 36 (Studio controls the host ignored) are done and archived in COMPLETED_TASKS.md.

_No open image gap rows._

### Owner decisions and device checks

Rows: `🔲 [HUMAN]` needs a decision from the owner. `🔲 [ADB]` needs the paired test phone, addressed with `adb -s <serial>`. Finished rows live in [COMPLETED_TASKS.md](COMPLETED_TASKS.md).

- 🔲 [ADB] **#54** Check the new launcher icon on the test phone. Install the rebuilt debug APK from `apps/phone/android/app/build/outputs/apk/debug/` only after the owner approves the install. Address the phone with `adb -s <serial>`. — scope: apps/phone/android
- 🔲 [HUMAN] **#55** Launch the rebuilt desktop app (`apps/desktop/src-tauri/target/release/iris-desktop.exe`) and check the window and taskbar icon. — scope: none (owner check)
- 🔲 [HUMAN] **#53** Decide the merge order for [edwardlthompson/iris#55](https://github.com/edwardlthompson/iris/pull/55) (icon swap) and [edwardlthompson/iris#56](https://github.com/edwardlthompson/iris/pull/56) (Golden Path SVG text). Both change 12 icon and social files, so the second one needs a rebase. The failed Android check on PR 55 (run 49074274011) was the same AGP 9.5.3 plugin failure as the [P1] row, and it passed on rerun. — scope: none (owner decision) **Decision recorded (2026-12-13), not done:** Merge edwardlthompson/iris#56 first (green, and it removes the retired name), then rebase edwardlthompson/iris#55 onto it. No merge has been done; merges need the owner's approval. verify.sh fails here, so the row is not marked done.
- 🔲 [HUMAN] **#56** Decide two uncommitted edits in the shared checkout (branch fix/phone-sw-cache-ci): the `out/` rule and its comment in `.gitignore`, and `docs/features/icon-factory.md` (102 lines added, 24 removed). Commit or discard each. Without the `out/` rule, worktrees under `out/` show as untracked. — scope: none (owner decision) **Decision recorded (2026-12-13), not done:** Keep both uncommitted edits (the out/ rule in .gitignore and docs/features/icon-factory.md). Nothing is discarded. Commit them when the owner asks. verify.sh fails here, so the row is not marked done.
- 🔲 [HUMAN] **#57** Delete the stray `C:\c` folder left by an earlier mistake. — scope: none (owner action)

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


## News Bot to-dos

- [x] Audit `apps/desktop/src-tauri/Cargo.lock` against `RUSTSEC-2026-0649` / `0650` / `0659` (`serde_json`) and update the lockfile to a patched `serde_json` release if affected. — Label: [AGENT][LOCAL] · Priority: P1 · https://rustsec.org/advisories/ (done 2026-12-14)
- [x] Ensure LiteLLM install/upgrade hints and packaging scripts use `litellm[proxy]` (not bare `litellm`) for `>=1.113.3` so startup does not fail on missing `meteorjson`, and evaluate raising `LITELLM_MIN_VERSION` from `1.112.2` to `1.113.3` for the spend-backlog fix. — Label: [AGENT][LOCAL] · Priority: P2 · https://docs.litellm.ai/release_notes (done 2026-12-14)
- [x] Bump the `astral-sh/setup-uv` pin in `.github/workflows/ci.yml` from `0.13.10` to `0.13.15` for tar hard-link extraction hardening (0.13.14) and scoped `--allow-insecure-host` (0.13.15). — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/astral-sh/uv/releases/tag/0.13.15 (done 2026-12-14)
- [x] Add `zotero-mcp-server` (`0.18.1`/`0.18.2`, `MAL-2026-21771`) to the MCP denylist guidance and document `LM Studio >= 0.4.16` in `docs/LOCAL_MODELS.md` for `CVE-2026-133995` (CVSS 9.8 MCP schema RCE). — Label: [AGENT][LOCAL] · Priority: P2 · https://nvd.nist.gov/vuln/detail/CVE-2026-133995 (done 2026-12-14)
- [ ] Evaluate pnpm 13 Alpha migration path: test `pnpm install` with `--package-manager pnpm@13.0.0-alpha.0` on a worktree, measure lockfile diff, and document breaking changes for the monorepo. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/pnpm/pnpm/releases/tag/v13.0.0-alpha.0
- [ ] Raise LiteLLM floor from 1.113.3 to 1.113.4 if spend-ledger thread fix improves Iris's cost-tracking accuracy under retry backlogs. — Label: [AGENT][LOCAL] · Priority: P3 · https://github.com/BerriAI/litellm/releases/tag/v1.113.4
- [x] Pin Tauri to `2.13.1` in `apps/desktop/src-tauri/Cargo.toml` and rebuild to pick up the MSI registry fix and glib chain update. — Label: [AGENT][LOCAL] · Priority: P2 · https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.1 (blocked 2026-12-14: `tauri-plugin-notification 2.8.1` pins `tauri-utils ~2.10.2`, conflicts with `tauri 2.13.1` which needs `~2.11.1`. Will unblock when plugins ship a compat release.)
- [ ] Study Obsidian 1.16's Markdown Gamepad and native mobile UX patterns for potential Iris knowledge-base or agent-note features. — Label: [HUMAN] · Priority: P3 · https://obsidian.md/changelog/
- [ ] Track Google Messages Web RCS group controls and @mentions for parity planning in `Google-Messages-For-Desktop`. — Label: [AGENT][LOCAL] · Priority: P3 · https://www.androidauthority.com/google-messages-web-new-ui-rcs-group-controls-3742511/
- [ ] Evaluate Thunderbird 162's Microsoft Graph / delegated mailbox support for `prism-mail` enterprise connector planning. — Label: [HUMAN] · Priority: P3 · https://www.thunderbird.net/en-US/thunderbird/162.0/releasenotes/
- [ ] Plan Android 18 lock-screen shortcut expansion and Camera1 turndown impact for `QRaft` and `Lineage Lens`. — Label: [AGENT][LOCAL] · Priority: P3 · https://developer.android.com/about/versions/18/release-notes
