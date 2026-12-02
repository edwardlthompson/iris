# Decisions

Append-only log. Do not relitigate Appendix F of `docs/BUILD_PLAN.md`. New choices go here with date and rationale.

## 2026-11-25 — A2 bootstrap

| # | Decision | Why |
|---|---|---|
| A2-1 | Product stack is TypeScript, Node 22, pnpm workspaces, vitest, eslint + prettier, tsup, zod | Locked in Part A2 of the build plan |
| A2-2 | Keep agent-project-bootstrap hygiene/docs/CI scaffolding; product code lives under `packages/` and `apps/` | Template gates (`validate-bootstrap`, encoding, hygiene) stay useful; Iris is not the template |
| A2-3 | Root `BUILD_PLAN.md` points at `docs/BUILD_PLAN.md` | Template requires root `BUILD_PLAN.md`; Iris plan is the verbatim work order in `docs/` |
| A2-4 | Leave template `examples/*` golden paths in place for sprint 0 | Avoids rewriting every template CI job; Iris adds a root `pnpm` CI job on Node 22. Prune examples in a later hygiene pass if they fight the monorepo |
| A2-5 | Repo created with `gh repo create` then cloned into the existing `Iris` workspace (no `--clone` into a nested dir) | Workspace path already existed empty |
| A2-6 | Phone UI will be absorbed from `cursor-remote-lite` later; not copied in sprint 0 | Sprint 0 is repo + CI only |
| A2-7 | `engines.node` is `>=22` (not `<23`); CI pins Node 22 via `.nvmrc` / workflow | Local tooling may be newer; product target remains 22 |
| A2-8 | `@iris/workspace` is a sprint-0 smoke package only | Real packages start at sprint 1 (`packages/protocol`) |
| A2-9 | Root `BUILD_PLAN.md` keeps template tally/parallel shape; Iris sprints live in `docs/BUILD_PLAN.md` | `validate-bootstrap` requires tally markers and Parallel tables |
| A2-10 | Iris CI job uses Node `24.22.3` (template pin); `.nvmrc` / engines stay Node 22+ | `tests/test_node_pin.py` forbids `node-version: "22"` in workflows; 24.22.3 satisfies `engines: >=22` |
| A2-11 | Keep template OpenSSF Best Practices badge (project 14564) on README for now | `tests/test_ci_refs.py` requires it; register Iris separately later |
## 2026-11-25 — Sprint 1 protocol

| # | Decision | Why |
|---|---|---|
| S1-1 | Thread events use `v: 1` envelope + discriminatedUnion on `type` | Appendix C; one parse entrypoint |
| S1-2 | `pool_id` and ledger `pool_id` are nullable (null in direct topology) | Direct mode has no pool; schema must still validate |
| S1-3 | `parseWithPath` returns the first Zod issue path | Done-when requires malformed rejection with a path |
| S1-4 | `/build` continues to sprint 1 in the same session after sprint 0 | User invoked `/build`; Iris A1 one-sprint rule yields to explicit `/build` |
## 2026-11-25 — Sprint 2 host

| # | Decision | Why |
|---|---|---|
| S2-1 | `MemoryKeyStore` for tests; OS keychain deferred | Sprint sheet requires keychain; Node has no portable keychain without native deps; interface is ready |
| S2-2 | Pairing is fingerprint equality only (no transport) | Sprint 2 forbids transport; sprint 3 adds LAN |
| S2-3 | Supervisor spawns OS children via `child_process.spawn` | Matches “managed children” without binding a port |
## 2026-11-25 — Sprint 3 LAN

| # | Decision | Why |
|---|---|---|
| S3-1 | `LanDiscovery` is an in-process/localhost registry, not real mDNS yet | Done-when needs paired round-trip in CI; bonjour can swap behind `Discovery` later |
| S3-2 | Host binds `127.0.0.1` only in tests/server default | B11: host never listens publicly |
| S3-3 | `gate_scope` treats `packages/` + `apps/` as `node` | Unscoped `packages/` was `full` and broke WSL watch-agent-gates |
## 2026-11-25 — Sprint 4 ACP

| # | Decision | Why |
|---|---|---|
| S4-1 | In-process PassThrough fixture instead of spawning a CLI | Sprint done-when is scripted stream/approval/cancel; no real agent binary in CI |
| S4-2 | Iris `baseUrlOverride` advertised on fixture init + `ACP_CAPABILITIES` | B6 pool gate; not a core ACP field, carried as Iris leg capability |
| S4-3 | Protocol version `1` in initialize | Matches current agentclientprotocol.com client examples used by CLI agents |
## 2026-11-25 — Sprint 5 Claude

| # | Decision | Why |
|---|---|---|
| S5-1 | No `@anthropic-ai/claude-agent-sdk` dependency; `ClaudeRuntime` + `StubClaudeRuntime` | SDK is proprietary (Anthropic Commercial ToS); FOSS path forbids proprietary SDKs |
| S5-2 | `baseUrl` / `ANTHROPIC_BASE_URL` on session options | Pool mode via LiteLLM at 127.0.0.1; matches B6 baseUrlOverride |
| S5-3 | Stub refuses `screen`/PTY | Sprint forbids PTY except behind screen flag; FOSS stub stays headless-only |
## 2026-11-25 — Sprint 6 thread

| # | Decision | Why |
|---|---|---|
| S6-1 | NDJSON parts with temp+rename flush | Atomic replace without a DB; Windows-tolerant (fsync best-effort) |
| S6-2 | Redact sk-/Bearer/PEM/long-b64 on append | Done-when requires no secret-shaped strings on disk |
| S6-3 | Vitest aliases `@iris/*` → `packages/*/src` | Tests import protocol schemas without requiring a prior `dist` build |
## 2026-11-25 — Sprint 7 ledger

| # | Decision | Why |
|---|---|---|
| S7-1 | Calibration keyed by `vendor`+`model` (leg) | Matches ledger row fields; actuals replace reference est for next draft |
| S7-2 | Shadow rows write but skip calibration | Shadow must not poison live estimates |
| S7-3 | NDJSON append with temp+rename | Same durability pattern as `@iris/thread` |
## 2026-11-25 — Sprint 8 pool

| # | Decision | Why |
|---|---|---|
| S8-1 | `packages/pool` exports Chrysaor (chrysaor product name) | B4a naming; one package for topology + pool |
| S8-2 | LiteLLM YAML uses `os.environ` key refs only | Pool keys never live in Iris |
| S8-3 | Two failed probes → degraded; injectible probe for tests | Done-when without real HTTP in CI |
## 2026-11-25 — Sprint 9 router stage1

| # | Decision | Why |
|---|---|---|
| S9-1 | Sum all matching B1 weights (not stop at first) | Table says “first match wins, weights summed”; summing all matches matches score bands |
| S9-2 | Unsure on opposing signs; empty/no-repo short prompts | B1; keep prompt-only docs/stack classifiable when files or signals exist |
| S9-3 | Overrides after score→preset (pin first) | B7 ordering |
## 2026-11-25 — Sprint 10 stage2

| # | Decision | Why |
|---|---|---|
| S10-1 | Injectible `fetchImpl` on VeniceClient | CI without real Venice; FOSS OpenAI-compatible HTTP |
| S10-2 | Timeout/malformed/low-confidence → `unclassified` | Done-when fallback; no second classifier endpoint |
| S10-3 | Policy gate before Venice call | Exclude degraded pools / missing credentials early |
## 2026-11-25 — Sprint 11 cost chip

| # | Decision | Why |
|---|---|---|
| S11-1 | `apps/remote` holds chip logic + i18n before phone UI absorb | Scope is apps/; cursor-remote-lite comes later (B3) |
| S11-2 | Semantic `budget-ok|warn|over` classes, no raw hex | DESIGN_GUIDE / ux-ui tokens |
| S11-3 | 400 ms debounce + LocalStoragePinStore | Sprint done-when: pin survives reload |
## 2026-11-25 — Sprint 12 handoff

| # | Decision | Why |
|---|---|---|
| S12-1 | `packages/handoff` wraps protocol HandoffV1Schema | Writer/trigger/resume stay out of protocol package |
| S12-2 | Manual `confirmed` required before quota handoff | Sprint sheet: manual confirm |
| S12-3 | Pool topology prefers `samePool` fallbacks | Model-only switch inside one pool |
## 2026-11-25 — Sprint 13 benchmarks

| # | Decision | Why |
|---|---|---|
| S13-1 | Core pure functions in `scripts/lib/refresh-benchmarks-core.mjs` | Testable without network; CLI wraps fetch |
| S13-2 | Guardrail fail writes `BENCHMARKS.needs-review.md` + exit 2 | Appendix D needs-review PR path |
| S13-3 | `gate_scope` maps benchmarks workflow → node | Avoid full 8-stack on Windows GP tooling gaps |
## 2026-11-25 — Sprint 14 Antigravity

| # | Decision | Why |
|---|---|---|
| S14-1 | Antigravity is a FOSS custom driver + injectable IdeProbe (not a proprietary SDK) | headless:false; IDE may be absent in CI |
| S14-2 | Closed IDE → `available: false` + `disabledReason: ide_closed` on LegCandidacy | Policy gate skips the leg; routing continues |
| S14-3 | Default probe matches process-name substrings `antigravity` | Simple, overridable; tests inject fixed probes |
## 2026-11-25 — Sprint 15 packaging

| # | Decision | Why |
|---|---|---|
| S15-1 | Dry-run stub artifacts under `dist/packaging-artifacts/` | CI has no Android SDK / WiX; `dist/` already gitignored |
| S15-2 | Capacitor shell lives in `apps/phone` with config + www | Sprint 18 can deepen push without re-homing |
| S15-3 | `@iris/wizard` first-run; LiteLLM step only when topology=pool | Optional component disabled unless pool chosen |
| S15-4 | `gate_scope` maps `packaging/` → node | Keep feature-gate scoped like packages/apps |
## 2026-11-25 — Sprint 16 plutus

| # | Decision | Why |
|---|---|---|
| S16-1 | Dominance needs TASK_GATE (20) + SIGNAL_DAYS (14) + key for winner | B9 anti-noise |
| S16-2 | Card cooldown one per repo per week; auto-apply off by default | Appendix F #6 |
| S16-3 | Pool report flags overpriced when $/task > 1 and passRate < 0.5 | Simple worth heuristic for v1 |
## 2026-11-25 — Sprint 17 shadow→auto

| # | Decision | Why |
|---|---|---|
| S17-1 | Modes off/suggest/auto/shadow; SHADOW_GATE=20 before auto | B7 |
| S17-2 | ShadowLog pairs suggested vs actual with optional escalation note | Done-when: paired rows |
## 2026-11-25 — Sprint 18 push

| # | Decision | Why |
|---|---|---|
| S18-1 | `@iris/push` FOSS stubs for APNs/FCM + memory transporter | No proprietary push SDKs on FOSS path |
| S18-2 | Deep link `iris://approval?thread=&approval=` | Capacitor/phone lands on sheet |
| S18-3 | BackgroundApprovalSocket records route while backgrounded | Done-when without real APNs in CI |
## 2026-11-29 — CLI legs (Cursor, Antigravity)

| # | Decision | Why |
|---|---|---|
| C-1 | Cursor and Antigravity run as external programs (`agent acp`, `agy`), not SDK imports | Same boundary as the `claude` leg. The SDK rule covers imports, and the user confirmed it |
| C-2 | Approval ladder in the chat settings: Turbo, Auto, Ask (proposed default), Ultra safe. Each leg reports the levels it honors | User request. Claude stays Turbo until its approval route is verified |
| C-3 | Phone approvals reuse `approvals.ts`, with a timeout that rejects and a watchdog that pauses while waiting | One approval channel for the pool and CLI legs |
| C-4 | A prompt is never retried on another leg after it may have reached the first (`AmbiguousSubmitError`) | A second leg would run the prompt twice |
| C-5 | Antigravity's CLI leg is enabled only if its spike passes. Otherwise its window path stays | Headless bug reports GitHub #76 and #318 |
| C-6 | Cursor team headless setting assumed off. The spike confirms headless runs work | User answer; confirm in the spike |
| C-7 | The model keeps deciding the leg, as it does today. The legs sheet does not override it | User answer. The phone sends its default leg with every prompt, so an override would send auto-routed prompts to Cursor |
| C-8 | The phone's CLI checklist is read-only. The computer reports what is installed, and installs stay in the person's own terminal | A phone button that runs install scripts would run remote code on the computer with nobody at it |
| C-9 | Sign-in is a tick the person sets, not a live check, for all four tools | Superseded by C-10 for Cursor, Antigravity and Grok, which now check sign-in on the computer. Gemini still uses the tick |
| C-10 | "Install all" runs only the catalog's fixed install commands, and only after the person confirms each command on the phone. Sign-in opens a window on the computer, and each step is checked before the next one starts | The person asked for automation. Supersedes C-8. No text sent from a phone is ever run as a command |
| C-11 | Iris talks to both Cursor (`agent acp`) and Antigravity (`agy acp`) over the same ACP client. Antigravity's ACP server exists in version 1.5.20 | Measured in the spikes (docs/features/cli-legs.md). The earlier note "Antigravity: no ACP" was wrong |
| C-12 | The Windows user PATH now lists Cursor's `cursor-agent` folder first, so `agent` runs Cursor's CLI. The previous PATH is backed up under `~/.iris/backups/` | Grok's installer puts a copy of its binary named `agent.exe` ahead of Cursor's on PATH |
| C-13 | The command-line legs (Cursor, Antigravity, Grok) run one ACP process per prompt turn, through `packages/adapter-acp`. Each chat resumes its own session with `session/load`. The process tree is killed when the turn ends | One runner for all three. A per-turn process cannot leave a stuck session behind, and the tree kill covers the Windows `.cmd` shims |
| C-14 | The approval ladder is applied by the host to every permission request the CLI sends over ACP. A request the rung does not ask about is allowed. The phone answers the rest, and no answer within 2 minutes is a Deny | The host has the final say whatever the CLI does. The CLI decides which requests it sends, so each rung has limits (next row) |
| C-15 | Measured on 29 November 2026 with `acp-matrix.mjs` and live runs through the control handler. Cursor and Antigravity ask over ACP only for shell commands (kind `execute`); their edits and reads run without asking. Grok asks for edits (kind `edit`) and for some commands (a write redirect, kind `execute`); plain commands and reads run without asking. Ask and Ultra safe show these limits in the settings sheet. Cursor's Ask mode and Antigravity's Plan mode block edits, and Ultra safe uses them | The CLIs decide what they ask over ACP, and the host cannot make them ask more. Closing the gap needs a decision from the person; see `docs/features/cli-legs.md` |
| C-16 | Each CLI leg uses the model and thinking-level options its own session lists: Cursor model ids with bracket settings, Antigravity `model` and `thought_level`, Grok `model` and `reasoning_effort` | The ladder labels do not match the CLIs' ids. An id the CLI refuses is reported on the run, not guessed |
| C-17 | Cursor and Antigravity no longer use their windows on the prompt path. The windows stay for the usage chip. A leg is ready when its CLI is installed, not shadowed, and signed in, and that check is cached for a minute | The person asked to close the windows. Sign-in is checked on this computer |
| C-18 | On Cursor and Antigravity, Ask runs in the CLI's read-only mode: Cursor Ask mode and Antigravity Plan mode. Their ACP does not send edit requests, so the phone cannot be asked before an edit. Ultra safe uses the same mode, so Ask and Ultra safe match on these two legs. Grok keeps its own Ask | Ask meant "asks before edits" on every leg, and that was not true here. A read-only mode is the only way these two refuse edits. The sheet's limit line says so. The leg does not change, so the picked model still decides it (C-7) |
| C-19 | Each command-line turn records the usage its CLI reports, per leg: tokens for Antigravity and Grok, and Grok's cost. Cursor's ACP reports none. The plan allowance is shown only where a source exists, which is Claude's Anthropic usage endpoint. No CLI reports the remaining allowance over ACP, and Grok's `grok usage` needs Grok's own app running | The person asked for remaining tokens per avenue. The honest figures are what each turn used and whether a leg is out. A figure the CLI does not report is shown as not reported, not as zero |
| C-20 | A turn that reports a plan limit parks its leg for one hour. A rate limit parks it for two minutes. Routing skips a parked leg, and a prompt that reaches it reports the reason and when it clears. Limits are read from the CLI's own wording, such as "You hit your weekly limit", "Usage limit reached" and "rate limit exceeded" | The CLIs print no reset time Iris can read, so the message itself is the signal. The one-hour and two-minute cooldowns are chosen values. Revisit them after a real limit is seen |
| C-21 | Stop cancels the command-line run in progress, and the Claude run too. Each host start ends the command-line runs an earlier host left running. Only a process that still runs the recorded program, and started no earlier than two seconds before the run was recorded, is ended. The record is then cleared | Stop only cleared the phone's queue, so runs kept going. A host that stops mid-run leaves its process behind. The start-time check keeps a reused pid from being killed |
| C-22 | The Approvals sheet lists the ladder for the Cursor, Antigravity and Grok Build legs. For Claude Code it says Claude always runs without phone approvals, and the rungs are shown for reference only | The ladder cannot change Claude's permissions, because its approval route is not wired into the CLI runner. The sheet must not suggest that it does |
| C-23 | Every connected command-line leg has a usage meter. Its remaining figure is read from the leg's own app only while that app is open, and kept with its time. What Iris ran in the last 5 h and 7 d is always shown. Iris does not subtract its turns from a remaining percentage, and it does not store or use the person's logins to read usage pages | The apps report plan percentages whose token value Iris cannot see. Use outside Iris is not counted, so a subtracted figure would look exact and drift. "Last seen, then Iris ran …" is what can be stated honestly. Reading account pages with the person's login would store or relay credentials |
| C-24 | The Android back button closes an open menu first. The page answers through `window.irisBack`, and the native back callback in `MainActivity` leaves the app only when no menu is open. Escape and back navigation close a menu on the desktop app | The person asked for back to close a menu, not leave the app. A plain `onBackPressed` override never ran on current Android, so the callback goes through the back dispatcher |
| C-25 | Option rows with a hint line stack the name above the hint on every menu. Cyberpunk is monospace on each menu, on Chat, Files and Live, and on placeholder text and the markdown preview box | The squeezed name ("Permission" with "s" on the next line) showed on Settings, Theme and Queue/Steer. The audit found no squeezed row and no proportional text on the phone build |
| C-26 | When the Cursor app is closed, Cursor's remaining is unknown (null), not 0%. Routing treats an unknown figure as available | A closed window read as 0% left, which kept auto-routing away from a leg that could run |
| C-27 | Antigravity's remaining figure comes from its own usage command, `agy -p "/usage" --output-format json`. The command makes no model call. Iris reads it at most once in ten minutes for each install, keeps the answer for routing and the phone, and stops calling it for good if it ever starts a model turn. The open app's dials are the fallback when the command cannot be read. This replaces C-23 for Antigravity. The person accepted the risk that the command is not a documented usage API | The Antigravity app does not need to be open. The command runs with the CLI's own login, which Iris never reads or stores. On 29 November 2026 its figures matched the app's dials after rounding. The risk is that Google may change the command or object to this use |
| C-28 | _(superseded by C-29)_ Iris does not read another app's sign-in token to find usage… | Replaced so Cursor remaining works with the app closed |
| C-29 | Cursor remaining comes from `@iris/usage`: Team Admin API when `CURSOR_API_KEY` works, else the local Cursor session (`CURSOR_SESSION_TOKEN` or `state.vscdb` `cursorAuth/accessToken`) against Cursor's period-usage API. The open-app CDP chip is fallback only. Tokens stay in memory for the request and are never written to usage snapshots or logs (`-v` prints the method name only). Antigravity stays on `agy -p "/usage"` (C-27); `antigravity-usage` is not installed. Grok prepaid uses `XAI_MANAGEMENT_KEY` + `XAI_TEAM_ID` when set; consumer Grok has no remote remaining. `grok -p "/usage"` is not called (it spends a model turn). Host polls the library automatically (~10 min TTL); `iris-usage` is the same code for CLI checks | Person chose accuracy with Cursor closed over C-28. Session path is undocumented and can break; Admin/Management keys are preferred when present |
| C-30 | When Claude Code refuses a model before it runs any tool for lack of usage credits, the prompt goes to the next model in the order. On Max that is Antigravity's Claude Opus 5.5 High. A named Max route picks from the Max tier, so its fallbacks come from that tier too. A refused model is not tried again within the same prompt | Nothing ran, so the prompt can move on safely. A capped preset used to send a Max route to Sonnet, which the person did not ask for |
| C-31 | A model that Claude Code refused for lack of credits is held for 15 minutes. Routing, the model list and the usage sheet show the hold and the minutes left, and the live feed says which model was skipped | Retrying the refused model on every prompt adds a round trip to each reply. The hold is kept in memory, so a host restart clears it |
| C-32 | The live feed shows a note that says why a prompt went to its first model, and another when a model is skipped or refuses. Claude runs also show the tokens they read and wrote on the turn-complete line | The reason for a model choice shows where the person watches the run, without reading logs. The token counts Claude sends are already in its stream, so the count costs nothing extra (C-36) |
| C-33 | Claude Code transcripts that the Claude desktop app wrote are left out of the phone's chat and conversation list. Iris reads each transcript's entrypoint once per file version | Those sessions belong to the desktop app. They were among the newest files, so Iris's own runs were cut off the window that shows the last few transcripts |
| C-34 | Reply text from an agent joins the chunks of one message with no gap. A tool call, a thought, a plan or a new message id starts a new paragraph | The sentences either side of a tool call ran together, for example "Running the tests.0 failures." |
| C-35 | The routing check is `pnpm -C packages/host smoke:routing`. It sends one trivial prompt at each preset and reports the leg and model that answered. It needs a live host and spends a few model tokens, so it is run on demand and has no unit test | The check needs a running host and a live model, so the test suite cannot cover it. The script is its validation |
| C-36 | A Claude run's count comes from its result line when that line has usage. When it does not, the count adds up the usage that each assistant message reported, counting each message once | Live runs from the host came back with no usage on the result line, though their assistant messages had it. The cause is not confirmed: replays without the host's permission flags kept the usage on the result line. Claude repeats a message's usage on each of its block lines, so counting by message id stops a message counting twice |

## 2026-11-30 — Release version and secret scan

| # | Decision | Why |
|---|---|---|
| R-1 | The app's release version comes from `.release-please-manifest.json` (0.x for Iris). `.template-version` stays the parent template's version, 1.13.2. The next release is v0.4.0 | Iris is built from agent-project-bootstrap, but the app and the template are versioned separately |
| R-2 | Release Please writes only `CHANGELOG.md`. It no longer rewrites `.template-version`, `TEMPLATE_INDEX.json`, `CITATION.cff`, `.cursor-plugin/plugin.json` or the README badge. `scripts/sync-template-version.sh` still syncs those from the manifest, so do not run it in this repo | Those files describe the parent template. Each app release used to rewrite them to the app version |
| R-3 | The tag gates in `release.yml` check the tag against the manifest. The winget stub keeps the template's identity and version | The tag must match the release version. The stub is the template's package identity |
| R-4 | `.gitleaks.toml` allows one value: Cursor's public OAuth client ID, and only in `packages/usage/src/session-db.ts` (path AND value). Every other line is still scanned | The ID has no client secret and ships in Cursor's own app bundle. The refresh token it is sent with is read at run time and never committed |
| R-5 | The fixture allowlist moved from `[allowlist]` to `[[allowlists]]` with the same paths | gitleaks 8.30.1 rejects the two forms together, and the per-file rule needs the array form |

## 2026-12-01 — Board reevaluation

| # | Decision | Why |
|---|---|---|
| B-1 | Lock-screen notifications never carry reply text. The turn notification sends only the fallback body, on every notification path (row 37) | Standing lock-screen rule (memory: lockscreen-private). A reply on the lock screen is a leak, so this goes first |
| B-2 | The live feed keeps its file-change caps: 400 events, 120 lines each. The phone's agent caps stay removed. The reply cursor is fixed instead (row 38) | Already decided in live-view-full-output.md. The Live view never draws file-change events, and the caps bound each live_edit reply |
| B-3 | In portrait, the Dual pane gives the Live feed at least 240 px and caps the chat share at 60% (row 39) | A 22 px feed at 360 px cannot be read. The split stays for tablets and landscape |
| B-4 | The release watch is a Settings switch, off by default. The IRIS_RELEASE_WATCH variable stops being the switch (row 52) | The watch asks GitHub about this PC's repos, so the owner should choose it, not an environment variable |
| B-5 | Keep "cost-aware". The branding pitch drops "proteus picks the cheapest sufficient leg" (row 45) | The router steps down to a cheaper leg when quota is low, and prefers the frontier leg while credits remain. "Cheapest" is not what it does |
| B-6 | Stage 2 stays unwired on purpose. Its backoff (BACKOFF_MS) is already applied and tested, so there is no row | Stage 1 handles routing. A Venice call on every unsure prompt spends tokens with no misroute data to justify it. Revisit when the ledger shows misroutes |
| B-7 | Escalation (B4) is in scope in two steps. First, "Run on a stronger model" after a run ends or stops re-runs the same prompt once on the next preset (row 48). Automatic triggers and pool ordering come later | The owner controls the spend. A tap starts a new turn, not a retry on another leg (C-4). B4 stops only between tool calls, so escalation waits for the run to end |
| B-8 | First pairing by code moves to a pinned, reviewed SPAKE2 exchange in Sprint 32 (row 55) | The first pairing sends the device token in clear on the LAN, so anyone who records it controls the PC. The tunnel already refuses code pairing; the LAN does not |
| B-9 | Claude approvals get a spike before any change to bypassPermissions (row 50) | C-22: Claude runs without phone approvals. Changing the mode without a route that works could break runs |
| B-10 | Row 9 is open, not blocked by Claude. Its last step, approving one tool, runs on Cursor (a shell command) or Grok (an edit), and the owner taps Allow (row 9) | C-14 and C-15: those legs send permission requests the phone can answer. Claude was the wrong blocker |
| B-11 | Sprint 21 row 1 is closed as done, with scope reduced to prompts and sidebar history. Editor tabs are dropped (row 1) | The row's own note says prompts and history work. The phone does not need the Agents window's tabs, and the prompt path runs on the CLI leg (C-17) |
| B-12 | Approved: one read-only request for this repo's public release list, with no token and User-Agent iris-host. The response becomes the fixture (row 53) | Public data, read once. A recorded response replaces a modelled one |
| B-13 | Approved: one live usage request, after the User-Agent tracks the installed CLI version, with claude-code/2.1.0 as the fallback (row 54) | A fixed version goes stale (2.1.331 is installed). The request is the owner's own token to the usage endpoint the chip already reads |
| B-14 | Approved within the 40-call dry-run cap, after rows 37 to 67: the thinking measurement (row 29) | It decides the default effort on evidence, and the cap bounds the weekly usage it spends |
| B-15 | The live /ship prompt check stays off. The /ship gate is checked by dry run (rows 49 and 61) | /ship can push, and a live prompt could start one. The gate can be checked without sending a prompt |
| B-16 | Checks that change system settings stay with the owner present: the screen-timeout run, the touch-feedback change and TalkBack (rows 63 to 65) | They change settings on the test phone. The standing rule is to ask first, so the owner runs them |
| B-17 | Play Console declarations (remoteMessaging, dataSync) are a human step before the first release (row 67) | Outward-facing, so the owner submits them |
| B-18 | The owner turns off Tailscale's VPN after row 25 passes. Iris does not change that setting (row 25) | Iris does not change system or VPN settings. The VPN notice shows while the VPN is on |
| B-19 | The last-good rung is not shared between the page and the native service. No row | Both already start from the last good rung (rung-walk.js and IrisLinkService.java). Sharing adds a dependency for no fault |
| B-20 | Both session-state files stay: .cursor-session-state.json and .agent/session-state.md. No row | Each agent resumes from its own file. Merging them would break one leg's resume |
| B-21 | Grok keeps the generic prompt rules. No row | No official Grok Build prompting guide was found on 2026-12-01. Row 27 records this; revisit when xAI publishes one |
| B-22 | The pool's data policy defaults to deny with zdr on, with a per-pool opt-out. The LiteLLM api_base item is not needed (local lane) | packages/pool has no data_collection or zdr setting yet. The host writes api_base, and LiteLLM listens on 127.0.0.1, so no client supplies it |
| B-23 | Ladder readiness counts a vendor only when its leg is connected and its quota has room (row 46) | A connected leg with no quota is not ready. The ladder should not show it as routable |
| B-24 | The ladder reads the Venice pool's model list, so pool-served models are not dimmed (row 47) | The pool serves them. Dimming them hides routes the owner can use |
| B-25 | Any script's --help prints its usage and runs nothing (row 41) | A help flag that starts a watch run is a trap |
| B-26 | The README status words are tested against the feature docs they cite (row 44) | Readers check them by hand today (readme-refresh.md, Tests) |
| B-27 | The relay-core build passes without a manual tsc -b --force, and the declarations are kept (row 40) | The build fails with TS6307, reproduced in Sprint 25 |
| B-28 | The select haptic plays when a settings option is picked, not on every tap (row 42) | The mapping exists and nothing calls it. The settings choice is where the haptic belongs |
| B-29 | Desktop Permissions gets an unblock path for a blocked Notifications state, which closes UX-001 (row 51) | A Blocked state with no way to fix it is a dead end |
| B-30 | Closed without a row: the 0.4.0 APK on all three devices and the 0.4.0 desktop installer (both 2026-12-01), and the Stage 2 backoff (already applied) | Done today, or already in the code |
| B-31 | Kept as they are: the pnpm upgrade row, the Venice backlog, the Dependabot item and the Product section | Still needed on this reevaluation, and nothing about their state changed |

## 2026-12-01 — Local items and requests a–f

Decisions for the local-lane items and the requests on the Live view, composer, sheets, ladder, slash commands and README (Sprints 34–40). Each has its reason, so the owner can overrule any one of them on the board.

| # | Decision | Why |
|---|---|---|
| E-1 | The settled counter moves to the end of the Live view feed, as its last line. The header keeps only the state pill: LIVE, Finishing or Idle | In portrait the header pill wraps to three lines. The counter matters at the end of a run, where the reader already is |
| E-2 | The Live view gets a jump-to-end button, shown when the reader is above the end. It follows the chat's control and the end-of-feed rule | The chat already has this control, so the Live view matches it |
| E-3 | Thinking is fixed at the stage that drops it. The Thinking filter stays on by default. A leg that sends no thinking says so once. Token cost is measured in Sprint 27 row 29, after the owner's OK | The filter already shows all five categories when nothing is saved, so it is not the cause. Token spend needs the owner's approval (standing rule) |
| E-4 | Composer: the microphone moves into the action row, right of the sliders button (#sendMode) and before Send. Action buttons are 36 px square. The gap between the usage dials (#usageBar) and the composer is 6 px | One row of equal targets. "A few pixels" is read as 6 px, which matches the composer panel's existing gap |
| E-5 | On the phone, the settings and usage sheets rise from the bottom edge to the top of the screen, then scroll. On desktop the usage sheet stays attached to the top edge and grows to full height | The owner asked for bottom-up on the phone. The desktop's top attachment works, so it stays |
| E-6 | Settings: each row's description moves into one block at the top of the menu. Rows show labels only | Two-line rows take too much height on a phone. One block describes every item |
| E-7 | Choosing a settings row or a usage row keeps the sheet open. Back or Esc leaves it | The change stays visible in the sheet where it was made |
| E-8 | The Close button shows only in the PWA. The Android app and the desktop app close sheets with Back and Esc | In the PWA, Back can leave the app, so Close stays there. Both native shells already close on Back or Esc |
| E-9 | Ladder axes get tick values and gridlines. The vertical axis reads Performance (score %); the horizontal reads Cost per task (log scale) | The captions exist, but no values were drawn |
| E-10 | Ladder colour switch: Performance (band colours) or Company (vendor) | The owner asked for both. Both come from existing data |
| E-11 | Ladder access: a company served by a connected leg shows the leg's program name (Claude Code, Grok Build). Other companies are gray with "no program set up". The frontier cards are joined by a dashed red line in cost order | LEG_VENDOR is the phone's only access source (ladder-model.js). The purchasing reading follows the owner's words |
| E-12 | Slash preview: a card above the text box, shown for a leading /name. It reads each command's description from the host, which already reads the command files | One source for command meanings. The host already expands the commands (slash-commands.ts) |
| E-13 | The Settings glossary lists every command. Where the parent glossary names a command (/ideas, /shape, /coach, /plan, /ux-review, /upgrade), its wording is copied as written; the rest come from each command file | The owner asked to borrow from the parent. Its Repo words table is the only place it names commands |
| E-14 | The README names the desktop app in its first paragraph, lists Codex in the legs table as setup only, and keeps Tailscale out (check-readme.test.mjs). The committed README still names Tailscale twice, so the fix reaches it when the owner commits | Codex is in legs.ts with no adapter, so the README cannot claim it runs prompts |
| E-15 | The phone check (row 82) is run by the owner or with the owner present. No system setting on the phone is changed | Standing rule for the test phone |
| E-16 | The 18 unsynced local news items become 17 lane rows: the two uv items are one row. Each new row puts its scope last. The three existing lane rows were moved the same way | The venue parser reads everything after the scope marker as the scope, so news text inside a scope would never match a file |
| E-17 | The evaluate items (issue types, UI SDK, the Antigravity conversation API) end in a written decision in the docs, not in code | There is nothing to build until the decision is made |

## 2026-12-01 — BUILD_PLAN owners and GitHub issue types (decision)

Decision: keep the owner tags in `BUILD_PLAN.md` as plain text (`[AGENT]`, `[HUMAN]`, `[ADB]`, `[AUTO]`, `[LOCAL]`, `[CLOUD]`). Do not map them to GitHub issue types or fields.

Why:
- The board is read by the venue parser and by `sync-open-prs-build-plan`, which match the tags in the text. Issue types would add a second source of truth that those tools would not read.
- Issue types and fields are new for personal accounts (changelog 2026-11-11), and the repo has no issues that would use them yet. A mapping now would cost upkeep and gain nothing.
- The owner-only rows (`[HUMAN]`, `[ADB]`) need device and owner access that an issue field does not give.

Revisit when the repo starts filing issues for board rows, or when the sync script can read issue types.

## Appendix F (imported)

See `docs/BUILD_PLAN.md` Appendix F for product decisions 1–14 already made.

## 2026-12-01 — Local queue: UI SDK and Antigravity conversation API (rows 165, 166)

| # | Decision | Why |
|---|---|---|
| LQ-165 | Do not adopt UI SDK (ui-sdk.dev) for agent-driven settings or approval UI now. Keep the phone's own approval and settings sheets. Revisit when it leaves beta and its license is confirmed. | The site calls itself a behaviour library for agents ("beta, so some APIs may still change"); its docs read did not show a `needs-a-person` mark or any approval component; the license is not stated on the pages read (the source is github.com/vercel-labs/ui, not opened). The phone is plain JavaScript with its own tests, so a beta library would add a dependency and frameworks Iris does not use. Sources read: https://ui-sdk.dev/ and https://ui-sdk.dev/docs (2026-12-01). |
| LQ-166 | Defer the adapter-antigravity thread listing. Build it only once the SDK documents a callable method that works headless from the host. | The Antigravity changelog v2.35.0 (2026-11-23) says agents, scripts and automations "can now use the built-in Conversation Management API" to list and inspect local conversations, but the page read does not name the method or its surface. The dynamic-workflows page documents `trajectory(...)`, which reads only the current conversation's earlier steps, so it does not list threads. Sources: https://antigravity.google/docs/changelog and https://antigravity.google/docs/dynamic-workflows/ (2026-12-01). The changelog read was truncated after about 40k of 509k characters. |
