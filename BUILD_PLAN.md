# Build Plan

<!-- remaining-tally -->
**Remaining:** AGENT 6 · LOCAL 6 · CLOUD 0 · AUTO 0 · HUMAN 6 · ADB 1 · **13 open**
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
- ❌ [AGENT][LOCAL] Merge release [#65](https://github.com/edwardlthompson/iris/pull/65) (chore(main): release 1.2.0) Blocked 2026-12-19: the owner decided to keep PR #65 open for now. — scope: .
<!-- open-prs-sync:end -->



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


## Incomplete work (inventory 2026-12-20)

Everything still open after the 2026-12-20 merge into main: the live GitHub state, the full test run, the worktrees and the notes. New rows start at #58. Parked items stay in the Backlog (⏸).

**Handoff (2026-12-20).** Main is ahead of `origin/main`; list the unpushed commits with `git log origin/main..main`. Nothing is pushed. PR #65 (release 1.2.0) is open and left as it is. Do not push, delete remote branches, remove the three worktrees that hold uncommitted work, or rebuild and restart the host without the owner's yes. Gates on main: eslint and prettier are clean, `node scripts/typecheck.mjs` passes without emitting, and the node test list passes (62 tests). Vitest has 19 failing files: 16 phone tests (#59, #60), `bot-fail-fast` (#58), `sprint-c` (#59), and `lsp-servers` (#93, intermittent). Next, in order: #64 (guardian hard stop, the top priority for Iris), #58 (bot-fail-fast), #60 (stale phone assertions, after a code-or-test decision for each).

### Tests and gates

- ✅ [AGENT][LOCAL] **#58** `bot-fail-fast`: a chat turn that runs past 240 s is stopped, but a fallback still runs after the stop (the test expects 1 model call, gets 3). A behavior bug, not a flaky timeout. Done 2026-12-19 in f49df47: the count in the test was stale, because a silent model moves to the next candidate after 20 s, by design. The test now asserts the guarantee: no model call or CLI fallback starts after the stop. A fallback after the stop was not reproduced in three cases (a silent stream cut by the cap, a failing attempt then a cut attempt, and the unpinned CLI path). — scope: packages/host/src/bot-fail-fast.test.ts, packages/host/src/bot-*.ts
- ✅ [AGENT][LOCAL] **#59** Eleven test files fail at load with `ReferenceError: window is not defined`: 10 phone files and `sprint-c`. Done 2026-12-20 in ee5ff29: happy-dom 21.0.4 is a root devDependency and the eleven files carry `// @vitest-environment happy-dom`. Three files that fake their own DOM use `vi.stubGlobal`; side-chat's stale assertions follow `getMode().triple` and the View button. All eleven pass. — scope: apps/phone (vitest config), packages/host/src/sprint-c.test.ts
- ✅ [AGENT][LOCAL] **#60** Six phone tests assert old code or old source text: bots-layout-model (tier count 3 vs 4), ladder-plan-model (leg names), command-palette-sheet, ladder-chart-mobile, ladder-chart-shading, ladder-page-bars. For each, decide whether the code or the test is right, and record why. Done 2026-12-19 in 5f592af: the code was right in all six, and the tests were stale. The tier list has four rows; the palette sheet is titled Coding Tools; the legend preference also saves frontierOnly; a Free card keeps its Free band; the page import is on several lines after prettier; the host routes to Codex, so LEG_NAMES names it, and the test lists the seven legs. — scope: apps/phone/src/{bots-layout-model,ladder-plan-model,command-palette-sheet,ladder-chart-mobile,ladder-chart-shading,ladder-page-bars}.test.ts
- ✅ [AGENT][LOCAL] **#61** `pnpm typecheck` is `tsc -b`, which writes into `packages/host/dist`; it overwrote the bundled host entry on 2026-12-12. Make it check without writing. Done 2026-12-20 in d850184: `pnpm typecheck` runs `scripts/typecheck.mjs`, which does `tsc --noEmit -p` on each of the 18 references; no dist file changes. — scope: package.json, scripts/typecheck.mjs
- ✅ [AGENT][LOCAL] **#62** `pnpm lint` fails (`eslint . && prettier --check .`): two unused imports in `packages/host/src/control.ts` (`openCursorRepoNewChat`, `openAntigravityRepoNewChat`), and Prettier flags several host files. Make it green. Done 2026-12-20 in 2b22550: removed the three unused symbols; prettier wrote the 106 flagged files; eslint and prettier --check pass. — scope: packages/host/src
- ✅ [AGENT][LOCAL] **#63** `pnpm test` should isolate `IRIS_HOME` itself. `pool-tools` and `pool-features` read the shared workspace lock, so a clean run needs an empty folder set by hand. Done 2026-12-20 in ce63500: vitest.config.ts sets IRIS_HOME to a fresh temp folder per run when none is set. With it unset, the pool suites pass (30 of 30). — scope: vitest.config.ts

- ✅ [AGENT][LOCAL] **#92** Packaging LiteLLM floor had drifted: packages/pool moved to 1.113.4 in 1022a55, but the Linux and Windows recipes and the packaging test still named 1.113.3. Aligned to 1.113.4 in 1da9992; verify-artifacts passes. — scope: packaging/
- ✅ [AGENT][LOCAL] **#93** `lsp-references` and `lsp-servers` (pyright) fail in the full vitest run and pass when run alone (8 pass, 2 skip). Done 2026-12-20 in baf65f0: under load pyright answered the rename before indexing `use.py`. A rename or reference search now opens the repo's same-language files (up to 200) first. Full run: 605 files pass, 0 fail. — scope: packages/host/src/lsp-references.test.ts, packages/host/src/lsp-servers.test.ts

### Guardian and host

- ✅ [AGENT][LOCAL] **#64** A tool call that fails the same way three times gets a warning note, but the run keeps going. Add a hard stop that ends the run with a report. Test-first. Done 2026-12-19 in 0b57736: the third identical failure ends the run with a report (stopReason guardian_stop), and the model is not called again. A denied call still counts as not failed, because denials belong to the approval flow. — scope: packages/host/src/pool-guard-repeat.ts, packages/host/src/pool-runtime.ts
- ✅ [AGENT][LOCAL] **#65** `node packages/host/dist/cli.js --help` starts a host daemon and fails on port 7842 while the host runs. `--help` should print usage and exit. Test-first. Done 2026-12-20 in ce8e428: --help prints usage and exits before the daemon starts (cli-args.ts, tested). dist/cli.js is not rebuilt: the built CLI gets the fix at the next host build, which needs the owner's yes. — scope: packages/host/src/cli.ts, packages/host/src/cli-args.ts
- ✅ [AGENT][LOCAL] **#66** Pairing timing: `buildUnifiedChat` takes 1.4–3.4 s on the host's main thread (note of 2026-12-13). Confirmed 2026-12-20: the pair reply does not build the chat; it sends `legsSnapshot.peek()` and `pushChat` runs after it. `~/.iris/pair-timing.jsonl` since 2026-12-14 has 2,630 paired replies: median 5 ms, 95th percentile 3.0 s, 99th 6.5 s. Two exceed 8 s (34 s and 1.8 h). Both are far longer than one chat build (at most 3.4 s), which fits the PC sleeping during the pair rather than a slow build. — scope: packages/host/src/unified-chat.ts
- 🔲 [HUMAN] **#67** Decide whether the guardian's strict no-cheaper-fallback rule (`IRIS_EDIT_NO_CHEAPER_FALLBACK=1`) and the local coding floor (`IRIS_LOCAL_CODING_FLOOR=1`) go on. Both are off, so the free local model stays a fallback. — scope: owner decision
- 🔲 [HUMAN] **#68** Confirm the 2026-12-18 pool fixes (retry, path messages, no-change write guard) are in the live host build. Their note says they are not live. A rebuild and restart needs the owner's yes and no live run. — scope: owner action

### Devices and desktop

- 🔲 [ADB] **#69** Install the current 1.1.3 phone build (versionCode 10103) on test phones `8bf09993` and `R52T10C5SEP`. The notes record an install of 1.1.1. Ask before installing. — scope: apps/phone/android (`adb -s <serial>`)
- 🔲 [HUMAN] **#70** Reinstall the desktop app from this build with `pnpm sync:apps`. It force-stops the desktop app, which respawns the host, so it needs the owner's yes and no live run. — scope: owner action

### Branches and worktrees

- ✅ [AGENT][LOCAL] **#71** Merge `origin/fix/pnpm-lockfile-12.25.1` (3 commits: lockfile pinned to pnpm 12.25.1, chat-mirror tests under unittest, a host fix for two replies finishing in the same millisecond). Regenerate the lockfile if the merge conflicts. Decided 2026-12-20, not merged as a branch: its host reply fix (677a680) and chat-mirror test (864cb7e) are already on main, and its lockfile commit (69e44c8) would roll pnpm back from 12.29.0 to 12.25.1. — scope: pnpm-lock.yaml, pnpm-workspace.yaml, packages/host
- ✅ [AGENT][LOCAL] **#72** Merge `origin/dependabot/npm_and_yarn/npm_and_yarn-9f92346e7b`: one npm group bump across 16 directories (zod and esbuild among them). Regenerate lockfiles where it conflicts. Decided 2026-12-20: superseded. The branch's only change is zod `^3.24.1` to `^4.6.6`, and all 16 manifests on main already pin `^4.6.6`, with the lock at 4.6.7. — scope: package.json files, pnpm-lock.yaml, examples lockfiles
- ✅ [AGENT][LOCAL] **#73** Finish or drop the uncommitted cross-spawn override in worktree `iris-row87` (package.json, pnpm-workspace.yaml, pnpm-lock.yaml, scripts/cross-spawn-floor.test.mjs). Commit the code only, not its BUILD_PLAN or NEWS_INBOX edits. Done 2026-12-20 in 08e2a31: main already floors cross-spawn at >=7.1.1, so the guard test is ported and wired into the test list. The worktree's package.json and lockfile edits are not taken. — scope: package.json, pnpm-workspace.yaml, scripts/cross-spawn-floor.test.mjs
- ✅ [AGENT][LOCAL] **#74** Check `origin/sprint/00-bootstrap`: its one unmerged commit (fa46d6c, the template bootstrap). If main already has what it adds, delete the branch. Decided 2026-12-20: superseded. Its 28 files exist on main and the A2 decisions are in main's log. The remote delete waits for the owner's yes. — scope: origin/sprint/00-bootstrap
- ✅ [AGENT][LOCAL] **#75** Clear worktrees `iris-lockfix`, `iris-row87` and `iris-zod` once their work is merged or dropped, and delete their branches. The two `out/` worktrees belong to other programs; leave them. Done 2026-12-20 with the owner's yes: the three worktrees and local branches are removed. Before removal, each worktree's diff, its untracked files, the branch tips and a verified bundle of the three branches were saved in `C:\Users\edwar\iris-recovery-2026-12-20\final-2026-12-20`. — scope: git worktrees
- ✅ [AGENT][LOCAL] **#76** Delete the remote branches whose patches are already in main: `node-dependencies-b1c84c6543`, `minimatch-11.0.10`, `multi-f72a9a7814`, `web-dependencies-3591d60304`, `web-dependencies-f1efe2e58a`. Done 2026-12-20 with the owner's yes: `git cherry` showed every patch already in main. Deleted from origin. Tips: a774024, 872a211, 4655d2f, f6c45bd, ea64cda (full hashes in `remote-branch-tips.txt` in the same recovery folder). — scope: origin branches

### Release and pull requests

- ✅ [HUMAN] **#77** Decide PR #65 (release-please, `chore(main): release 1.2.0`): merge it to cut 1.2.0, or keep it open. Decided 2026-12-19 by the owner: keep PR #65 open for now. Merging it to cut 1.2.0 still needs a separate yes. — scope: PR #65

### Blocked

- ❌ [AGENT][LOCAL] **#78** Tauri 2.13.1 pin is blocked: `tauri-plugin-notification` 2.8.1 pins `tauri-utils ~2.10.2`, but tauri 2.13.1 needs `~2.11.1`. Re-check when a plugin release is out. — scope: apps/desktop/src-tauri/Cargo.toml

### News Bot to-dos still open

- 🔲 [HUMAN] **#79** Study Obsidian 1.16's Markdown Gamepad and mobile UX patterns for Iris note features (P3). — scope: owner decision
- 🔲 [AGENT][LOCAL] **#80** Track Google Messages Web RCS group controls and @mentions for parity planning (P3). — scope: external repo `Google-Messages-For-Desktop`
- 🔲 [HUMAN] **#81** Evaluate Thunderbird 162's Microsoft Graph and delegated mailbox support for the prism-mail connector (P3). — scope: owner decision
- 🔲 [AGENT][LOCAL] **#82** Plan Android 18 lock-screen shortcuts and the Camera1 impact (P3). — scope: external repos `QRaft` and `Lineage Lens`

### Other project

- 🔲 [HUMAN] **#83** AetherFeed (separate repo at `C:\Users\edwar\AetherFeed`, branch main) has 127 uncommitted files. Its own BUILD_PLAN.md tracks its open rows. Decide how to commit them. — scope: not in this repo

### News-bot items still open (from the 2026-12-20 worktree runs)

- ✅ [AGENT][LOCAL] **#84** On Antigravity CLI 1.5.28 or newer, show the opt-in usage indicators (context window, model quota, quota reset) on the phone dial, and confirm startup no longer resumes unrelated agy acp conversations. (P2, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28) Done 2026-12-20: the dial lines are in `apps/phone/www/ag-dial.js` (`agDialIndicators`, gated on 1.5.28), drawn by tools-ui.js, fed by `cliVersion` and `contextPct` from cli-meters.ts, and covered by ag-dial.test.ts. A probe of agy 1.6.1 (initialize, then session/new, with no prompt) got only `available_commands_update` and `usage_update` for the new session, with no replayed history. Iris resumes only the session it stored for the chat (cli-leg-prompt.ts). — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#85** Let the phone branch an Antigravity ACP session after a chosen turn using session/fork and the step messageId added in 1.5.28. (P3, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.28) Confirmed 2026-12-20: the phone action exists. A reply with a `branch` id (sources-claude-iris.ts) gets a ⑂ Branch button (chat-ui.js). boot.js sends `branch_chat` with `atMessageId`, and control.ts forks the next turn there through `pendingBranchAt`. Covered by chat-branch-button.test.ts and cli-leg-prompt.test.ts. — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#86** On Antigravity CLI 1.5.29 or newer, do not send sign-in, sign-out, or plan changes over Remote Control, and reject remote-agent inline attachments above 8 MiB before upload. (P2, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.29) Done 2026-12-19 in bd2dc54: no sign-in and no plan switch is sent to Antigravity 1.5.29 or newer over ACP. The 8 MiB refusal was already in place: cli-media.ts refuses the whole prompt before it is sent, and cli-media.test.ts covers it. Not done: the CLI exempts voice-turn audio clips from the 8 MiB limit, and Iris still refuses them above 8 MiB. Sign-out is not sent over ACP anywhere in this code. — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#87** When Claude Code 2.1.345 or newer asks a question, drop the other actions it planned in that same reply until it decides again with the answer. (P2, https://code.claude.com/docs/en/changelog) Checked 2026-12-19, already on main: stream-json.ts drops the other planned actions once AskUserQuestion appears, and its tests pass. — scope: packages/adapter-claude
- ✅ [AGENT][LOCAL] **#88** Treat Codex 0.176.0 and newer as sending approval requests to the user by default, and keep the live reply when the phone switches Codex threads (0.177.0). (P2, https://github.com/openai/codex/releases/tag/rust-v0.176.0) Done 2026-12-20: Codex's session/request_permission already goes through the approval ladder (cli-leg-run.ts): Turbo allows, other levels ask the phone. Switching chats keeps the live stream; only a repo switch clears it. The new codex-leg.test.ts and live-stream-chat-switch.test.ts cover both. This PC has Codex 0.172.0, so no live 0.176 run was made. — scope: packages/host/src (Codex; no codex adapter package yet)
- ✅ [AGENT][LOCAL] **#89** On Antigravity CLI 1.5.30 or newer, do not treat a saved prefix allow rule as approval for a shell command that sets PATH, HOME, LD_*, DYLD_*, NODE_OPTIONS, PYTHONPATH, GIT_CONFIG*, or GIT_SSH_COMMAND, and read the context-window indicator as a percentage. (P2, https://github.com/google-antigravity/antigravity-cli/releases/tag/1.5.30) Done 2026-12-19 in edfb243: from 1.5.30, an always choice is not taken for a command that sets a risky variable (PATH, HOME, LD_*, DYLD_*, NODE_OPTIONS, PYTHONPATH, GIT_CONFIG*, GIT_SSH_COMMAND), so that request gets a once approval or is cancelled. The context-window reading as a percentage is not part of this change. The client line that applies the rule is covered by typecheck and review only. — scope: packages/adapter-antigravity
- ✅ [AGENT][LOCAL] **#90** On Claude Code 2.1.346 or newer, treat a claude -p exit of 1 as a failed skill prompt, and read a background MCP result over 50,000 characters from the file path instead of inline text. (P2, https://github.com/anthropics/claude-code/releases/tag/v2.1.346) Checked 2026-12-19, already on main: cli-runtime.ts markExitOneFailure marks a submitted result as error:exit-1 on exit 1, and agent-events.ts reads a persisted MCP result from its file. Their tests pass. — scope: packages/adapter-claude
- ❌ [AGENT][LOCAL] **#91** Treat Codex 0.177.3 or newer as defaulting the bundled catalog to GPT-6.3 Astra, including on Bedrock and Vertex. (P2, https://github.com/openai/codex/releases/tag/rust-v0.177.3) Blocked 2026-12-19: this repo has no bundled Codex model catalog, and the Codex leg sets no default model (checked codex-leg.ts and legs.ts). Nothing to change until a catalog exists. — scope: packages/host/src (Codex; no codex adapter package yet)

Already on main, so not added as rows (checked 2026-12-20): Node CI pin 24.24.0; packageManager pnpm 12.29.0; Gradle wrappers 8.14.9 (apps/phone) and 9.9.4 (examples/android); MCP allowlist server-filesystem 2.4.3 and mcp-server-git and mcp-server-fetch 2026.12.11.

### Branch record (2026-12-20)

Checked before any branch was retired. Remote branches are still on origin: deleting them is a push, so it waits for a fresh yes. SHAs are the recovery points.

- `origin/fix/pnpm-lockfile-12.25.1` @ `677a680`: the host reply fix and its test are already on main. `864cb7e` is identical on main. `69e44c8` (lockfile pinned to pnpm 12.25.1) is not merged: main pins pnpm 12.29.0 and a merge would roll that back.
- `origin/dependabot/npm_and_yarn/npm_and_yarn-9f92346e7b` @ `b417bf7`: superseded. Zod is `^4.6.6` in all 16 manifests, and main's lock resolves 4.6.7.
- `origin/sprint/00-bootstrap` @ `fa46d6c`: superseded template snapshot. The A2 bootstrap decisions are in main's `docs/DECISIONS.md`.
- `fix/cross-spawn-override` @ `de9a1e2`: merged into main. The floor is `>=7.1.1` on main, and the guard test is in `08e2a31`.
- Dependabot branches `node-dependencies-b1c84c6543` @ `a7740242`, `minimatch-11.0.10` @ `872a211c`, `multi-f72a9a7814` @ `4655d2f6`, `web-dependencies-3591d60304` @ `f6c45bd8`, `web-dependencies-f1efe2e58a` @ `ea64cda2`: their patches are already on main.
- Worktrees `iris-lockfix` @ `677a680`, `iris-zod` @ `23aafec` and `iris-row87` @ `de9a1e2` hold uncommitted news-bot and cross-spawn edits. Copies are in `C:\Users\edwar\iris-recovery-2026-12-20` (outside the repo). The worktrees stay until the owner says remove.

---

<!-- open-items-sync:begin -->
## Open items (GitHub sync 2026-12-20)

Source: `edwardlthompson/iris`, read live with `gh` on 2026-12-20 after the merge into main. Counts: **0** issues · **1** PR (#65) · **0** open Dependabot alerts. Finished rows are marked ✅ in place.

Legend: 🔲 todo · ✅ done · ❌ blocked. `[AGENT][LOCAL]` = the agent can fix it in this repo. `[HUMAN]` = needs your decision, a merge, or a GitHub setting.

### Open GitHub issues

_None open._

### Open pull requests

- ✅ PR #53, #54 and #57 were merged into main on 2026-12-20. PR #58 was closed, superseded by #65.

### Open Dependabot alerts

- ✅ `unzipper` (high) is fixed: `pnpm-lock.yaml` on main pins 0.12.5. No Dependabot alerts are open.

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
