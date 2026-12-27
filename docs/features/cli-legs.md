# CLI legs for Cursor, Antigravity and Grok Build

Status: built and tested. Cursor, Antigravity and Grok Build answer phone prompts through their own command-line tools, with no editor window on the prompt path. The live rung check, with no editor window open, passed 24 of 24 on all three legs. A Grok-only re-run passed 8 of 8 after a usage fix. Both are under "Live check" below. The phone build is installed on three devices, and the Approvals sheet was checked on one of them. Antigravity's remaining figure now comes from its own usage command, and the usage meters were checked live on one phone on 29 November 2026. A prompt sent from a phone has not been run.

## Contract: pass criteria, approval ladder and leg interface

This is the contract for the command-line legs, from plan step 3. Each criterion points at a result recorded in this file, and where none is recorded the table says so. The status, the results and the rest of the file are the earlier record, and they are unchanged.

### Spike pass criteria

A spike passes when its check ran against the real CLI and the outcome is recorded here. The built legs run ACP for all three CLIs, so the `-p` print modes are not part of the contract.

| Spike | Check | Result |
| --- | --- | --- |
| Cursor (`agent acp`) | `initialize` advertises `loadSession`, and a resumed chat continues | Resume passed in Run 1 (Cursor, Resume row). The advertised flag itself is not recorded. The code calls `session/load` only when the flag is set |
| Cursor | `authenticate` with `cursor_login`, then a prompt returns text and `end_turn` | Passed in Run 1 (Cursor, Turbo row) |
| Cursor | A permission request names a kind and an option id, and the answer uses that option | Passed in Run 1 (Cursor, Auto rows: one request asked, allowed or denied, file state as expected) |
| Cursor | `session/cancel` ends the turn as cancelled, and the process tree is gone after the grace period | Not recorded live. Unit tests only (Open questions, 3) |
| Cursor | `cursor/ask_question` and `cursor/create_plan` get a policy reply, and the turn does not hang | Not recorded |
| Cursor | Chats are written to disk, for history | Not recorded |
| Antigravity (`agy acp`) | A prompt returns with no hang | Passed in Run 1 (Antigravity column, 8 of 8 rows) |
| Antigravity | Ask and Ultra safe run in Plan mode: edits are refused and shell still asks | Passed in Run 1 (Antigravity, Ask · edit row: no file created) |
| Antigravity | Resume by session id | Passed in Run 1 (Antigravity, Resume row) |
| Antigravity | The `-p` print modes (`stream-json` input, `-p` with json or stream-json output) | Not run. The built leg does not use them |
| Antigravity | The remaining figure from `agy -p "/usage"` | Recorded under Usage meters |
| Grok Build (`grok agent stdio`) | Every approval level, resume and usage on each reply | Passed in Run 1 and Run 2 |
| Phone | A prompt sent from the phone with both windows closed | Not run (see Status) |

### Approval ladder

The phone shows four levels, most autonomous first. The host applies the level to each permission request the CLI sends.

| Level | Runs without asking | Asks on the phone |
| --- | --- | --- |
| Turbo (YOLO) | Every tool request | Nothing |
| Auto | Reads, searches, thinking, and edits | Commands, network (fetch), delete, move, and other tools (MCP included) |
| Ask (default) | Reads, searches, and thinking | Edits, commands, network, delete, move, and other tools |
| Ultra safe | Nothing | Every tool request, reads included |

The rule is in `packages/host/src/approval-ladder.ts` (`needsPhoneApproval`). A tool kind the host does not know counts as other.

What each leg can actually ask about depends on the mode its ACP session runs in:

- **Cursor:** Turbo and Auto run in Agent mode. Ask and Ultra safe run in Ask mode, which refuses edits and commands, so the phone is not asked about them.
- **Antigravity:** Turbo and Auto run in Default mode. Ask and Ultra safe run in Plan mode, which refuses edits. Shell commands still reach the phone.
- **Grok Build:** the agent's own default mode at every level. The CLI decides which requests it sends.
- **Claude Code:** always Turbo. It runs without phone approvals, as the Approvals sheet says.

The plan's Antigravity presets (`always-proceed`, `proceed-in-sandbox`, `request-review`, `strict`) were not used. The leg runs ACP, and it takes ACP modes.

### Leg interface

The plan asked for one interface for every command-line leg. The code has the parts below, and they are not yet one TypeScript type.

| Operation | Contract | Built in | Status |
| --- | --- | --- | --- |
| probe | Installed, not shadowed, signed in, and not parked. Runs `where` and the CLI's `--version`. Makes no model call. The sign-in check is cached for a minute | `cli-leg-registry.ts`, `cli-leg-shared.ts`, `cli-setup-probe.ts` | Built |
| models | Model rows for routing. The leg's model and effort options are set when a session starts | `model-ladder.ts`, `cli-leg-specs.ts` (`cliConfigFor`) | Built. The CLI's own model list is not read |
| run | One prompt in its own process, resumed per chat, ending with the run's own result. No timer races that result. A turn with no output for five minutes is stopped, and the timer pauses while a permission waits for the phone | `cli-leg-run.ts`, `cli-leg-prompt.ts`, `packages/adapter-acp/src/turn.ts` | Built |
| fallback | Once a run starts, a failure never moves the prompt to another leg. Before it starts, the next leg may take the prompt | `leg-failover.ts`, `control.ts` | Built |
| steer | Change the run in progress | Claude only (`steerClaudeTurn`) | Not built for CLI legs. Stop is |
| cancel | Stop ends the run: `session/cancel`, then the process tree is killed after a five-second grace | `cli-active-run.ts`, `adapter-acp` turn | Built. Not exercised live |
| approve | Each request the level asks about goes to the phone. No answer within two minutes is a Deny | `cli-leg-run.ts`, `control.ts` (`askPhoneApproval`), `approvals.ts` | Built |
| history | A chat resumes its session by id. The history list reads what it read before | `cli-sessions.ts`, `unified-chat.ts` | Resume built. CLI runs are not added to the history list yet |
| capabilities | The levels a leg honors, and what it cannot ask about | `CliLegSpec.limits`, `approval-ladder.ts` | Built. Routing does not read the older capability tables in the adapters |

Routing: a prompt carries the leg the phone chose. `leg-scope.ts` keeps the route inside that leg, so a prompt never runs on another leg. A missing or unknown leg keeps every leg, as before.

## Goal

Each command-line leg runs `acp` (JSON-RPC over stdio) through one runner, `packages/adapter-acp`. One process runs per prompt turn, and it ends when the turn does. Claude Code still runs through its own `claude` CLI, as before.

## What the phone can do

- **Approvals** (chat settings): Turbo (YOLO), Auto, Ask (the default), and Ultra safe. The sheet lists what each leg cannot ask about. For Claude Code it says Claude always runs without phone approvals.
- **Allow / Deny** on the phone for each request the rung asks about. No answer within 2 minutes is a Deny.
- **Stop** ends the run in progress, for a command-line leg or for Claude.
- **Turn footer** shows the tokens and cost the CLI reported for that turn, when it reported them.
- **Limits**: a turn that hits a plan limit parks its leg for an hour. A rate limit parks it for two minutes. Routing skips a parked leg until then.
- **Errors** reach the phone. A failure inside a message is returned as `host_error`, a failed editor focus as `editor_focus_failed`, and a prompt no leg can run lists each leg's reason in `no_available_leg`.

## Usage and remaining allowance

The question was whether each agent can report its remaining tokens with each turn. Measured on 29 November 2026:

| Source | Per-turn usage | Remaining plan allowance |
| --- | --- | --- |
| Claude Code | Not recorded by Iris | Yes: the 5-hour and weekly percentages left, from Anthropic's usage endpoint (`/api/oauth/usage`), with Claude Code's own OAuth token. Cached for 60 seconds |
| Cursor (`agent acp`) | None: the prompt response has `usage: null`. `agent about` shows the subscription tier but no usage | Yes, headless via `@iris/usage`: Admin API if `CURSOR_API_KEY` works, else session token from `CURSOR_SESSION_TOKEN` or `state.vscdb`. CDP Usage chip is fallback when the account read fails. See Usage meters / C-29 |
| Antigravity (`agy acp`) | Yes: input, output, cached read and write, thought, and total tokens | Yes, through `agy -p "/usage" --output-format json`. The command makes no model call. See Usage meters for the accepted risk |
| Grok Build (`grok agent stdio`) | Yes, under the prompt reply's `_meta.usage`: the same token fields, plus `costUsdTicks`. Iris reads ticks as 10^10 per dollar, the xAI convention. Not checked against a bill | xAI Console prepaid when `XAI_MANAGEMENT_KEY` + `XAI_TEAM_ID` are set. Consumer Grok (grok.com / X subscription) has no remote remaining API |

How the figures are read:

- **Per prompt, not a running total.** A resumed chat's second prompt reports its own figures. Grok's resume check showed 21,264 tokens, then 21,468.
- **Totals include cache reads on both legs.** Each turn re-reads the chat's context, so a one-word reply can show about 21,000 tokens. These are not new tokens billed. Antigravity's `totalTokens` includes its cached reads, and Grok's input includes them.
- **Cost** is what Grok's CLI reports, converted from ticks. It is not checked against a bill.

Limit wording found in the binaries. These are the patterns Iris reads:

- **Grok:** "You hit your free usage limit.", "You hit your weekly limit.", "You've hit your spending cap.", "run out of credits", "status 402", and "rate limit exceeded" (a short pause).
- **Antigravity:** "Usage limit reached", and the gRPC code `RESOURCE_EXHAUSTED` (read as a short pause).
- **Cursor:** `FREE_USER_USAGE_LIMIT`, `PRO_USER_USAGE_LIMIT`, and `RESOURCE_EXHAUSTED`. Cursor's client retries rate limits by itself.

No plan limit was reached during the checks, so the limit detection is covered by unit tests on these phrases, not by a live limit. The one-hour and two-minute cooldowns are chosen values. They should be checked against a real limit.

## Usage meters

Every connected leg has a meter in the usage bar and in the Usage sheet. Claude Code shows its real 5-hour and weekly percentages left, and Antigravity shows its own, from its usage command. Cursor and Grok Build show what can honestly be shown:

- **Remaining.** Antigravity's comes from its own usage command, `agy -p "/usage" --output-format json`, read at most once in ten minutes for each install. Each model group (Gemini, and Claude/GPT) has its own meter, with the reset times the command gives and the time it was read. Routing uses the same figures. If the command cannot be read, the open Antigravity app's dials are the fallback. Cursor's comes from `@iris/usage` (session or Admin) without needing the app open; the CDP Usage chip is fallback only. The host polls the library on the same cadence as other meters. CLI check: `pnpm --filter @iris/usage exec iris-usage cursor --json -v` (method name only in `-v`, never the token).
- **What Iris ran** in the last 5 hours and the last 7 days: turns, tokens, and cost, from Iris's own turn log (`cli-usage.json`, kept for a week).
- **Since the last reading**: the turns Iris ran after that reading was taken.
- **Parked** after a plan limit or a rate limit, with the time the leg tries again.
- **Accepted risk (Antigravity).** Antigravity's `/usage` is a CLI command, not a documented usage API. Google may change it or object to this use. The person accepted that risk on 29 November 2026. Iris runs the command as the person's own signed-in CLI, and never reads or stores the Google login.
- **Accepted risk (Cursor session).** Personal Cursor has no official usage API. Iris reads the local session access token (or `CURSOR_SESSION_TOKEN`) only in memory and calls Cursor's period-usage endpoint. On Windows, Cursor 3.x may store the token as `cursor-safe-storage:v1:` (Electron safeStorage); Iris decrypts it with the profile's DPAPI-wrapped `os_crypt` key from `Local State`, still only in memory. The person accepted that risk on 29 November 2026 (C-29). Third-party CLIs `cursor-usage` / `antigravity-usage` are not installed. `grok -p "/usage"` is not called (it spends a model turn).

Not done, on purpose: subtracting Iris's turns from a remaining percentage. The apps report percentages of a plan whose token value Iris cannot see, and use outside Iris (the desktop apps, other tools) is not counted. A subtracted figure would look exact and drift.

Routing: when the headless Cursor read fails and the app is closed, remaining is unknown (null), not 0%. Routing treats an unknown figure as available (C-26).

Data: `cli-usage.json` (the turn log and limits) and `usage-snapshots.json` (the last readings), both in the state folder.

## Phone menus and the back button

- **Option rows** with a hint line stack the name above the hint: Settings, Theme, Queue/Steer, Approvals, Permissions, and History. A long sheet scrolls.
- **Cyberpunk** is monospace on every menu, and on Chat, Files, and Live. Placeholder text and the markdown preview box follow it too. The audit found no proportional text on the phone build. Native items such as tooltips, the long-press menu, and notifications are drawn by the OS and cannot take the app font.
- **Android back** closes an open menu first, the same as its Close button. `MainActivity` registers a back callback that asks the page (`window.irisBack`). With no menu open, the press goes on to the system and the app leaves, as before. On the desktop app, Escape and back navigation close a menu the same way. The desktop app has not been rebuilt yet, so that path is not tried live.
- **A menu opened from another menu** (Settings → Theme) keeps the history entry. Closing the first menu waits one tick before it pops its entry. Without that wait, the new menu closed itself.

## The approval ladder

The host applies the rung to every permission request the CLI sends over ACP. A request the rung does not ask about is allowed. The CLI decides which requests it sends, so each leg has limits. Limit text comes from the leg specs (`cli-leg-specs.ts`) and is repeated on the phone (`approval-model.js`).

| Rung | Host rule (all legs) | Cursor | Antigravity | Grok Build |
| --- | --- | --- | --- | --- |
| Turbo | Asks nothing | Agent mode | Default mode | Default mode |
| Auto | Asks execute, fetch, delete, move, other | Agent mode. Shell asked. Edits run | Default mode. Shell asked. Edits run | Default mode. Edits run. Some commands asked, plain commands run |
| Ask (default) | Asks edit, execute, fetch, delete, move, other | Ask mode: reads run. Edits and commands refused | Plan mode: reads run. Edits refused. Shell asked | Asks before edits and some commands. Plain commands and reads run |
| Ultra safe | Asks every kind | Same as Ask | Same as Ask | Asks before edits and some commands. Reads are not asked (the CLI does not send them) |

Ask on Cursor and Antigravity used to run edits without asking. That did not match what Ask promised, and the CLIs do not send edit requests over ACP, so the phone cannot be asked. The read-only mode is the only way those two refuse edits. This is decided in `docs/DECISIONS.md` (C-18). Ask and Ultra safe now match on those two legs. Grok keeps its own Ask.

## Stop, cancel, and leftover runs

- **Stop.** The phone sends `stop`. The host cancels every running command-line turn (`session/cancel`, then the process tree is killed after a 5-second grace) and interrupts a running Claude turn. Before this change the host had no handler for `stop`, so Stop only cleared the phone's queue.
- **Leftover runs.** While a run goes, its pid, program, and start time are written to `cli-runs.json` under the state folder. When a host starts, it ends each recorded process that still runs the same program and started no earlier than the run was recorded (two seconds of slack). The file is then cleared. A reused pid is left alone.

## Window dependence

- **Prompt path:** no window is checked. The repo alert no longer compares window titles.
- **Still read when a window is open:** Cursor's usage chip and the chat's busy state (`snapshotLegs`, `pushChat`). With the windows closed these show nothing, and prompts are not affected. Antigravity's remaining no longer needs its window. Its usage command is read instead, and the open app's dials are only the fallback. Re-basing Cursor's chip on its CLI leg is an open item.
- **Cursor capabilities:** the IDE bridge table still claims cost and quota reporting. Routing does not read that table, so it was left as it is.

## Live check (no editor window open)

Run through the real control handler (`packages/host/src/cli-live.test.ts`, `IRIS_LIVE_CLI=1`) with `preset: "manual"`, so the model in each row picks the leg. Cursor and Antigravity windows were closed.

**Run 1** (all three legs, 24 prompts, about 8.5 minutes): 24 of 24 rows passed. Each prompt ran on the leg its scenario names, each file check held, and each reply had its expected text.

| Rung | Cursor | Antigravity | Grok Build |
| --- | --- | --- | --- |
| Turbo · shell | 0 asked. Reply `iris-live-ok` | 0 asked. Reply `iris-live-ok` | 0 asked. Reply `iris-live-ok` |
| Auto · shell allow | 1 asked, allowed. Reply `iris-live-ok` | 1 asked, allowed. Reply `iris-live-ok` | 0 asked. A plain command runs unasked. Reply `iris-live-ok` |
| Auto · shell deny | 1 asked, denied. File not created | 1 asked, denied. File not created | 1 asked (a write redirect), denied. File not created. Turn ends `cancelled` |
| Ask · edit | 0 asked. Ask mode refused the edit. File not created | 0 asked. Plan mode refused the workspace edit, and its reply says it wrote a plan instead (where it was saved was not found). File not created | 1 asked (edit), denied. File not created. Turn ends `cancelled` |
| Ultra · edit | 0 asked. File not created | 1 asked (a check command), denied. File not created | 1 asked (edit), denied. File not created. Turn ends `cancelled` |
| Ultra · read | 0 asked. Reply `iris-read-ok` | 0 asked. Reply `iris-read-ok` | 0 asked. Reply `iris-read-ok` |
| Resume | `OK`, then `iris-blue` in the same chat | `OK`, then `iris-blue` | `OK`, then `iris-blue` |

Usage in run 1: Antigravity reported 12,000 to 29,000 tokens a turn. Cursor reported none, as expected. Grok's usage was **not** recorded in run 1. Grok puts its usage under the reply's `_meta`, and the runner read only the top-level `usage`. Fixed in `packages/adapter-acp/src/turn.ts`, with a test (`turn.test.ts`, "reads the usage an agent reports under _meta"). The Grok-only re-run is in "Run 2" below.

**Run 2** (Grok Build alone, after the `_meta` fix, 8 prompts): 8 of 8 rows passed, and usage was recorded on every row. The rung results match run 1. Costs are rounded to the nearest cent.

| Row | Asked | Stop | Input | Output | Total | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| Turbo · shell | 0 | end_turn | 42,615 | 79 | 42,694 | about $0.04 |
| Auto · shell allow | 0 | end_turn | 42,643 | 73 | 42,716 | about $0.08 |
| Auto · shell deny | 1, denied | cancelled | 21,217 | 102 | 21,319 | about $0.03 |
| Ask · edit | 1, denied | cancelled | 21,229 | 132 | 21,361 | about $0.04 |
| Ultra · edit | 1, denied | cancelled | 21,238 | 109 | 21,347 | about $0.04 |
| Ultra · read | 0 | end_turn | 42,742 | 158 | 42,900 | about $0.04 |
| Resume · first | 0 | end_turn | 21,225 | 39 | 21,264 | about $0.04 |
| Resume · second | 0 | end_turn | 21,442 | 26 | 21,468 | about $0.04 |

Each Grok turn re-reads 21,000 to 43,000 input tokens of context, and that is what the cost figures reflect.

Not exercised by the live check: Stop, and a real plan limit. Both are covered by unit tests only.

## Acceptance criteria

1. With the Cursor and Antigravity windows closed, a prompt from the phone runs on the leg it names and finishes with its reply. Live check run 1 passed 24 of 24 rows.
2. Turbo asks nothing. The other rungs ask only for the requests the Live check table lists, and a denied request leaves no file.
3. A Manual pick never runs on another leg. Auto and the presets may run on any ready leg (`pinnedLeg` in `leg-scope.ts`).
4. Stop cancels the command-line run, and a new host start ends runs an earlier host left behind (C-21).
5. A plan limit parks its leg for one hour and a rate limit for two minutes. A prompt that reaches a parked leg says why and when it clears (C-20).
6. Usage shows what each turn reported. A figure the CLI does not report is shown as not reported, not as zero.

## Smoke scenario

1. _Given_ the Cursor and Antigravity windows are closed, and `agent` and `agy` are installed and signed in
2. _When_ the phone sends one Manual prompt to each leg, first with Turbo and then with Ask, and asks for an edit
3. _Then_ each reply arrives, the edit is refused and no file is created, and no window is opened

## Fallback validation

- Repo gate (from the repo root): `bash scripts/validate-bootstrap.sh --agent`
- Unit suites: `pnpm test`
- Live run, on demand: `IRIS_LIVE_CLI=1` with `packages/host/src/cli-live.test.ts`. It needs signed-in CLIs and spends model tokens.

## Tests

- Automated: yes. The suites below run in `pnpm test`. The live run is on demand, as described in the Live check.
- `packages/adapter-acp`: 59 tests in six files, against a real child process (`fake-acp-agent.mjs`): plain prompts, permissions by kind, idle timeout while waiting on the phone, cancel, resume and fallback, history replay on load, config options, usage under the reply or under `_meta`, unsupported agent requests, process-tree kill, launch failure, auth failure.
- `packages/host`: 230 passing tests, and 1 live test that is skipped unless `IRIS_LIVE_CLI=1`. `workspace-file.test.ts` is timing-sensitive under parallel load and passes alone. They cover the approval rules, leg specs and model choice, the runner against the fake agent, prompt orchestration (resume, new chat, live feed), readiness with limits, the usage and limit rules, the usage file, the Antigravity usage reader and its meters (the official reading, its cache, stopping on a model turn, and the fallback), the run registry and its reaper (one test ends a real child process), cancel, prefs, and the live-feed mapping.
- `apps/phone`: 107 tests, including the rung rows and limit text.

## Container map

- `packages/adapter-acp/src/`: `rpc.ts` (JSON-RPC, per-method timeouts), `client.ts` (session, mode and config calls), `permission.ts` (option by kind), `spawn.ts` (`.cmd` through `cmd.exe`, minimal environment, tree kill), `turn.ts` (one prompt turn: idle timer, cancel with grace, resume, config options, shutdown).
- `packages/host/src/`:
  - `approval-ladder.ts`: the four rungs and the rule per kind.
  - `cli-leg-specs.ts`: each leg's command, arguments, mode per rung, and limit text.
  - `cli-leg-run.ts`, `cli-leg-prompt.ts`: one turn, with the cancel registration and the run record.
  - `cli-leg-events.ts`: ACP updates to the live feed.
  - `cli-leg-registry.ts`, `cli-leg-shared.ts`: readiness (installed, not shadowed, signed in, not limited), cached for a minute, and the limit source the control handler sets.
  - `cli-usage.ts`: usage normalising, limit wording, cooldowns (pure).
  - `cli-usage-store.ts`: totals per leg and parked legs, kept in `cli-usage.json`.
  - `cli-active-run.ts`: the running turns' cancels, for Stop.
  - `cli-run-registry.ts`, `process-table.ts`: the run file, and the leftover-run reaper with its process list.
  - `control.ts`: the prompt path, Stop, usage and limit recording, and the reaper at start. `host-error.ts` wraps the handler so a failed message gets a `host_error` reply, and `runtime.ts` passes the handler to the relay as it is.
  - `legs.ts`, `model-ladder.ts`, `route-prompt.ts`: the Grok Build rows, readiness per leg, and the quota flags. `leg-scope.ts` keeps a prompt inside the leg the phone chose.
  - `antigravity-quota.ts`: Antigravity's usage command (`agy -p "/usage"`, then `/credits`), parsed and kept for ten minutes per install. It stops for good if the command starts a model turn.
  - `antigravity-meters.ts`: one meter per Antigravity model group from the official reading, and the Antigravity figures routing reads.
  - `cli-meters.ts`, `usage-products.ts`: the meter for each command-line leg, and the text under it.
- `apps/phone/www/`: `approval-model.js` (rungs and limit text), `settings-sheet.js` (the Approvals sheet), `boot.js` (the approval state and the turn footer), `sw.js` (cache `iris-shell-v93`).

## Open questions

1. **Cursor usage on the ACP path.** Cursor's ACP reports no usage, and its print mode (which reports usage) cannot ask the phone. Decision: keep ACP, and show Cursor's usage as not reported.
2. **Limit wording.** Confirm the wording and cooldowns against a real limit.
3. **Stop on each leg.** The cancel path is built, but the live check does not press Stop.
4. **Cursor usage chip.** Cursor's remaining still comes from its Usage chip while its app is open. The chip was not found in the current build, and the person has not said where usage shows in it. Antigravity's remaining no longer depends on its window.
6. **A manual checkpoint for remaining figures.** A person could type the remaining figure from each provider's own page, once in a while. Iris would then count its own turns since that time and label the result as an estimate. Not built. It is the next option if the person wants it. Logging in on the person's behalf, to read the provider's pages, is not planned.
5. **BUILD_PLAN.** Sprint 21 (Antigravity live, through the window) is still in the plan. It should be re-scoped to the CLI leg.

## Approval route research (2026-12-01)

Read from the installed Claude CLI's help (2.1.331), with no model call:

- `--permission-prompts host` (with `--print`): prompts go to the SDK host, or to the MCP tool named by `--permission-prompt-tool`.
- `--permission-prompts none`: anything that would prompt is denied automatically; `--permission-mode` decides everything else.

Iris runs Claude with `bypassPermissions` today (`packages/adapter-claude/src/cli-runtime.ts`), so nothing prompts and no route is exercised. A route test needs a non-bypass mode and a live run, which spends usage; that run waits for the owner's OK.

Candidate routes, in the order to test: (1) `--permission-prompts host` over stream-json, with the host answering each request; (2) `--permission-prompt-tool` naming an MCP tool that the host serves. Neither has passed a test yet.

## Legs added from T3 Code: Kiro, fx, GitHub Copilot and Pi (2026-12-25)

Read from the T3 Code provider docs and source (`pingdotgg/t3code`), and from the public ACP registry (`cdn.agentclientprotocol.com/registry/v1/latest/registry.json`). The leg code is in `packages/host/src/cli-leg-specs.ts`, `cli-setup-catalog.ts`, `cli-leg-registry.ts` and `legs.ts`. The Setup sheet is `apps/phone/www/tools-ui.js`.

- **Kiro** (`kiro`): runs `kiro-cli acp --agent-engine=v3 --auth-method=cli`, the flags T3 uses. The public registry entry lists `acp` alone and has no Windows binary, so these flags are not confirmed. Installs with Kiro's own scripts. Signs in with `kiro-cli login`. Takes `KIRO_API_KEY`. Autopilot is on only at Turbo.
- **fx** (`fx`): runs `fx acp`. Installs on macOS and Linux only (`curl -fsSL https://fx.sh/setup.sh | bash`). There is no Windows installer, so the install step refuses on Windows. Signs in with `fx login`. Turbo is fx's Full access mode, Auto is fx's Auto mode, and Ask and Ultra are fx's Ask mode. fx is not in the public registry.
- **GitHub Copilot** (`copilot`): runs `copilot --acp`, the launch the public registry uses (`npx @github/copilot --acp`). Installs with `npm install -g @github/copilot`. Signs in with `copilot login`. Takes `COPILOT_GITHUB_TOKEN`.
- **Pi** (`pi`): runs `pi-acp`, the third-party ACP adapter for Pi, pinned to 0.0.36 as in the public registry. Installs Pi with `npm install -g --ignore-scripts @earendil-works/pi-coding-agent`, as T3's docs say, and the adapter with `npm install -g pi-acp@0.0.36`. Signs in by running `pi` and typing `/login`. Needs Node.js 22.19 or newer.

### Keys reach the leg that uses them

Before this change, no leg received a key saved in Setup. The turn runner passes only the variables in `KEEP_ENV` (`packages/adapter-acp/src/spawn.ts`), and none of them is an API key. Each leg now declares the names its own CLI reads (`keyEnv` in `cli-leg-specs.ts`). `legKeyEnv` passes only those, and only when they are set. Grok gets `XAI_API_KEY`, Kiro gets `KIRO_API_KEY`, and Copilot gets `COPILOT_GITHUB_TOKEN`. The other legs get no key from the host.

Codex takes the saved `OPENAI_API_KEY` only when it has no ChatGPT sign-in. `codexSpec` names `~/.codex/auth.json` as its sign-in file and sets `keyWhenNotSignedIn`, so `legKeyEnv` withholds the key while that file exists. A key in the environment overrides a ChatGPT login, so passing it along would bill the API for an owner whose subscription already covers Codex. An owner with only a key still runs Codex, because the file is absent. The other OpenAI calls (images, Whisper, TTS, cloud sync) still use the key directly.

### Copilot does not get the host's GitHub token

The turn runner passes the host's GitHub token as `GH_TOKEN` and `GITHUB_TOKEN`. Copilot reads those before its own login, so it would use that token instead. Copilot's spec sets `githubAuthEnv: false`.

### Approvals

Turbo asks about nothing. Auto asks before commands, network calls, deletes and moves. Ask adds edits. Ultra asks about every request, reads included. Iris answers each permission request a leg sends (`decide` in `cli-leg-run.ts`). At Turbo, Kiro's autopilot is on, so Kiro sends no requests. Copilot, Pi and Kiro set no mode of their own. fx uses its own modes.

### Routing

These legs have no entries in the model ladder (`packages/host/src/model-ladder.ts`). A run picks its model from that ladder, so neither the router nor the model picker chooses these legs yet. Adding entries needs model names, tiers and prices from the owner, because the routing settings are theirs.

### Verification, and what is not verified

- Tests: `packages/host/src/kiro-fx-legs.test.ts`, `packages/host/src/copilot-pi-legs.test.ts`, `packages/host/src/cli-leg-keys.test.ts` (the last one runs the fake ACP agent as a real child process and checks what it received), `apps/phone/src/kiro-fx-wizard.test.ts`, `apps/phone/src/copilot-pi-wizard.test.ts`, `apps/phone/src/cli-install-model.test.ts`, and `apps/phone/src/cli-setup-model.test.ts`.
- Not verified against the real CLIs. `kiro-cli`, `fx`, `copilot`, `pi` and `pi-acp` are not installed on the development PC. The first real check for each leg is sign-in, then one turn.
- Fallback validation: `node node_modules/vitest/vitest.mjs run packages/host/src/kiro-fx-legs.test.ts packages/host/src/copilot-pi-legs.test.ts packages/host/src/cli-leg-keys.test.ts apps/phone/src/kiro-fx-wizard.test.ts apps/phone/src/copilot-pi-wizard.test.ts`, then `node node_modules/typescript/bin/tsc --noEmit -p packages/host/tsconfig.json`.

## Disconnecting a leg (2026-12-25)

A command-line leg can be disconnected from Iris. A disconnected leg is not shown as in use, and nothing in Iris runs it. Connect brings it back. The program and its sign-in stay on the computer; only Iris stops using them. API-key legs keep their own Log out / Remove key, because a disconnect there would leave the key in place.

- **Which legs**: `cursor`, `antigravity`, `grok`, `codex`, `muse`, `kiro`, `fx`, `copilot` and `pi`. `DISCONNECTABLE_LEGS` in `packages/host/src/leg-disconnect.ts` lists them, and it must match `CLI_LEGS` in `packages/host/src/control.ts`.
- **Saved state**: `legs-disconnected.json` in the Iris home folder (`IRIS_HOME`, or `~/.iris`), a list of leg ids.
- **Effect**: the status reports a disconnected leg as not connected, not enabled and rank 0, so routing and the Auto choice skip it. The readiness check in `packages/host/src/cli-leg-registry.ts` refuses it before anything else, so a run on it is refused and fallback skips it.
- **Who**: admin devices only. `leg_disconnect` and `leg_connect` are in `ADMIN_MSGS` in `packages/host/src/device-scopes.ts`.
- **Phone**: the Legs sheet has a Disconnect button under each command-line leg that is not disconnected. It takes two taps, as removing a local model does. Disconnected legs sit in a folded "Disconnected" section with a Connect button.
- **Not changed**: the Grok 4.7 entries in the model picker and the ladder, because the cursor leg may serve those models too. The cursor leg is labelled "Grok Build" in the sheet; it is disconnected only if the owner taps Disconnect on it.
- **Live after a host restart**: the code runs in the host. Until the host is rebuilt and restarted, the Disconnect buttons do nothing useful.

Tests: `packages/host/src/leg-disconnect.test.ts` (saved state, status overlay, readiness gate), `packages/host/src/device-scopes.test.ts` (admin only), `packages/host/src/ttl-single-flight.test.ts` (cache reset), and `apps/phone/src/leg-disconnect-model.test.ts` (sheet model and wiring).

Fallback validation: `pnpm --filter @iris/host exec vitest run --config vitest.config.ts leg-disconnect device-scopes ttl-single-flight cli-leg-registry`, then, in `apps/phone`, `pnpm exec vitest run src/leg-disconnect-model.test.ts src/sw-assets.test.ts src/chat-ui-markdown.test.ts`, then from the repo root `node node_modules/typescript/bin/tsc --noEmit -p packages/host/tsconfig.json`.
