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
| C-24 | The Android back button closes an open menu first, and a chatbot returns to the bot list. The page answers through `window.irisBack`. The app leaves only on a second Back within about two seconds, after "Press Back again to exit". Escape and back navigation close a menu on the desktop app | The person asked for back to close a menu, not leave the app, and later asked for the same from a chatbot plus a second press to exit. A plain `onBackPressed` override never ran on current Android, so the callback goes through the back dispatcher |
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
## 2026-12-04 — Images tab: answers to the spec's seven open questions

Decided on judgment under the standing board-decisions rule. Each can be reversed by editing `docs/specs/images-tab.md`.

| # | Question | Decision | Why |
|---|---|---|---|
| IMG-1 | Which engines first | ComfyUI, Automatic1111/Forge, and one OpenAI-style images endpoint through the pool | Two local engines cover most home setups; one cloud shape covers many providers. All three are plain HTTP, so no new dependency. |
| IMG-2 | Cloud engines in Unrestricted | Local only, unless the user marks a cloud engine whose terms allow it | Provider terms, not Iris, decide what a cloud engine may make. The user marks the exception on their own account. |
| IMG-3 | Quality score | The user's own picks (keep, discard, re-roll, blind A/B). No automated scorer | A scorer needs a new dependency and a model that disagrees with the user's taste. |
| IMG-4 | Safe mode check on local engines | Prompt check plus the engine's own safety checker. No image classifier now | An image classifier is a new dependency and cannot be verified here. The limit is stated in the spec. |
| IMG-5 | Image storage and size | Full images stay on the host under the Iris home folder; the phone gets a thumbnail first and the full image on request; cap 8 MB per image over the control channel (one constant, not measured on a device) | Keeps the pairing and control path light, and matches the "never await heavy work on pair" rule. |
| IMG-6 | Where Unrestricted is set | Once per host, in Settings | A per-thread switch is easy to leave on by mistake. One visible host setting, with a badge, is harder to miss. |
| IMG-7 | "Use in repo" | Not in the first build | It crosses into the approvals flow and needs its own row. |
### Images tab: two deviations from the spec, 2026-12-04

- IMG-5 follow-up: there are no thumbnails. Resizing needs an image library and none may be added, so the gallery asks for each full image on its own, up to the 8 MB cap. A thumbnail row can follow if a library is approved.
- IMG-6 follow-up: the Unrestricted switch sits in the Images tab's Settings sheet, not the main Settings sheet, because the main sheet is outside the Images rows' scope.

## 2026-12-04 — Board row 75: pinned actions and composer titles

Decided on judgment under the standing board-decisions rule. Each can be reversed by editing the CSS named here. `quick-menu.js` was removed by board row 71.

| # | Decision | Why |
|---|---|---|
| R75-1 | Pinned quick actions stay behind the pin button in every orientation. The chip row above the message box is removed. | The row asks for them back out of the box. The pin menu already shows every chip, and the regression test forbids the row. Superseded 2026-12-13 by board row 71: the Pinned menu is removed. |
| R75-2 | The icons under the message box show their titles in landscape and on desktop, and stay icon-only in portrait. The switch is `orientation`, the breakpoint the existing CSS and test already use. | Matches the row's wide and narrow split for phones. A portrait tablet, or a desktop window narrower than tall, stays icon-only. Accepted for now. |
| R75-3 | The title widths and padding use `!important`. | Each button has an id rule (`#sendMode`, `#img`, `#clipPush`, `#clipPull`, `#dictate`) that sets a 44 px width and 0 padding. An id outranks a class. The composer test pins those 44 px id rules, so the override has to win by importance. |
| R75-4 | `#clipPush` and `#clipPull` lose their `display: flex`, so the phone rule that hides them under 520 px applies. | `remote-b.css` loads after `remote-a.css`, so its flex rule beat the hide. With the clipboard buttons showing, Send ran off a 390 px screen. No script in `www` refers to these two ids, so hiding them on phones removes no working control. |
| R75-5 | The dead `.textWrap #dictate` rule and the 44 px right padding on the message box are removed. | The mic moved into the action row (E-4). Nothing sits in the box now, so the padding only narrowed the text. |
| R75-6 | Shell cache bumped to v145 (`sw.js`, `app-version.js`, and the pinned literal in `sw-assets.test.ts`). The `?v=` cache-busters on `remote-a.css`, `remote-b.css` and `boot.js` go up by one. | Installed phones keep the old shell and old assets until the cache name changes. The cache-busters need the same bump. |
## 2026-12-04 — Board row 73: live file view

Decided on judgment under the standing board-decisions rule.

| # | Decision | Why |
|---|---|---|
| LF-1 | The host pushes `files_refresh` after every turn end, on all five turn-complete paths in `control.ts`. The phone does not poll. | A turn end is when an agent can have changed files. Polling would run git with nothing new to see. |
| LF-2 | The host reads the changed files fresh, not through the 6 s cache, and sends the list even when it is empty. | A cached list right after a turn could miss the agent's edits. An empty list clears the phone's list once the changes are gone. |
| LF-3 | `files_refresh` goes only to paired phones. A failed read sends nothing. | Matches the permission prompts. If git fails, the phone keeps the list it has. |
| LF-4 | The open file reloads only when the file view is on screen and the file is in the changed list. A diff is never replaced. | A refresh should not change what the reader is looking at. |
| LF-5 | The reload repaints in place and keeps the scroll position. | A jump to the top while reading is the annoyance the row asks to remove. |
| LF-6 | Known limit: git lists only files it tracks, so a new file the agent creates does not appear until git tracks it. The Changes list has always worked this way. | Listing untracked files needs a second git call and a diff for files git has not seen. That is a separate change. |
| LF-7 | Shell bumped to v146 and UI_VERSION 146. `files-live.js` is added to the precache, and `boot.js` goes to `?v=89`. | The same reason as R75-6. The new module must be cached for offline use. |
## 2026-12-04 — Board row 72: full-chat turn memory log

Decided on judgment under the standing board-decisions rule.

| # | Decision | Why |
|---|---|---|
| CM-1 | Each chat gets its own append-only `turns.jsonl` (every turn, never rotated). The shared `chat-log.jsonl` keeps its 300-line rotation and still feeds the recent-turns preface. | The shared log drops early turns: it is rotated, and only its last 40 lines are read. A per-chat file keeps the first turn. |
| CM-2 | The summary is rule-based, not a model call: turn count, first request, the last six requests, and the latest reply, capped at 2,000 characters. | A model summary would spend tokens, and token spend needs the owner's approval. Rules keep the file short and predictable. |
| CM-3 | Notice-only copy ("Reply ready", "Image ready", "Submitted to Claude Code (cloud)", "Stopped: …") is never logged. | This is status text the host shows on phones and notifications, not something anyone said. The row's "lock-screen text" is read as this copy; the row does not define it. |
| CM-4 | Pairing codes and common keys and tokens (`sk-`, `pk-`, `rk-`, GitHub, Google, Slack, AWS, and bearer tokens) are removed before a turn is written. | The files are read by agents and may be shared. The patterns extend the redaction in `pool-runtime.ts` and the pairing-code rule in `thread-handoff.ts`. |
| CM-5 | The handoff names the two files relative to the Iris home (`chats/<chat>/turns.jsonl`), not by absolute path, and only once they exist. | The preface can reach a cloud model, and an absolute path carries the user's account name. A pointer to a missing file would send the next model nowhere. |
| CM-6 | A turn is kept in full up to 200,000 characters. A longer turn is cut in the middle with a marker. | "In full" needs a limit, so one runaway reply cannot fill the disk. |
| CM-7 | Turns recorded without a chat id go to `chats/default/`. | Scheduled runs and older clients send no chat id. |
| CM-8 | Known limit: the per-chat files cover turns recorded from this build on. Earlier turns stay only in the shared log and its archive. | There is no migration. Rebuilding old chats from the archive would be a separate change. |
| CM-9 | Auto switches to cloud on its own when the PC host is unreachable. Local asks first with a "Switch to Cloud?" prompt, and Cloud has nothing to switch. | The board row names this split. The old Auto hint said Auto asks before switching, which contradicted it. Entering Auto is the confirmation the user gives, so a second ask would be noise. The hint now says so. Cloud paths for chat and coding do not exist yet (board #25), so the prompt changes the mode and sends fail until the host returns. |
| CM-10 | Cloud coding (#25) talks to the Cursor v0 Cloud Agents API, the Claude Managed Agents sessions API, and the Antigravity interactions API (Gemini API preview), with injected fetch and no SDK. Repos must be github.com URLs. | The Cursor docs were unreachable (redirect to another host), so v0 shapes come from memory and need a live check. The Claude create page was read, but its response and repo-mount shapes are partly summarized, so the repo goes in the first message. Antigravity: the Gemini API docs (ai.google.dev, now aistudio.google.com/docs) document an Antigravity agent in preview. POST /v1beta/interactions starts a run with agent `antigravity-preview-09-2026` and an environment repository source; GET /v1beta/interactions/{id} polls it. The pages disagree on how a repo is cloned (prompt versus environment sources), so the sources form is used, and a ref is refused because that source has no ref field. A search snippet named `antigravity-preview-05-2026`; the fetched page says 09-2026, which is used. Not checked against a live key. GitHub-only matches #32. |
## 2026-12-04 — Board row 74: live view shelf height

Decided on judgment under the standing board-decisions rule. Each can be reversed in `apps/phone/www/css/remote-b.css` (the token, the foot, the pill) or `live-edit-ui.js` (the comment only).

| # | Decision | Why |
|---|---|---|
| S74-1 | The run card's real resting height is 53px, not the 40px the old token said. Its Stop button is 44px, with 4px padding above and below and a 1px border. | The 40px token never bound, because the 44px button set the height. In a page that loads the phone's own CSS, the card measured 52.8px at device pixel ratio 1.25, so the row's "same resting height" needs the measured value. |
| S74-2 | One token, `--foot-bar-h: 53px`, is set once on `:root`. The run card and the live foot both use it as their minimum height. | One value cannot drift between the two bars. A whole-pixel value avoids a fractional mismatch: the 1px border snaps to device pixels (0.8px at ratio 1.25), so 52.8px would fit only one screen density. The card moves from 52.8px to 53px, which is not visible. |
| S74-3 | The Show all pill gets `margin: 2px 0`. Its tap target stays 44px. | With the pill at 44px and no margin, the bar would not grow at all: the foot's own padding and border already fill to 53px. The margin makes the pill's box 48px, so the foot grows by about 4px while the pill shows (56.8px at ratio 1.25) and shrinks back to 53px when hidden. |
| S74-4 | The live foot's resting height moves from 44px to 53px. | This follows from matching the chat card, which the row asks for. The live feed loses 9px at rest, and about 4px while the pill shows. Stated so the trade is visible. |
| S74-5 | The old assertions are replaced: the live foot's 44px minimum, and the 40px token. The pill's margin is asserted. | Test first. The old assertions pinned the design this row changes. The three changed or new assertions failed before the CSS change, and all pass after it. |
| S74-6 | Shell bumped to v147 (`sw.js`, `app-version.js`, and the pinned literal in `sw-assets.test.ts`). `remote-b.css` is `?v=87` in `index.html`. The `live-edit-ui.js` change is a comment only. | The same reason as R75-6 and LF-7. |
| S74-7 | Known limit: the match holds only while the card rests at its 53px minimum. The check used a one-line run title, in a fixture page at ratio 1.25. The running app was not opened, because there is no paired host here. | A taller card, such as one whose title wraps, would no longer match the foot. A fixture is not the running app, so the live view was not seen on a phone. |
## 2026-12-04 — Board row 70: cross-engine hybrid pipelines

Decided on judgment under the standing board-decisions rule. Each can be reversed in `packages/host/src/image-pipeline.ts` (the step rules), `packages/pool/src/image/a1111.ts` (the request bodies), or `apps/phone/www/images-tab-model.js` (the phone's rules).

| # | Decision | Why |
|---|---|---|
| D70-1 | A recipe has at most 8 steps (`MAX_RECIPE_STEPS` on the host, `RECIPE_STEP_LIMIT` on the phone). | Each step can be a paid call. The cap keeps one tap from running away. |
| D70-2 | The first step must be generate. Every later step takes the previous picture as its input. | img2img, inpaint and upscale need a picture to work on, so a recipe that starts with one has nothing to start from. Refused when saved and again when run. |
| D70-3 | Each step obeys the mode of the engine it runs on, and the whole plan (engine and cost per step) is made before anything runs. | Row 70 asks that each step obey its engine's content mode. Planning first means every step's engine and cost are known before the first call. |
| D70-4 | Inpaint runs on the host only. The phone's step list offers generate, img2img and upscale. | The phone has no mask painter, so it cannot make a mask. A host-side inpaint step still fails before any engine runs if its mask is missing. |
| D70-5 | A mask marks the area to repaint in white. The A1111 body sends `inpainting_mask_invert: 0`, `inpainting_fill: 1` (keep the original under the mask), `inpaint_full_res: false` and `mask_blur: 4`. | White-to-repaint is the convention A1111 expects with invert 0. The other values are sensible defaults, not tuned on a real install. |
| D70-6 | Upscale uses A1111's built-in Lanczos resizer at 2× by default, in scale mode 0. | Lanczos ships with A1111, so no model download is needed. The 4× option is in the protocol but not on the phone. |
| D70-7 | img2img strength defaults to 0.6, and upscale scale to 2. The phone does not set either. | Row 70 does not need more controls on the phone. The protocol fields are there for a later control. |
| D70-8 | The phone requires a recipe name. The host would otherwise save a blank name as "Recipe". | Two recipes called "Recipe" cannot be told apart in the picker. |
| D70-9 | Save is enabled only when the phone's check passes. The check mirrors the host's step rules, plus the name rule in D70-8. | The phone and the host should never disagree about what a valid recipe is. |
| D70-10 | A recipe run uses the single-run guard and the Stop button that single images already use. | One run at a time keeps the cost and the GPU predictable. |
| D70-11 | A finished recipe notifies with the same fixed text as a single image. Its pictures join the same gallery, each with its own receipt. | The lock-screen rule: no prompt, engine or picture on the lock screen. Each receipt shows the engine and mode of its step. |
| D70-12 | The phone shows no cost before a recipe runs, though the host plans it. | Row 70 does not ask for an estimate on the phone. Showing it needs the plan sent to the phone, a separate change. |
Known limits: nothing was run against a live A1111 or Forge install. Only the A1111 adapter serves img2img, inpaint and upscale. The phone flow was checked in a browser page with simulated host replies, not on a paired phone.

## 2026-12-04 — Board row 71: local hardware and performance prober

Decided on judgment under the standing board-decisions rule. Each can be reversed in `packages/host/src/image-hardware-cache.ts` (where the probe is kept), `image-tuning.ts` (the step-down and measured-peak rules), or `image-service.ts` (the run path and the one-line summary).

| # | Decision | Why |
|---|---|---|
| D71-1 | The probe is kept in `image-hardware.json` in the `images-host` folder, which follows `IRIS_HOME` (else `~/.iris`) like the other host files. The host refreshes it in the background at start, and reads it when the Images tab asks for state. | Start-up never waits on `nvidia-smi`. The card's settings and measurements live in the same file, so they travel together. |
| D71-2 | Settings and measurements belong to one card. When the card's name or total memory changes, they are cleared. | A step-down or peak measured on one card says nothing about another card. |
| D71-3 | After an out-of-memory failure the host steps down once (batch, then size, then precision, the order `stepDown` already used), remembers the result for that model, and adds the step to the error line. It does not retry. | A retry could fail again and hold the user up. The remembered step means the next run starts lower. |
| D71-4 | A model that fails at the lowest settings is left out for that card. | It cannot run there, so Auto should not offer it. |
| D71-5 | A remembered precision is a ceiling: of the remembered and the computed precision, the lower-quality one is used. A remembered size and batch are caps. | A step-down should only ever lower settings. |
| D71-6 | A run's peak video memory replaces the prediction for its model and precision. The highest peak seen is kept. | A measurement is better than a prediction, and the highest is the safe number to plan with. |
| D71-7 | A run is measured only on an NVIDIA card with less than 2 GB in use before it. The card is sampled during the run, at most every two seconds, and once after it. | A busy card's total includes other programs and a loaded model, so its peak is not the run's own. The 2 GB limit leaves room for the desktop. It was not tuned on a real card. |
| D71-8 | "Another program" means video memory in use, less the Python image engines' processes (`nvidia-smi` compute apps). It is shown only at 1 GB or more, and is unknown when Windows hides a process's memory. | The summary must not guess. Windows hides memory for graphics programs, so a figure there would be a guess. |
| D71-9 | The budget still uses free memory, so another program's use already lowers what Auto allows. The new figure is for display. | The fit check already reflects other programs at probe time. Counting them twice would be wrong. |
| D71-10 | The "unknown memory never blocks" test uses a fresh folder. | A probe now lives in its folder, so reusing the folder would test the cache, not the unknown card. |
| D71-11 | The phone is unchanged. It prints the host's hardware line as sent, and that line now ends with the other-programs note when it applies. | The host already builds that line, so the note needs no phone change. |
Known limits: the tuned precision, batch size and resolution cap are chosen and remembered, but the A1111 request does not carry them yet, so engines still use their own settings. AMD and Apple cards are not measured. A card with a model already loaded is likely above the 2 GB idle limit, so measurements may be rare. Any Python process counts as an image engine, so a Python job that is not an image engine is not shown as another program. Nothing was run on a real GPU or against a live engine. The new code was tested with fake probes, fake GPU readings and the fake engine.

## 2026-12-04 — Board rows 76–83: ladders, bots, composer, error reports, image install

Decided on judgment under the standing board-decisions rule. Each can be reversed in the files named here.

| # | Decision | Why |
|---|---|---|
| R76-1 | The routing plan is in the status a paired phone gets (`status-reply.ts`). The phone asks for a fresh status when the Routing ladder opens. | The plan was missing from the status after pairing, so a new phone showed nothing until a sheet asked for status. |
| V77-1 | `venice-models.json` in the Iris home keeps the last non-empty live Venice list. `chooseVeniceModels` returns the saved list when the live list is empty (`venice-models-cache.ts`, `legs.ts`). | A Venice outage otherwise drops every Venice model from the chart. An empty list never replaces the saved one. |
| V77-2 | The routing page and the model chart repaint whenever a status is applied (`applySnap` in `boot.js`). | A status that arrives after a sheet opens would otherwise leave the sheet on old data. |
| A78-1 | Routing tiers come from each model's AA output price (`aa-tier.ts`). CursorBench plays no part in tiers or order. | The row asks for AA only. |
| A78-2 | The chart starts empty and opens on the AA coding category, even when a CursorBench category was saved. CursorBench stays labelled "reference only". | Its rows should not set the default view or the order. |
| A78-3 | Follow-up, not changed here: the Venice bot picker (`bot-router.ts`) ranks chat bots by `cat:overall`. `scripts/refresh-benchmarks.mjs` builds `overall` with no metric filter, so CursorBench is included. | Bot picks are outside this row. Changing them is a separate decision with its own tests. |
| E79-1 | A funded model is left out when another funded model has an AA score at least as high at a price no higher, and is strictly better on score or price. Models with no AA price or score are never left out. The rule applies in every band. | A Balanced or Performance pick that a cheaper model beats on AA is dropped, so no tokens go to it. |
| E79-2 | The order stays AA-only. The filter runs on the final list. | Filtering before or after ordering keeps the same models, so the result does not depend on which step comes first. |
| E79-3 | `quota-hold.test.ts` now checks the balanced band, not savings. The expected first model, `ag:claude`, is unchanged, and the test title says balanced. | Antigravity Claude has no AA price, so it sits in the balanced band as the last-resort tier. |
| E79-4 | `route-note.test.ts` now expects `ag:gemini-4-neon` for Max, not Opus 5.5 High. | Gemini 4 Neon scores 54.0 on AA against 53.2 for Opus 5.5 High, and costs $15 against $20 per million output tokens. |
| B80-1 | At 720 px and narrower, the Bots view fills the area above the footer. The results thread and the bot form body scroll inside it. | The view grew under the footer, which hid Save Bot. Measured at 390×844: Save Bot sits above the footer and takes taps. |
| C81-1 | Every composer action uses `.composer-actions > button`, with no colour set by id. Agent is an icon button with its label, like the others. | Attach, Queue and New chat each had their own colour. One class makes them match. |
| X82-1 | Errors are kept on the host in `~/.iris/errors/errors.jsonl` (trimmed to 300 lines once past 500) and on the phone in a 20-entry local log. Only paired phones send errors to the host. | Reports stay useful without a server. An unpaired phone has no host to send to. |
| X82-2 | Redaction follows `scripts/lib/privacy_report_sanitize.py`, the rules `report_issue.py` already uses. The host and the phone share one list, with the `sk-` key prefix added. | One list in both places, so a report is scrubbed the same way on either side. |
| X82-3 | The report opens a prefilled new-issue page for `edwardlthompson/iris` in a new tab. No token is used, and the user presses Submit. | The user sees and approves the issue before it is posted. |
| X82-4 | The sheet shows exactly what the issue will contain, and it updates as the user types. A caught error shows a banner that offers the report. | The user should never send something they have not seen. |
| I83-1 | _(superseded by I83-9)_ Row 83 stays ❌. The catalogue (`image-models.ts`), the resumable download, the SHA-256 check and the free-space check (`image-install.ts`) are built and tested. Nothing is wired to the phone, and nothing has been downloaded. | Downloads and the ComfyUI install need the user's approval of the files, sizes and drive first. |
| I83-2 | The install drive is D: (186 GB free), not C: (4 GB free, full). | C: cannot hold the models with room to spare. This is a pick the user still has to approve. |
| I83-3 | The models folder is set once on the phone and kept in `image-settings.json` (`comfyModels`). Nothing guesses a path. | ComfyUI can be installed anywhere, so a default would often be wrong. The Models sheet asks until a folder is saved. |
| I83-4 | The app installs model files only. ComfyUI itself is installed by hand (a git clone and a PyTorch CUDA venv on D:). `docs/specs/images-tab.md` is narrowed to match. | Installing ComfyUI pulls several GB of Python packages and a GPU-specific PyTorch build. The Models sheet covers the models, which is the part the user asked for. |
| I83-5 | One download runs at a time in the app. A second install is refused, and the reply names the one running. | Keeps the phone's progress unambiguous. The two test downloads were run in parallel from a script to save time. |
| I83-6 | The ComfyUI adapter takes its sampler settings from the checkpoint name. Turbo checkpoints get 4 steps, CFG 1 and euler_ancestral; the rest keep 20 steps, CFG 7 and euler. | SDXL-Turbo is built to run without guidance, so CFG 7 would spoil its output. |
| I83-7 | A job names its checkpoint in a `model` field. The adapter checks it against the engine's list before queuing, and the error says what to check. | ComfyUI's own error is vague. Checking first keeps a bad name out of the queue. |
| I83-8 | "Test image" sends one fixed Safe prompt, "a lighthouse on a rocky coast at dawn, oil painting", at 512×512. It appears only once ComfyUI lists the model. | A fixed prompt makes the two models comparable, and both handle 512×512 well. |
| I83-9 | Row 83 is paused at the test-image step and stays ❌. The two models stay on D:. The ComfyUI and preview servers were stopped to free memory, and the open work is in to-do rows on the board. The approvals I83-2 was waiting on are given: the two downloads, the ComfyUI install on D:, and test images with each model. | Windows is short of commit memory: about 60 of 65 GB in use, and the 1.5 GB page file on C: is full. ComfyUI ran out of memory while it loaded or decoded each model, and four restarts with other memory flags did not fix it. The user expects to try Linux, so the test images move there. |
Known limits: the Models sheet is not checked on a paired phone. The Venice bot picker still reads CursorBench through `cat:overall` (A78-3). The bots view and the error sheet were checked in the built-in browser, not on a paired phone.

## 2026-12-04 — Board fixes: pnpm, Venice ladder, bot fallback, long-press copy

| # | Decision | Why |
|---|---|---|
| P84-1 | The root `build` skips `@iris/desktop`, whose `tauri build` needs a Rust toolchain; `pnpm build:desktop` builds it. `pnpm host` builds the host's workspace dependencies, then starts the host. `@iris/usage` has a `tsconfig.build.json` with composite off for its tsup build, and the root and host tsconfigs reference it; `adapter-antigravity` references `adapter-cursor`. The root Vitest config aliases `@iris/usage` to its source. `.gitignore` un-ignores `**/fixtures/**/*.log`. Prettier formatted the files lint flagged and this work's files. | A fresh copy stopped at the desktop app's `tauri build` inside `pnpm build`. `pnpm typecheck` could not find `@iris/usage` or `@iris/adapter-cursor`, which had no project references. `pnpm test` could not resolve `@iris/usage` without its dist, and the cloudflared fixture logs were git-ignored, so 7 test files failed. `pnpm host` imports `usage` through its dist, which a clean checkout lacks. Lint had seven unformatted files before this work (board row 63). The first install prints one `Failed to create bin` warning for `iris-usage`; a reinstall after the build is clean. The CLI stays, because `packages/usage/src/cli.ts` is a real command. No unit test covers P84-1: the check is a fresh-copy run of `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm lint`, `pnpm test` and `pnpm build` in a new folder without `dist`, `node_modules` or `*.tsbuildinfo`. |
| V84-1 | The Venice key is read first from `litellm.env` in the Iris folder (`IRIS_HOME`, else `~/.iris`), the file the local LiteLLM proxy reads, then from the process environment. `readVeniceKey` serves `legs.ts`, `venice-featured.ts` and `venice-direct.ts`. | A host started before the key was saved has no key in its environment, because `setx` does not reach a running process. The Venice model list then never loaded, and the ladder fell back to three models. |
| V84-2 | A vendor is lit when the user has access: a connected leg, or a Venice model from that vendor. Quota and token balance no longer dim a vendor. | The user does not want dimming for token balance, and wants every Venice model their keys reach. Venice models from vendors with no ladder row (Qwen, Mistral, Moonshot, Amazon, Cohere) still stay off the chart, because the chart can only place models that have benchmark data. Update 2026-12-11: MiniMax has ladder rows now that the AA scores are imported, so it is no longer in that list. Venice's MiniMax M2.5 is retired (end date 3 Dec 2026); its served models are M3 Preview, M3.1 Flash and M4. |
| V84-3 | Venice retirements are noted in code and recorded by the daily check. `VENICE_RETIRED_MODELS` lists `z-ai-glm-5-turbo`, missing from the saved list since commit `df7bb28` (2026-12-19). The daily check in `scripts/refresh-benchmarks.mjs` keeps a `retiredModels` record in `apps/phone/www/venice-models.json`: each id with the day it was first seen missing, kept until Venice lists it again. `legs.ts` drops those ids too (`persistedRetiredVeniceIds`), except an id that today's live Venice list shows (`recordedRetiredNotLive`). | The saved list dropped GLM 5 Turbo in a commit, not in the daily check, so the check never saw it go missing. The check's `retired` list covers one run only and is rewritten each run, so it kept no record. An empty Venice answer keeps the record. A one-day gap in Venice's list must not hide a model that is listed again. |
| B84-1 | When the LiteLLM pool cannot answer a bot (every candidate fails, or `/bot run` errors), the prompt goes straight to Venice with `openai-gpt-4o-mini-2024-07-18`, using the key from V84-1. The reply's note says the pool could not answer. The fallback is text only, so a repo-mode bot loses its tools for that reply, and the reply shows no cost. | 19 of 580 pool responses in the log were 402s. A direct Venice call on the same key returned 200 on 2026-12-04, and Venice has its own balance. The same model is already the last pool candidate `bot_run` tries. `control-bot-fallback.test.ts` covers the pool-answers, Venice-answers and both-fail paths. |
| C84-1 | The Paste and Copy buttons (`clipPush`, `clipPull`) are removed from the message area, with their CSS rules and test references. | Long-press copy on each message replaces them. |
| L84-1 | A 500 ms hold on a sent message or a reply copies its full stored text (the markdown source for replies), with a 10 px movement limit. A short note reads "Copied" or "Copy failed". Right-clicks are unchanged: the system menu is blocked only while a press is in progress. | One-go copy of a whole message on touch and mouse. Copying the stored text keeps code, lists and links intact. |
## 2026-12-05 — Bot parity Phase 0

| # | Decision | Why |
|---|---|---|
| P85-1 | The request to begin execution is taken as the go-ahead that spec decision 7 waits for, so Phase 0 rows are worked in order. | Decision 7 is the only gate on starting 0.13, and the owner asked for the plan to be executed. |
| B85-1 | Each chat bot keeps its own memory file, `bot-memory/<botId>.md`. The file keeps the newest 6,000 characters, and the prompt reads the newest 4,000, cut at a line break. | 0.4 asks for a size cap. One file per bot keeps one bot's notes out of another bot's prompt. |
| B85-2 | Only chat bots get `botMemoryId`. Repo bots keep the shared repo memory. | The pool cannot tell a chat bot from a repo bot otherwise. 0.4 says repo bots keep the repo memory. |
| B85-3 | A picture whose data is 1,500,000 characters or more is left out, and the first four of the rest reach the model. A model that refuses pictures with HTTP 400 is asked again with the text alone. | The four-picture cap is from 0.8. The size check is in `userContent` in `pool-tools.ts`. The retry lets a model that cannot read pictures still answer. |
| B85-4 | Reply details (answering model, reason, cost) sit under the reply text on the phone, and the header no longer repeats the model. | 0.11 asks for them under each reply, and the header repeated the model that the new line now shows. |
| B85-5 | The bots doc ties each ✅ to the test files that cover it, and marks each gap 🔲 with its kind: a device check, a test not yet written, or an owner decision. | 0.12 makes the doc the checklist for Phase 0. Named tests can be checked by anyone. |
| T85-1 | Seven control test files stub `startPermissionWatch`. | `createControlHandler` starts the watch and never stops it. The watch writes a heartbeat into `IRIS_HOME` every half second. Four files wrote into the live Iris folder, where a failed rename gave an unhandled EPERM and exit 1. The other three left a timer running into their temp folder. |
| G85-1 | The gate policy is unchanged: timeouts and the worker count are not raised or capped. The closing run is one green run. | Earlier full runs failed under load (15 s timeouts, `fetch failed` to the stub proxy) and passed when run alone. Changing timeouts or workers changes every row's gate, so it is left for the owner to decide. |
## 2026-12-05 — Bot page density, dual-pane Files and load-sensitive tests

| # | Decision | Why |
|---|---|---|
| D86-1 | The bot page starts on Compact, with a Comfortable / Compact switch in the bots rail, above the bot list. | The owner asked for the compact layout. `docs/ux-ui-guidelines.md` allows compact behind an explicit density control, and the switch is that control. |
| D86-2 | The choice is saved as `iris.botsDensity` in local storage. Any value other than `comfortable` reads as Compact. | A missing or damaged saved value cannot blank the page or change its default. |
| D86-3 | The shell cache and the UI number move together to v154: `CACHE` in `sw.js` and `UI_VERSION` in `app-version.js`. | The asset list changed, and `update-ui.test.ts` pins `UI_VERSION` to the cache number. |
| R86-1 | In dual pane, Files is hidden unless it is the side view. | The forced `display: flex` on `#paneView` kept Files on screen, so Bots loaded in a second row under both panes. `shell.js` already gives the side view its `active` class. |
| T86-1 | Six test files give their slow tests a 60 s timeout. `vitest.config.ts` is not touched, and its `testTimeout` stays at 15 s. | G85-1 keeps the gate policy unchanged. Per-test timeouts limit the change to the tests that time out. |
| T86-2 | The `workspace-lock` git helper times out after 10 s, not 3 s. | One rev-parse took over 3 s on a loaded Windows run, and the repo catalog then reported "Not a local git repository". This is production code, so it also applies to real use. |
## 2026-12-05 — Bot approvals reach the phone

| # | Decision | Why |
|---|---|---|
| B86-1 | A bot's peer question and its document steps keep the approval ladder. They ask at Ask and Auto, and Turbo asks for nothing. The ladder itself is not changed. | The owner's approval level is the safety control, so it stays as it is. Turbo is the hands-free level for a bot the owner trusts. |
| B86-2 | A bot's approval goes to every open paired phone, and the first Allow or Deny answers it. With no open phone, the step is refused at once. | On 2026-12-05 the ADB Asker's prompt went only to the socket that sent the message, and it was never shown, so the turn waited the full 30 minutes. A phone that has dropped cannot answer, so a quick refusal is safer than a silent wait. |
| B86-3 | A bot's approval opens as a sheet on any tab, and names the bot. The chat's action bar is no longer used for bot approvals. | The action bar sits in the chat view, which is hidden on the Bots tab, so the prompt was not visible where the bot was waiting. |
| B86-4 | An `ask_bot` step reads "Ask <bot>: <question>", and a document step reads "Make a file: <title> (<kind>)". | The owner has to see what they are allowing. The old summary named only the bot. |
| B86-5 | The shell cache and the UI number move together to v155, and `bot-approval-sheet.js` joins the precache list. | D86-3 pins them together, and `sw-assets.test.ts` checks the precache list. |
## 2026-12-05 — Hold the release-please merge

| # | Decision | Why |
|---|---|---|
| S86-1 | `/build` does not merge release-please's PR #29 (`chore(main): release 0.6.0`). The row stays open, with a hold note on the board. | #29 adds only the 0.6.0 version bump, CHANGELOG and `app-version.js` on top of main. The 0.6.0 code (`52c0a2c` and the UI 141 work) is on `release-prep` (#34), which conflicts with main, so a merge would stamp main as 0.6.0 without that code. A merge to main also publishes, which needs the owner's OK. |
| S86-2 | The owner decides what ships: resolve #34's conflict and merge it, then close #29, or hold the release. | The build loop moves to the local queue only after this sprint is complete, so the queue waits on this decision. |
## 2026-12-05 — Ship 0.6.0 from release-prep

| # | Decision | Why |
|---|---|---|
| S86-3 | Shipped 0.6.0 from `release-prep`. The PR https://github.com/edwardlthompson/iris/pull/34 was merged into `main` as merge commit `ba9ddda`, and the release-please PR https://github.com/edwardlthompson/iris/pull/29 was closed without merging. | The owner chose this (S86-2). The 0.6.0 code is only on release-prep, and PR 29 carried just the version bump and CHANGELOG. Merge commits match the earlier release merges (`990d79c`, `35f278f`). |
| S86-4 | A test-only commit, `4f14dd0`, stubs the permission watch in the seven committed control test files. | The committed suite exited 1 on this PC while the live host ran. `control-loopback.test.ts` wrote `host.alive.json` into the live Iris folder, and the rename failed with EPERM. The stub was already in the working tree (T85-1), so the release needed it committed. |
| S86-5 | PR 34 was merged before its CI finished, and CI was not re-checked first. The `Iris - Lint, Test` job then failed at the install step with `ERR_PNPM_FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE`, so lint and tests never ran in CI. | Main has no branch protection, so the merge was not blocked. The same job also failed on earlier main runs (`e3cbf70`, `69ad223`). The repo pins `pnpm@12.25.1`, and the local checks used pnpm 9.15.9. |
| S86-6 | The lockfile is not fixed on main. Regenerating `pnpm-lock.yaml` with pnpm 12.25.1 changes 944 lines, so it is not pushed. The regenerated patch is kept outside the repo for review. | A lockfile change on main is outward-facing, and a change this size needs the owner to review it or to choose a different pnpm pin. |
## 2026-12-05 — Merge the 0.7.0 release

| # | Decision | Why |
|---|---|---|
| S86-7 | Merged release-please PR https://github.com/edwardlthompson/iris/pull/35 (`chore(main): release 0.7.0`, head `4041d9b`) into `main` as merge commit `5110096` at 22:43:45Z. release-please then created tag `v0.7.0` and the GitHub release. There is no `v0.6.0` tag. | The owner chose to merge 0.7.0 rather than tag 0.6.0. PR 35 bumps `.release-please-manifest.json` and `APP_VERSION` from 0.6.0 to 0.7.0 and adds the CHANGELOG entry. Its only checks on the head were Dependency Review and Sync BUILD_PLAN open PRs, both green, so the first CI run was on the merge commit. |
| S86-8 | CI on the merge commit `5110096` (run `47578513638`) finished red, and nothing is fixed yet. `Iris - Lint, Test` failed with the S86-5 lockfile error. `Template Upgrade Simulation` (Linux and Windows) and `Validate Bootstrap Artifacts` failed on a Python test that cannot import `pytest` on the runner (`No module named 'pytest'`). | As with S86-5, the merge went in before CI had run on the code. The release workflow (run `47578538374`, a `workflow_dispatch` by github-actions[bot] on `3ff5a3b`) uploaded the SBOM assets. `3ff5a3b` changes only `BUILD_PLAN.md`, so the code matches `5110096`. The lockfile fix stays with the owner (S86-6). The `pytest` failures are not investigated beyond the error line. |
## 2026-12-05 — Board items decided by judgment

| # | Decision | Why |
|---|---|---|
| S86-9 | Row 103 (commit or hold the uncommitted work on `release-prep`): hold. The work stays uncommitted. | The tree mixes work from several sessions, including the untracked `packages/host/src/bot-run.ts`. One commit would bundle unreviewed changes. Holding can be reversed, and the row says holding is the default. The build loop's next row, P3 (split `bot-run.ts`), needs this work landed, so the loop stops there until the owner says commit. |
| S86-10 | Row 104 (Windows update restarts during schedules): the group policy, as the spec recommends. The change waits for the owner's OK, and the row stays open. | `docs/specs/bot-parity-plan.md` (0.7) recommends the policy, because schedules can run at any hour and Active hours covers at most 18 hours a day. The policy needs admin rights and changes a system setting, so it is not applied here. |
| S86-11 | Row 105 (restore the preset, model, leg and approval settings): nothing is written back to `~/.iris/ui-prefs.json`. The owner re-picks the settings in the app, and the row stays open. | The old values are not saved anywhere else. A guessed approval level could let edits run without a tap, because Turbo asks for nothing. The owner should set it. |
| S86-12 | Row 106 (ComfyUI models folder for image installs): `D:/ComfyUI/models/checkpoints`. | The folder exists on this PC, and it is the row's suggestion. The Images tab has an empty input for the folder, with that path as its placeholder, and no code sets a value. |
| S86-13 | Row 76 (split `bot-run.ts`, P3): marked blocked (❌) and skipped so the queue goes on. S86-9 still holds the commit, so the split waits for the owner. This changes the stop in S86-9: the loop skips P3 and keeps going, but nothing is committed. | The owner asked to work the open items, and one held row should not stop the rest. Skipping commits nothing, so the hold itself stands. |
| S86-14 | GitHub connector reads (row 77): a read runs at Turbo, Auto and Ask, and asks first at Ultra. | The approval ladder already says which kinds ask at each level, and reads ask only at Ultra. Using that rule keeps bot reads consistent with other bot tools. |
| S86-15 | GitHub connector writes (row 77): a comment or a new PR is held until the owner approves it, at every level, Turbo included. | The spec says to comment or open a PR only after approval. Both are visible to other people, so no level skips the hold. |
| S86-16 | GitHub connector (row 77) has no merge path. Every `gh` call passes `assertNotMerge`, and the class has no merge method. | The spec says a bot never merges. The check reads the command words, not the body text, so a comment that says 'merge soon' still goes through. |
| S86-17 | GitHub connector polling (row 77): `pollOnce` runs one poll and returns what changed plus the CI checks. The schedule belongs to row 78 (routines). | The spec puts GitHub events in the Phase 1 trigger module. A second scheduler here would duplicate it. |
| S86-18 | GitHub connector (row 77) runs `gh` through `execFile` with an argument array, no shell, and a 20-second timeout. Non-zero exit with output is returned as data. | With no shell, titles and bodies cannot inject commands. `gh pr checks` exits non-zero when a check fails, and that list is still wanted. |
| S86-19 | GitHub connector (row 77): when one item comes from two searches, the first source wins (authored, then review requests, then issues, then mentions). | A PR you wrote and were mentioned on stays a PR, and the poll keeps one updatedAt per item. |
| S86-20 | Routines (row 78) have three triggers: schedule, watch and GitHub. The Run now button is a manual run. The existing schedules in `bots-schedules.ts` are not changed, so a routine with a schedule trigger is a second path until the owner decides whether to move them. | Schedules already run and are tested. Changing them now would add risk without the gain the spec asks for. |
| S86-21 | Routine limits (row 78) use in-memory hourly windows. A restart empties them. Each routine's last run time is saved, so the five-minute gap holds across a restart. | The limits guard against a runaway loop within one running host. Saving the hourly windows adds state for little benefit. |
| S86-22 | Watched pages (row 78): the hash ignores spacing, a failed fetch keeps the last hash, and each redirect is checked. Local and private hosts are refused by name and by address. A public name that resolves to a private address is not caught; this gap is recorded here. | The spec wants a changed-page check without a flood of false changes. Refusing private hosts stops a watched page from reaching the owner's own network. |
| S86-23 | Judgment check (row 78): a judge that fails counts as no. The main turn does not run, and the run record says the check failed. | A broken check must not start a turn that the owner's rule was meant to hold back. |
| S86-24 | GitHub triggers (row 78) share one poll every 5 minutes. The first poll is a baseline, so existing items do not fire. Nothing is polled when reads are held at Ultra, because a held poll never runs. | Keeps the GitHub calls few. Without a baseline, every open PR would fire on the first start. |
| S86-25 | Row 78's scope lists only `triggers/` and the phone form. The spec's Files line also names routes in `control.ts`. Those routes are the next step, and `control.ts` is added to the row's scope when that work starts. | The editor cannot work without the routes. Recording the scope change keeps it visible instead of editing the file quietly. |
| S86-26 | Row 78's scope also covers `apps/phone/www/bots-tab.js` and `apps/phone/www/boot.js`, and adds `apps/phone/src/bots-routines-form.test.ts`. The form helpers stay in `bots-tab-form.js`. The phone gets a routines panel, its click and submit branches, a `routines_list` handler, and three actions that send `routine_save`, `routine_delete` and `routine_run_now`. | The routes are wired in `control.ts` (S86-25), and the phone reaches them only through these two files, so the editor cannot work without them. The helpers are pure, so the test covers the form-to-routine mapping without a device. The device check is not run, and the row says so. |
| S86-27 | Row 78 is marked done (✅) with its checks not run. The editor's accessibility, its device or browser check, and the live watched-page, GitHub and judge calls are listed as unchecked in the row and in `docs/features/routines.md`. | The owner's sprint rule says to name a device check as unchecked rather than hold the row. The trigger core, the routes, the loop, and the editor's helpers are all tested. What is left needs a device or a live service. |
| S86-28 | Browser read (row 79) uses `playwright-core`, pinned to 1.65.2, not the full `playwright` package. It drives Chrome or Edge already on the computer, so install does not download a browser. `IRIS_BROWSER_PATH` overrides the search. | The spec names Playwright, pinned. The full package's browser download is a file download, so it needs the owner's OK. An installed Chrome or Edge covers the read without it. |
| S86-29 | The domain allowlist holds bare host names, and an entry covers its subdomains. A page must be public http or https and on the list, and every request the page makes must be on the list too. Other requests are aborted, redirects included. | A page on an allowed host could otherwise load a script or redirect to any host. The public-address check is the string check used for watched pages, so the DNS gap in S86-22 applies here too. |
| S86-30 | Adding `playwright-core` with pnpm 9.15.9, the version the lockfile already uses, moved the uncommitted `pnpm-lock.yaml` diff from +2013/-11 to +1838/-3. pnpm re-resolved entries that were out of date. The lockfile stays held with the rest of the lockfile work. | Regenerating with the pinned pnpm 12.25.1 is still owed (S86-6), and that regeneration may change the Playwright entries too. Keeping the lockfile held matches S86-6. |
| S86-31 | Row 79 is marked done for the module. Not built: the bot's tool list, the phone prompt at Ask, and a per-bot allowlist stored with the bot. Not run: the live read, because no Chrome or Edge is installed on this computer. These are listed as unchecked in the row and in `docs/features/browser-read.md`. | The row's scope is `packages/host/src/browser/` only, as row 77's wiring was. The approval and the allowlist are injected inputs, so the wiring can be added later without changing the module. |
| S86-32 | Browser actions (row 80, Phase 4b): every action goes through the approval ladder. A read is kind `read`, which asks only at Ultra. A click or a typed value is kind `other`, which asks at Auto, Ask and Ultra, not at Turbo. A typed value into a password field is refused before any approval. The page's address is checked against the allowlist before each action. The question to the owner names the action and leaves out typed text. | The row says clicks and typing run through the bot's approval level, so the ladder decides which actions ask. No ACP kind names a page click, so an act takes `other`, the ladder's fallback kind. Reads follow the ladder's Ultra rule, which asks before every tool use, reads included, as GitHub reads do at Ultra (S86-14). The password check runs first, so a refused type never reaches the owner. |
| S86-33 | Browser sign-in handoff and secure fill (row 80, Phase 4c) are not built. Row 80 is marked blocked (❌) until the security review the row asks for is done. Phase 4b is built and tested (S86-32), but no live browser has run it (S86-31). | Phase 4c stores a secret for each bot and types it into a sign-in page, so a leak or a wrong fill would expose the owner's accounts. The row says a review is needed before release, and that review is the owner's to make, so the row is blocked rather than built. The loop skips the row and goes on, as in S86-13. |
| S86-34 | Row 81 (Phase 7, multi-model) is blocked for this pass (❌). Its scope names two host files, but 7.1 needs the pool call path, a local-only setting on the bot, and a phone toggle. 7.2 to 7.7 need the phone and tool wiring too. | The spec sequences 7.1 to 7.4 first. Widening the scope across four or more files, with no live local model to test against, is a decision for the owner, so the row stays open for one. |
| S86-35 | Rows 82 to 85 (Phases 2, 3b, 5 and 6) are blocked for this pass (❌) and not started. Row 83 needs OAuth client registrations that only the owner can create. Row 85 needs a speech model download, which needs the owner's OK. Rows 82 and 84 need routes or phone panels outside their listed files. | Each is a multi-file feature with a design choice or an owner step. Starting one without a clear first slice would mean a large change, so the owner should pick the first slice. |
| S86-36 | Rows 87 and 88 (ComfyUI test images) are blocked (❌) by the same memory limit as row 86. | The test images need ComfyUI to run, and ComfyUI runs out of memory on this PC. The row says a machine with more free memory, or Linux, is needed. |
| S86-37 | Rows 90, 94, 95 and 96 are blocked (❌) for this pass. Row 90 is a protocol change. Row 94 touches the lockfile that is held by S86-6. Row 95 needs a captured CLI 1.5.25 session and a device check. Row 96 needs an emulator image download. | Each needs a step outside this pass: an owner decision and a security review (90), the lockfile decision in S86-6 (94), a captured session and a device check (95), and an owner OK for the download (96). |
| S86-38 | Row 91 (Antigravity quota poll) reads the quota from `agy usage --json` first, with `agy -p /usage` as the fallback. Credits still come from `agy -p /credits`, because Antigravity 1.5.25 has no credits command. A new `agyVersionWarning` in `packages/usage/src/antigravity.ts` warns when `agy --version` is older than 1.5.24, and `setupLeg` in `packages/host/src/leg-setup.ts` shows it. The row's scope is widened to add `leg-setup.ts`. | The row asks for the warning in leg setup, and the setup status is built in that file, so the scope had to grow by that one file. The print-mode path resumed unrelated conversations before 1.5.24, so keeping `-p` for credits is safe on the CLI the warning asks for. The row's own rationale is met on 1.5.24 and later, and the credits call is named here so the owner can see it. |
| S86-39 | Row 92 (LiteLLM floor) moves the floor to 1.112.2 in the pool constant, the MSI and deb metadata, the Windows install hint, the artifact test and THREAT_MODEL. The 1.108.25 LTS line is named in the hint and the threat model as accepted. No code checks the version at run time, so the acceptance is a setup rule, and the constant's comment now says so. The generated config carries no version, so it is unchanged. | The row names the places the floor is written down, so they move together, and the artifact test keeps them in step. A runtime check would be new behaviour the row did not ask for, so it is not added. The old comment said pool mode refuses older builds, which no code does, so it is corrected rather than left to mislead. |
| S86-40 | Row 93 (MCP pins) sets `optional_min_pins` in `.cursor/mcp-allowlist.json` to server-filesystem 2.4.2, server-everything 2.4.1, mcp-server-git 2026.12.5 and mcp-server-fetch 2026.12.5. `docs/MCP_RECIPES.md` gets the same versions in its reference-server table and command snippets, and the Inspector floor moves to ≥2.18.0 or ≥1.0.8. The example files and `scripts/lib/mcp_allowlist.py` are unchanged, since they hold no reference-server pins. | The versions are the packages in the v2.7.0 release notes, which fix 32 advisories (5 critical, all in mcp-server-git). The Inspector floor is documentation only, because the template does not install the Inspector. The 1.0.8 floor is named because it carries both GHSA-2mr9-588x-f57x and GHSA-v2hc-926m-x3hr. server-memory is not in the allowlist, so it gets no pin, as the row's "if listed" clause allows. |
| S86-41 | Row 41 (Dependabot PR edwardlthompson/iris#36, minimatch 11.0.9 to 11.0.10 in `examples/web`) is squash-merged at 797bfe9 after the owner approved merging with CI red. | The same jobs fail on main's latest CI run (5110096), and the Dependabot auto-merge check failed on the PR only. That check exists to merge patch bumps only on green, so this merge was manual and skipped that gate; the owner chose it knowingly. Squash keeps the single Dependabot commit as one history entry, and the repo allows all three merge methods. |
| S86-42 | Release v0.7.0 (GitHub v0.7.0 had no installers): built from the v0.7.0 tag into `dist/release-assets` and not uploaded. Files: `Iris-0.7.0-android.apk` (4,205,828 bytes, versionCode 700, versionName 0.7.0), `Iris-0.7.0-windows-x64-setup.exe` (2,419,870 bytes), `SHA256SUMS.txt`. The owner runs the upload command. | The tag is the release, so the build comes from the tag and not from the uncommitted tree. The APK is signed with the owner's release key, and apksigner v2 verifies it. The in-app updater accepts both names (`pickAsset` test). Upload makes the files public, so it waits for the owner (CLAUDE.md: no publishing without approval). |
| S86-43 | `scripts/release-assets.mjs` fixed and re-run: a short work folder (`~/iris-rel`), `cap sync` to regenerate the git-ignored Capacitor plugin module, `local.properties` copied from this PC, the Gradle wrapper named by path, installers taken only from this build's output, and a `\\?\` delete when git cannot remove the checkout. | Four faults stopped the first run: the plugin module is missing from a fresh checkout; `NoDefaultCurrentDirectoryInExePath=1` on this PC stops `cmd` from finding `gradlew.bat`; deep `node_modules` paths hit git's Windows path limit on delete; and the bundle folder held older installers. `scripts/release-assets.test.mjs` covers the new helpers (10 pass). |
| S86-44 | Host restarted to load the bot fixes. The rebuilt bundle runs as PID 47516 on port 7842. The watchdog task was not running, so it was started hidden with `packaging/windows/host-watch.ps1`. | The standing rule allows a restart when no run is active: `~/.iris/cli-runs.json` is `[]`, no agent child was running, and the newest stream file was 465 minutes old. The bundle was built at 22:15, after the sources changed at 22:00 to 22:02. The desktop app was already running and was left alone. |
| S86-45 | No-reply bug (pasted issue 2): the 90-second turn cap counts only the agent's working time (`TurnClock`). Time spent waiting for the owner's approval or another bot does not count. | The cap counted approval waits, so a late reply was cut off and Asker reported no reply. Regression test: an owner hold of 1,500 ms against a 1,000 ms cap still ends with `end_turn`. |
| S86-46 | Approval sheet (pasted issue 1): names who asked, shows the whole question in a scroll box, and says what Allow and Deny do, including the 30-minute timeout. | The sheet cut the question short and did not name the asker. The settings guide's `display: none` rule hid the detail. A CSS contract test now guards it. |
| S86-47 | Composer Send button (pasted issue 3): the text box shrinks (`min-width: 0`), Send does not (`flex: none`), and the bar is `max-width: 100%`. | Before: Send ran to 347 to 404 px at a 360 px width. After: Send stays inside the viewport at 320, 360, 412 and 740 px with no horizontal overflow, measured in the browser pane. |
| S86-48 | Row 87 (raise the cross-spawn override to `>=7.1.1`) waits for PR #37 to merge, and for the owner's go-ahead to merge it. | PR #37 (`fix(ci): regenerate pnpm-lock.yaml with pinned pnpm 12.25.1`) is open, merge-clean and green. The override edits the same lockfile, so doing it first would conflict. Merging changes `main`, which CLAUDE.md does not allow without approval. After the merge: raise the override and regenerate the lockfile in one commit. |
| S86-49 | Row 77 (browser actions and sign-in handoff): use Microsoft Edge. | Edge is already installed on this PC and ships with Windows, so nothing is downloaded. Sign-ins stay with the owner. The row stays blocked until the approval design is built. |
| S86-50 | Row 79 (memory and skills): the first slice is view and forget per-bot memory. It is not built in this pass, and the row stays blocked. | Viewing and forgetting memory is the smallest slice on the row and the base for the shared profile facts and the skills library. Its tests come first when it is built. |
| S86-51 | Rows 83 to 85 (free image models and ComfyUI test images) stay blocked. The page-file change is the owner's system setting, and no second machine is available. | The commit limit is 65 GB, but free commit was 1.3 GB while a Gradle daemon was alive and 2.75 GB after it stopped. The JVM could not reserve a 1 GB heap at the first check. ComfyUI runs out of memory on this PC. Recommended: let Windows manage the page file size, then re-run rows 84 and 85. |
| S86-52 | Downloads for row 85 (the SDXL-Turbo model) and row 89 (the Android 18 Beta emulator image) wait for the owner's explicit permission. Both rows stay blocked. Nothing is downloaded in this pass. | The standing rule requires permission before any download, and both images are large. |
| S86-53 | Row 86 (hybrid ML-KEM-768 step in the session key) stays blocked for the owner's decision. | It changes the phone-to-host key exchange, so it needs a security review and the owner's approval before any code. That call is not made here. |
| S86-54 | Rows 78, 80, 81, 82 and 88 stay blocked for this pass. Each is a feature set, not a fix. Row 80 needs the owner's OAuth client registrations, and row 88 needs a captured Antigravity ACP session. | Building these needs decisions on accounts, credentials or captures that only the owner or a live run can supply. |
| S86-55 | No working-tree APK was built or installed on the test phone (`<phone-serial>`). | The working tree mixes several sessions' uncommitted changes, so a build from it would not test the fixes alone. The fixes are checked by unit tests and in the browser pane. A phone test build waits for the commit decision (S86-9) or the owner's go-ahead. |
| S86-56 | PR 37 (`fix(ci): regenerate pnpm-lock.yaml with pinned pnpm 12.25.1`) is squash-merged at de9a1e2, pinned to its reviewed head 677a680. | The owner said 'Merge it' after I reported that the PR was open, merge-clean and green (33 checks passed, 8 skipped, none failing). This unblocks row 87. The override change is not made in this pass. CI failed on main at 797bfe9, and the CI result for de9a1e2 is not known yet. |
| S86-57 | Row 87 (raise the cross-spawn override to `>=7.1.1`) is done in worktree `C:/Users/edwar/iris-row87` on branch `fix/cross-spawn-override`, uncommitted. The override lives in `pnpm-workspace.yaml`, not `package.json` as the row said, so the row's scope is corrected. The lockfile's `overrides` line moves with it. Nothing else in the lock changes, because cross-spawn already resolves to 7.1.2. A guard test, `scripts/cross-spawn-floor.test.mjs`, is wired into the root `test` script. | GHSA-w3gc-668g-rf8f (high) marks cross-spawn `>= 7.0.0, < 7.1.1` as vulnerable on Windows, and 7.1.1 is the patched release. The guard was written first. It failed on `>=7.1.0` in both places, then passed after the change, and it stops a later lockfile refresh from dropping below the floor. The S86-6 and S86-30 lockfile holds no longer apply: PR #37 regenerated the lock with pinned pnpm 12.25.1, and this change is one line. Gates in the worktree all exit 0: frozen-lockfile install, typecheck, lint, vitest run sequentially (270 files and 1,959 tests passed, 3 skipped), and the node tests (35 of 35). The watch gate exits 1 on this PC, and this change does not cause it. Its `biome` fixers for `examples/web` and `examples/node` cannot run, because the root pnpm workspace does not install those packages. Its `pre-commit` fixer rejects the argument it sends. The watch gate changed no tracked file. The commit is held by S86-9, so the change stays uncommitted. |
| I83-9 | ComfyUI live image generation verified on Windows (`D:\ComfyUI`, `--lowvram --disable-pinned-memory --cpu-vae`) for both `Stable Diffusion 1.5` (`sd15.png`, 399 KB) and `SDXL-Turbo (fp16)` (`sdxl-turbo.png`, 394 KB). | Ran `scripts/smoke-comfy-lowmem.ps1` with 43.8 GB free RAM; both `image-comfy-live.test.ts` cases passed (10.5s and 12.5s), both PNGs were inspected by eye (clean coastal lighthouse renders), and `31/31` phone/desktop image UI tests + `40/40` host image tests pass. |
## 2026-12-11 — Model tiers collapse to three

| # | Decision | Why |
|---|---|---|
| T87-1 | Routing tiers are Savings, Balanced and Expensive. Performance is removed, and Max is renamed Expensive. | The owner chose the collapse. The data showed Performance had a lower median AA score (22.9) than Balanced (25.5), so the extra step bought no capability. |
| T87-2 | Bands stay price-based on AA output price: Savings under $1.50, Balanced $1.50 to $4.99, Expensive $5.00 and up. Performance models ($3.50 to $4.99) move to Balanced. | Keeps the unchanged $1.50 and $5 floors. The only other option was a new cut near $4.25, which is a one-line change in `aa-tier.ts` if the owner wants it. |
| T87-3 | Saved tier names map on read: performance to balanced, max to expensive. This covers `parseTier`, `PresetIdSchema`, the ledger, prefs and the phone. | Saved prefs, bot reply tiers and old transcript rows keep working without a migration. |
| T87-4 | The effort word no longer sets a tier for an unpriced model. Name matches (Opus, Fable, Pro and similar) now give Balanced, as Performance did. | `Haiku 5.5 · max` must stay Savings. A "Pro" name must not make DeepSeek V4 Pro ($3.96) Expensive. |
| T87-5 | Image routing: Balanced keeps its old weights, and the quality-first Performance weights are dropped. Expensive is now the quality-first preset. | Image picks on Balanced now lean to speed. Revisit this if Balanced should favour quality. |
## 2026-12-11 — Routing picks a rung by difficulty (BUILD_PLAN #21 and #22)

| # | Decision | Why |
|---|---|---|
| R21-1 | Each category's ladder is a set of rungs: the AA frontier over price (a model is kept only when it scores strictly higher than every cheaper one), with weak steps collapsed (under 2 AA points per doubling of price, or under 1.25x the rung before). The higher score wins the collapse. | This is the row's rule. The 10 Dec 2026 coding table gives six rungs (Gemma 4 31B, Qwen 3.6 Plus, GPT-6.1 Terra, Claude Sonnet 5.5, Gemini 4 Neon, GPT-6.2 Astra). `ladder-plan.test.ts` locks them. |
| R21-2 | The dearest rung is never collapsed. | Under the 2-points rule alone, Astra (+0.8 for 1.4 doublings over Neon) would collapse into Neon, which contradicts the row. Astra is the failure step after Neon, so it must stay reachable. |
| R21-3 | Difficulty 1 to 5 maps to the rungs as the row sets out. Difficulty 5 reaches the dearest rung only with a `deepest` flag or a prompt that asks for depth (`asksForDepth`, the same words the bot router reads). | Stage 1 marks deepest work. `control.ts` passes `asksForDepth(text)` in, so `route-prompt.ts` does not import the bot router. |
| R21-4 | Presets clip the rung. Savings stays under $1.50, Balanced under $5, and Expensive stops at the difficulty-4 rung unless the prompt is deepest. Auto has no clip. | This is the row's rule. A named Expensive with no depth signal no longer picks the top AA score in its band (the old behaviour). The AA routing test now passes `deepest`. |
| R21-5 | Triage asks the LLM for `difficulty` (1-5) and `deepest`, not for a tier. The result still carries `tier`, derived by `tierForDifficulty` (1 Savings, 2-3 Balanced, 4-5 Expensive), so bot replies and logs keep working. | The row says to stop asking for a tier. Keeping the derived tier avoids a bot-path change in the same release. |
| R21-6 | A coding prompt of 30+ characters has a difficulty floor of 2 (Balanced), replacing the old "savings becomes balanced" floor. A failed or unparsed triage uses difficulty 3. | Matches the old floor and the old fallback tier. |
| R21-7 | A triage with a tier and no difficulty (an older triage, or a bot) still caps the route at that tier. | The Balanced cap is the protection the old `triage.tier` gave. `smart-triage.test.ts` ("never escalates a Balanced prompt to Max") guards it. |
| R21-8 | A failed route tries the rungs above the pick first, cheapest first, then the rungs below it, nearest first. | Astra follows Neon as the failure step. A cheaper rung is the fallback only when no higher one is funded. |
| R21-9 | Mid-run shifts move one rung with a new `shiftRung`. `shiftTier` is unchanged and still runs when a route has no AA ladder. | The row says `shiftTier` moves one rung. Changing its signature would break the tier-only callers, so the rung move gets its own function with the same thresholds. |
| R21-10 | `pickBenchmarkTriageModel` picks the cheapest candidate whose AA coding score is at least 25. An unpriced candidate sorts last. With no ladder, or none qualifying, the first candidate is used. | This is the row's rule. Deepseek V4.1 Flash (16.2) is the cheapest candidate and is passed over. |
| R21-11 | Scores come from the live AA ladder and prices from `aa-prices.ts`, which `write-aa-prices.mjs` generates from `ladder-snapshot.json`. Rungs are computed on each status and never cached. | The row asks for no second cache. Gap: a new snapshot moves the rungs only after `write-aa-prices.mjs` regenerates `aa-prices.ts`. The host does not read the JSON directly. |
| R21-12 | Tiers and AA prices are read from `ladder-snapshot.json` at runtime, not from a generated `aa-prices.ts`, which is removed. The host re-checks the file every 10 s and keeps the last good table when a read fails, a write is half-finished, or a new snapshot has no coding rows. The host runs the refresh at startup and then hourly; the job skips itself while the snapshot is under 24 h old, so a failed download is retried within the hour. The daily GitHub job that opened a pull request is removed. A snapshot over 36 h old is logged as stale. This supersedes the `aa-prices.ts` source in R21-11. | A generated table needed a hand-run script, then a rebuild and a host restart, and it had gone stale: it was dated 10 Dec while the snapshot was dated 23 Dec, so tiers did not follow the scores. Reading the file at runtime needs no step, and no model or AI is involved, so it costs nothing. The Venice list is still refreshed at most once a day, so the hourly check does not rewrite it. |
| R22-1 | `ladderPlan` gives each category its rungs (index, label, leg, score, price, funded) and the caps. The bar shows the full AA-priced frontier, with unfunded rungs dimmed. Routing uses the funded frontier only. | The row says both "funded rungs" and "unfunded rungs are dimmed". A dimmed rung is one the router will skip for now, so the bar shows what quota is blocking. |
| R22-2 | Segment colour is hue 270 (violet, cheapest) down to 0 (red, dearest), spread evenly over the rungs shown. A rung's colour follows its index, so a cheaper model that scores higher moves the rungs and the colours with it. | Test: `ladder-plan-model.test.ts` ("gives a different colour when a higher score on a cheaper model...") |
| R22-3 | Caps are computed on the displayed frontier, so the cap marks line up with the segments shown. | The marks are for the bar a person reads. |
| R22-4 | Settings → Routing ladder opens the routing ladder page (`openLadderPlanSheet`), which carries the rung bar. The chart stays in the Model Ladder's category list as `ROUTING_CATEGORY`. The "Routing ladder" menu item did open the chart before, so the bar was unreachable. | Row #22 names this menu item. Test: `routing-ladder-refresh.test.ts` ("opens the routing ladder page (rung bar)..."). |
## 2026-12-12 — BUILD_PLAN #34: write approvals for connectors

| # | Decision | Why |
|---|---|---|
| W-1 | A write that reaches another person or service asks at Ask and Auto. Auto runs reads and edits only. Turbo runs everything without asking. Ultra asks before every tool. | Auto already asks for commands, network and delete. A post, comment, PR or event is visible to others and is hard to take back, so it belongs with those |
| W-2 | A local unsent draft (`mail_draft`) is an edit. It asks at Ask only, and runs at Auto | Nothing leaves the PC and the owner opens the file to send it. The approval card still shows the recipient and subject at Ask |
| W-3 | A new calendar event (`calendar_add_event`) asks at Ask and Auto | It is visible to others on the calendar |
| W-4 | GitHub comments and PRs, Slack and Teams posts, and Notion and Linear edits ask at Ask and Auto. They are not in the tool table yet, so they count as other by default | Each is outward-facing. The default for an unknown tool already gives this, and the test in `connectors/tools.test.ts` pins it |
| W-5 | The bot-connectors doc said a draft asks at Auto. The code asked at Ask only. The doc now matches the code | The code already followed the ladder's meaning of Auto, and drafts send nothing |
Tests: `packages/host/src/connectors/tools.test.ts` ("asks at Auto for an outgoing write, and leaves an unsent draft to Ask").
Owner may overrule any row on the board. This unblocks #7 and the Slack, Notion, Linear and Teams write rows.

## 2026-12-12 — News Bot to-dos

| # | Decision | Why |
|---|---|---|
| N-1 | Antigravity saved prefix rules and the context indicator need no Iris code change. Iris answers every ACP permission request through its approval ladder, and `execute` asks at Auto and Ask | Iris never reads the CLI's rule store. It only sees a request the CLI chose to ask about, and it decides that request itself. The context share is computed from ACP `usage_update` tokens, so it is already a percentage |
| N-2 | `claude -p` exit 1 marks a submitted result as `error:exit-1`. A steer-stopped run keeps its result | 2.1.346 exits 1 when a skill cannot build its prompt, and the stream can still end with a success result. Without this the run would count as finished |
| N-3 | A saved MCP result is read back only when its notice names a file under `~/.claude`, capped at 200,000 characters | The feed should show the full result, but model text must not be able to open any other file on the PC |
| N-4 | The notice wording is matched as "saved to", "written to" or "stored in" followed by an absolute path. This is not a captured sample | The release note does not give the exact text. Confirm on a live 2.1.346 run, and widen the pattern if the notice reads differently |
| N-5 | Codex gets no model config unless the person picks one, and the test pins it | Codex 0.177.3 changed its bundled default to GPT-6.3 Astra. Sending no model lets that default apply without a code change |
Tests: `packages/adapter-claude/src/cli-runtime-exit.test.ts`, `persisted-result.test.ts`, and `packages/host/src/cli-leg-specs.test.ts` ("Codex leg spec"). Owner may overrule any row.

## 2026-12-13 — Board row 71: remove the Pinned menu

Decided on judgment under the standing board-decisions rule. The owner asked for the removal: the menu was pretty useless.

| # | Decision | Why |
|---|---|---|
| R71-1 | The Pinned button and its menu leave the Coding Setup popup, with their module, boot wiring, CSS and tests. Saved pins stay in localStorage under `iris.chips.<repo>`, and nothing reads them now. | The owner called the menu useless. Leaving the stored pins alone means no data is deleted as a side effect of the removal. |
| R71-2 | The failure-card helpers stay in `quick-chips.js`. | The chat view uses them for failing test and CI output, which is a different feature. |
Tests: `apps/phone/src/chat-shortcut-strip.test.ts` (the button, module, CSS and cache entries are gone; the strip keeps its other shortcuts).

## News Bot Decisions (2026-12-15)
- **pnpm 13 Alpha evaluation:** Verified `pnpm@13.0.0-alpha.0` (`engines: node >=18`) against workspace `package.json`; keeping `packageManager: "pnpm@12.29.0"` until pnpm 13 reaches stable GA to avoid alpha lockfile churn in CI.
- **LiteLLM floor (`1.113.4`):** Raised `LITELLM_MIN_VERSION` in `packages/pool/src/litellm.ts` to `"1.113.4"` (`@iris/pool` 74/74 tests passing).
- **CI Node.js security pins:** Verified all Iris CI workflows pin `24.24.0` / `22.24.0` (Dec 9 security release, CVE-2026-143941).

## 2026-12-20 — Board row #67: keep free local model fallback

| # | Decision | Why |
|---|---|---|
| R67-1 | Keep `IRIS_EDIT_NO_CHEAPER_FALLBACK` and `IRIS_LOCAL_CODING_FLOOR` off by default (and unset in host environment) | Owner wants failed higher rungs and edit runs to keep the free local model (`ollama`) available as a fallback |
## 2026-12-20 — Board rows #6, #78, #91

| # | Decision | Why |
|---|---|---|
| R6-1 | Remove row #6 (Continuum Calendar export) from `BUILD_PLAN.md` | Superseded by Iris's working Thunderbird email and calendar integration (`packages/host/src/connectors/`) per owner |
| R78-1 | Unblock and pin `tauri = "2.13.1"` + `tauri-build = "2.8.1"` in `apps/desktop/src-tauri/Cargo.toml` | `tauri-plugin-notification 2.8.1` declares `tauri-plugin ^2.7.1`; bumping `tauri-plugin` (`2.7.2` → `2.8.1`) in `Cargo.lock` resolves `tauri-utils 2.11.1` and `glib 0.22.11` with zero conflicts |
| R91-1 | Add Codex `0.177.3+` bundled catalog (`GPT-6.3 Astra` default across OpenAI, Bedrock, and Vertex), provider credential detection, and Bedrock/Vertex reasoning option guards while keeping empty ACP model config when unpicked (`N-5`) | Gives status/routing/picker accurate `GPT-6.3 Astra` defaults and Bedrock/Vertex readiness while preserving Codex CLI's own unpicked session default |

## 2026-12-20 — Cloud-Outage Key Mirroring (Owner Decision A1)

| # | Decision | Why |
|---|---|---|
| CO-1 | Mirror configured cloud API keys from the PC host to paired Android devices inside hardware-backed encrypted storage (Android Keystore, never plain `localStorage`, never logged), so phones can call cloud chat, cloud image, and cloud coding agents directly when the PC loses power or internet. Wiped automatically only when the user explicitly clicks Disconnect/Unpair. Supersedes the 2026-12-12 "provider keys stay on the PC" decision in `docs/features/cloud-mode.md` (`#26`). | Owner chose true outage continuity over PC-only key storage. Keeps Iris self-hosted (no Iris cloud relay/server stores keys). |
| CO-2 | Re-open Section G cloud-agent vendor APIs for owner scoping: keep `packages/adapter-cloud` (Cursor `G-001`, Claude `G-002`, Gemini/Antigravity `G-003`) as first-class outage callers, evaluate optional API-backed cloud coding agents (`G-004`–`G-007`, `G-010`) separately from proprietary no-API services (`G-008`, `G-009`, `G-011`). | Previously Section G was excluded together; mirroring keys to Android turns vendor-API cloud coding agents into real PC-off fallback options. |

## 2026-12-20 — Owner Roadmap & Gap-List Lock (Answers Q1–Q10)

| # | Decision | Why |
|---|---|---|
| RL-1 | **Cloud agents (Q1A + wiring):** Active outage defaults in `#117` are Cursor (`G-001`), Claude (`G-002`), and Antigravity/Gemini (`G-003`). Also wire `G-004` (Copilot), `G-005` (Codex), `G-006` (Devin), `G-007` (Jules), and `G-010` (OpenHands/Modal/Daytona) as optional end-user-accessible adapters/settings (`#118`). | Owner wants default focus on the 3 active agents while ensuring end users can plug in the other 5. |
| RL-2 | **No-public-API services Won't Build (Q2):** Permanently exclude `E-003`/`G-011` (Midjourney), `G-008` (Grok Bot cloud desktop VMs), and `G-009` (Manus). Do not re-add to future gap lists unless an official public API launches. | No official public API exists; eliminates recurring audit noise. |
| RL-3 | **Connectors & Messaging (Q3C):** Promote Google OAuth (Gmail, Calendar, Drive — `B-010`), Slack bidirectional (`B-011`), Thunderbird/SMTP email send (`B-009` SMTP), and live email/Slack/Linear event pollers (`C-005`) to `BUILD_PLAN.md` (`#134`–`#136`). Park M365 Outlook/Teams, WhatsApp/Signal/iMessage bridges (`B-008`), and Jira/Asana/Trello/Apple Mail (`B-012`). | Owner will supply Google/Slack/SMTP credentials later; keeps unchosen connectors out of active counts. |
| RL-4 | **OS Targets (Q4A + Linux):** Active targets are **Windows PC + Linux (dual boot) + Android**. Promote Linux desktop packaging/parity (`D-006` Linux, `C-027` `systemd-inhibit`, `D-009` Linux Quick Capture) as `#119`; keep Android 18 Beta 2 (`D-008`) open. Park macOS, iOS (`D-011` iOS), and paid signing/notarization certs (`D-007`). | Owner dual-boots Linux and will test Linux soon; no macOS/iOS or paid cert spend planned. |
| RL-5 | **Code-Bot Locks & Cleanup (Q5A):** Permanently lock `A-016` (strict `pool-guard-commands.ts`), `A-018` (shell pipes, skip native `node-pty`), and `A-042` (keep Cursor `"Grok Build"` label). Delete unused workspace packages `@iris/thread`, `@iris/handoff`, and `@iris/plutus` (`A-069`). | Eliminates 4 recurring Code Bot audit entries and trims dead monorepo weight. |
| RL-6 | **Heavy Local Bot Tools (Q6C):** Build **all 6** sequentially (`#128`–`#133`): Docker sandbox (`B-017`), full OS vision/window tiling (`B-018`), email OTP/2FA extraction (`B-019`), local Whisper STT (`B-026`), Piper TTS Audio Overview (`B-027`), and `ffmpeg` video/audio ingest (`B-028`). | Owner wants bots capable of doing and accessing everything locally, built one by one. |
| RL-7 | **Everyday UX & Automations (Q7B):** Build **all 8** (`#120`–`#125`): `B-041`, `B-043`, `B-032`, `B-033`, `B-049`, `C-002`, `C-003`, `C-014`. | Full chat/automation parity approved. |
| RL-8 | **Image Studio Polish & Thumbnails (Q8B — supersedes `IMG-5` resize-lib note):** Build **all 5** (`#126`–`#127`): `E-006`, `E-009`, `E-010`, `E-023`, and `E-042` (approves adding an image-resize library for downscaled phone gallery thumbnails). | Owner approved a thumbnail library to speed up mobile gallery loading. |
| RL-9 | **Image & Video Studio v2 (Q9C):** Keep **all 17** advanced features (`E-011`, `E-012`, `E-015`, `E-017`, `E-019`–`E-022`, `E-025`, `E-027`, `E-028`, `E-030`, `E-032`, `E-034`, `E-036`–`E-038`) on the active phased roadmap (`#137`–`#153`). | Owner wants all Studio v2 features built over time; none dropped. |
| RL-10 | **Residual Audit Notes (Q10):** Close `X-008` and `X-019` as resolved (all core tabs verified live through `UI 321`). | Removes stale catch-all placeholder rows. |

## 2026-12-20 — Backlog Resolution (Answers 1–8)

| # | Decision | Why |
|---|---|---|
| BL-1 | **Google OAuth token (1A):** Keep waiting (`⏸ [HUMAN]`) for owner OAuth client/refresh token in `~/.iris/connectors.json` (unblocks live smoke of `#134`). | Owner will set up later. |
| BL-2 | **Slack token & SMTP password (2A):** Keep waiting (`⏸ [HUMAN]`) in `~/.iris/connectors.json` (unblocks live smoke of `#135`–`#136`). | Owner will add later. |
| BL-3 | **M365 Outlook & Teams (3C):** Promote to `BUILD_PLAN.md` **`#154`** — build Graph connector wiring for all Iris users (live checks wait on owner Azure app). Supersedes the Outlook/Teams park in `RL-3`. | Owner wants connectors built for end-user accessibility. |
| BL-4 | **WhatsApp, Signal & iMessage bridges (4C):** Promote to `BUILD_PLAN.md` **`#155`** — build connector wiring for all 3 (including iMessage for other Iris users, though owner does not use iMessage). Supersedes `B-008` park in `RL-3`. | Full multi-platform bridge wiring. |
| BL-5 | **Jira, Asana, Trello & Apple Mail (5C):** Promote to `BUILD_PLAN.md` **`#156`** — build optional connector wiring for all 4 (including Apple Mail for other Iris users, though owner does not use Apple Mail). Supersedes `B-012` park in `RL-3`. | Full task/mail connector wiring. |
| BL-6 | **macOS desktop app & notarization (6A):** Keep parked (`⏸`) until owner uses a Mac (`D-006`/`C-027`/`D-009`/`D-007` macOS). | No Mac hardware currently. |
| BL-7 | **iOS companion app (7A):** Keep parked (`⏸`) (`D-011` iOS). | Requires Mac/Xcode + `\$99/yr` Apple Developer. |
| BL-8 | **Windows code signing (8C):** Promote **`#157`** to evaluate free/open-source Windows signing options (e.g., SignPath Foundation for OSS repos); macOS notarization remains parked with macOS. | Avoids paid commercial certs while exploring free OSS signing. |

## 2026-12-21 — Immortal Host Watchdog & Update-Reconnect Rule (`WD-1`)

| # | Decision | Why |
|---|---|---|
| WD-1 | Register `Iris host watch` (`packaging/windows/install-host-watch.ps1`) with **`AtLogOn` + 1-minute repeating trigger**, `ExecutionTimeLimit = 0`, `RestartCount = 999`, `MultipleInstances = IgnoreNew`, and installer-aware pause (`Iris_*setup*`). Never launch the host or `iris-desktop.exe` via bare `Start-Process` inside an agent shell; always verify `:7842`, `:8787`, `iris-desktop.exe`, and Android `paired on` in a separate command after any update. | Root cause of post-`v1.5.0` disconnect: the old Scheduled Task had died with `3221225786` (`STATUS_CONTROL_C_EXIT`) and lacked a repeating trigger, so when the reinstall shell exited, its Windows Job Object killed both `iris-desktop.exe` and its child `node.exe` host (`:7842` / `:8787`), disconnecting every app simultaneously. |

## 2026-12-23 — No content censors in Iris (`CN-1`)

Owner's direction: "Make sure there are no censors in Iris… I do not want Iris responsible for moderating content. I want the user to have ultimate freedom. Let the censorship to be left to the models."

| # | Decision | Why |
|---|---|---|
| CN-1 | Iris blocks only two things, in every mode and before any engine runs: sexual content involving a minor, and sexual images of a named real person. Deceptive or political images, public figures and adult wording are no longer blocked. | Owner's direction. The two blocks are the legal floor. Non-sexual images of named people are a known gap, flagged for the owner. |
| CN-2 | The Unrestricted switch picks the mode for every picture. The prompt does not. | Removes the prompt-based routing that sent ordinary prompts to Safe and adult prompts to Unrestricted. |
| CN-3 | Unrestricted order: uncensored cloud engines (marked, listing Unrestricted) first, the local model last. A named engine is tried first in Unrestricted mode, even when it lists only Safe. | The model decides, and the local model is the owner's fallback. Safe keeps the gate for named engines. |
| CN-4 | A model's refusal is its answer. In Safe mode it is final. In Unrestricted mode it moves to the local model. A technical failure always moves on. Refusals are typed (`ImageRefusal`). | A quota or timeout is not mistaken for a refusal, and a Safe refusal does not reroute silently. |
| CN-5 | Venice runs with `safe_mode: false` on every job. Its content-violation and blurred flags, and HTTP 422 "Content policy violation", count as refusals. | Iris does not blur. The blur was Iris's own censor. |
| CN-6 | Phone: no blur and no tap-to-reveal, Unrestricted pictures can be saved to the gallery, and the picker lists every engine and model. Civitai search includes NSFW by default. | These restricted the user's own pictures and results. The host keeps Unrestricted pictures sealed at rest, which is storage privacy and not moderation. |

## 2026-12-27 — `llama.cpp` Leg & Muse Glimmer 1.5 (`LL-1`)

| # | Decision | Why |
|---|---|---|
| LL-1 | Shift brief rows `S91-01`–`S91-11` (`S91-A1`–`A3`, `S91-H1`) to `S92-01`–`S92-11` on `BUILD_PLAN.md` while committing on branch `sprint/91-llamacpp`. Pin `bartowski/Muse-Glimmer-1.5-30B-GGUF` `Muse-Glimmer-1.5-30B-Q4_K_M.gguf` (`17,306,348,160` bytes, sha256 `70c3bdbb72b581b457ec7b53199b9a6411f857f9212faa4c6ae908d302cf3b32`), fallback `AtomicChat/Muse-Glimmer-1.5-30B-GGUF` (`16,935,315,776` bytes, sha256 `0e9c64737b4d660a0e7399714792e7a2f55d75fef205e7354e6deec5136feb5e`). Keep `ollama` leg intact; never delete Qwen before `S92-10` passes. | `S91` was already taken on `BUILD_PLAN.md` by the routing UI block (`de63d19`/`a9f7f4a`). `bartowski` publishes the exact `Q4_K_M` quant required by the brief (`unsloth` publishes `UD-Q4_K_XL` only, and `dflash-...Q4_K_M` is a 1.88 GB draft model). |
| LL-2 | **Keep Qwen in the local catalog / available models list; uninstall only.** Supersedes the catalog-deletion part of brief `S91-07` (`S92-07`). After `S92-10` passes, uninstall `hf.co/unsloth/Qwen3.6-27B-GGUF:IQ4_XS` from Ollama/disk while leaving `local-llm-catalog.ts` entries intact so the owner can reinstall Qwen later if desired. | Owner decision on 2026-12-27: "I don't want Qwen to be removed from the list of available local models, I just want it uninstalled." |

## 2026-12-27 — Fourteen Reference-Project Adaptations (`AD-1`)

| # | Decision | Why |
|---|---|---|
| AD-1 | Shift brief rows `S92-01`–`S92-14` to `S93-01`–`S93-14` on `BUILD_PLAN.md`, working on branch `sprint/92-adapt`. Verify licences via GitHub API/raw `LICENSE`: `lm-sys/RouteLLM` is `Apache-2.0` (`adapt`, not `MIT`), `caiovicentino/opencode-remote` is `AGPL-3.0` (`reference only`), `Mozilla-Ocho/llamafile` is `Apache-2.0` (`adapt`), and `ArmorerLabs/Armorer-Gauntlet` returned HTTP 404 (`S93-06` stopped cleanly). Full SHAs recorded in `docs/features/adaptations.md` and `NOTICE`. | `S92` is already used by `llama.cpp` on `BUILD_PLAN.md`. Section 1 licence gate requires reading the actual `LICENSE` and stopping any unreadable repo. |

## 2026-12-27 — Owner decisions (`S90-H1`, `S92-H1`, `BL-1`, `BL-2`)

| # | Decision | Why |
|---|---|---|
| OD-1 | **`S90-H1`:** Keep current source vocabulary (leg or pool vendor) and default fallback order (CLI legs → pool → ollama). | Owner selected recommended option. |
| OD-2 | **`S92-H1`:** Keep `Q4_K_M` (~17.3 GB) for Muse Glimmer 1.5 and keep the empty `Ollama (Local)` leg alongside `llama.cpp (local)`. | Owner selected recommended option. |
| OD-3 | **`BL-1` (`#134` Google Cloud OAuth) & `BL-2` (`#135`–`#136` Slack/SMTP):** Keep paused in Backlog until owner supplies credentials in `~/.iris/connectors.json`. | Owner selected recommended option. |

## 2026-12-28 — Streaming STT Engine Decision (`OD-4` / `STT-H1`)

| # | Decision | Why |
|---|---|---|
| OD-4 | **`STT-H1`:** Use **Option B — Dual-path `RealtimeSTT` pattern + optional Stage-3 cleanup (`STT-09`)**: fast CPU `sherpa-onnx` Moonshine / Zipformer live preview (~150–300 ms, 0 GB VRAM) while speaking + Parakeet TDT / Whisper accurate final ASR pass on stop + opt-in Stage-3 self-correction/filler/repeat cleanup pass (with Undo back to raw transcript). | Owner selected Option B on 2026-12-28 for polished live speed, technical-term accuracy, and spoken mistake correction. |

## 2026-12-28 — UX Menu & Notification Channel Decisions (`OD-5`, `OD-6`)

| # | Decision | Why |
|---|---|---|
| OD-5 | **`UX-H1`:** **Option A** — Keep `#connDot` as a slim Host Status & Recovery sheet (live health, `Reload session`, `Reload UI`, `Restart Host`, `Connection Doctor`, `Report an error`, `Disconnect`), removing the duplicate `Cloud mode` row. | Owner selected Option A on 2026-12-28: keeps emergency recovery 1 tap away without duplicating Settings. |
| OD-6 | **`UX-H2`:** **Option A** — High-signal default Notification Channels: `turn_end`, `routing_failover`, `errors`, and `approvals` **ON**; `turn_start` and `routing_stage1` **OFF** (opt-in inside `Settings → Notifications & Live View` and Live View drawer). | Owner selected Option A on 2026-12-28: visible in the live stream without double-buzzing the phone on every prompt. |

## 2026-12-30 — Open items decided by judgment

| # | Decision | Why |
|---|---|---|
| O-1 | Merge `origin/main` into `main` with a merge commit, then push `main` | A merge keeps the commits already on origin. A rebase would rewrite them. |
| O-2 | An unpaired socket's idle window starts again on each message it sends, with a 60 s cap in all. Five unpaired sockets at once, as before | A handshake was cut 10 s after its socket opened even while it was progressing. The cap stops a chatty socket from holding a slot for long. |
| O-3 | A phone waiting for the PC's Allow keeps its own two-minute window and is not cut by the handshake gate | `holdForApproval` already releases the gate, so a decision that takes a minute does not fail. |
| O-4 | Antigravity Claude and GPT stay available in routing. A real limit error puts a hold on them until the family resets | The CLI gives these families no reset time. Calling them used up would drop a working family on a guess. A real limit error is the evidence that counts. |
| O-5 | The meter says "gives no figure" for those families, not a full bar | A fixed bar was wrong. "No figure" is accurate, and routing does not change. |
| O-6 | Device serials leave committed files. Docs use `<phone-serial>` and `<tablet-serial>`. The release tool reads `apps/phone/tools/devices.local.json`, which is git-ignored | Device identifiers do not belong in the repository. The tool still works on this PC. Committed history is not rewritten, because that would force-push `main`. |
| O-7 | Release PR #84 stays closed, and no release is cut now | Publishing is the owner's call. release-please proposes the next release after pushes, and it is merged by hand once CI on `main` is green. |
| O-8 | Recommended: remove the 804 device tokens that have no `lastSeenAt`, and keep the 8 that have one. **Not done:** it ends those devices' access, and the records have no names, so it needs the owner's yes | Those records have no role, so each is admin-capable. `lastSeenAt` is written on every reconnect with a stored token, and none of the 804 has one, so none has reconnected since the field began to be written on 2026-12-25. A device that loses its token pairs again with a code and an Allow. |
| O-9 | Rebuild the desktop app from the current `apps/phone/www` and swap it in place, so the watchdog relaunches it. **Status:** built at 22:51 from the repo's current UI; not swapped, because the swap stops the running desktop app and needs the owner's yes | The desktop app embeds its UI at build time, and it was behind the phone UI. |
| O-10 | Reinstall the current phone build over the existing install, keeping app data. **Status:** not started; it needs the APK built and both phones unlocked | Over-the-link updates leave no trace in the logs, so a reinstall is the only check that shows a phone is current. |
| O-11 | Nothing to do for the four plaintext pictures. The ComfyUI output folder is empty | They are no longer in `D:\ComfyUI\output`, so there is nothing to shred or seal. |
| O-12 | Restart the host so the pairing fix goes live, and restart the desktop app on the new build. **Status:** the scratch host build has the fix and no run is live; the restart waits for the owner's yes | The fix is committed but only runs after a restart. Stopping the host or the desktop app needs the owner's yes. |

## 2026-12-31 — Chat record, Stop and the run card (decided by judgment)

| # | Decision | Why |
|---|---|---|
| C-1 | The Claude route records every assistant message of a turn, in order, and the next turn reads that record | The Claude adapter answers with its closing result only. A list written before a tool call never reached the record, so the next turn could not see it. |
| C-2 | The next turn is shown the last 10 turns (a prompt and its reply each), not 5. The newest reply keeps up to 8,000 characters (see C-8), an older reply 1200 | The window counted rows, so "10" was five turns. A top-10 list fits in 1200 characters. The newest reply is the one the user is answering. Worst case is about 5–6k tokens of history per turn. |
| C-3 | A stored reply over 8000 characters keeps its start and its end | The question or closing list sits at the end, and it must survive. |
| C-4 | A turn with no text stores a marker: "(no text reply)", or "(stopped before a reply)" after a stop. It never stores the stop reason | "end_turn" and "interrupted" were stored as the answer, so the next turn read them as what was said. |
| C-5 | Stop hides the run card at once, and the host stops reporting that turn as busy until the next turn starts | The card came back after a reload while the stopped turn was still draining. |
| C-6 | Stop cannot end Antigravity, Cursor or Claude Code runs in other apps. The status line after Stop names them | Iris cannot press another app's stop button safely. Saying so is more honest than "Stopped". |
| C-7 | The run card still follows Iris's own turns only, and other apps stay in the runner list | The existing rule stops a stale busy window from keeping the card up. Showing other apps on the card is a product choice for the owner. |
| C-8 | Every Iris prompt asks for a reply under 8,000 characters, and the newest reply is shown up to 8,000 characters in the next prompt (was 3,000). The host still keeps the start and the end of a longer reply | Asking is the only way to keep a whole reply on every route. A model can overrun the limit, so the host keeps a backstop. |
| C-9 | The standing notes say the repo lock, the activity feed and the earlier chat are background: a reply does not quote or repeat them, or name other repositories, unless the user asks | The repo lock went into every prompt, and the model repeated it in its replies. Each reply is stored and read back as history, so the echo repeated. |
| C-10 | The run card stays Iris-only, as the owner chose | This is the owner's answer to C-7. The card follows Iris's own turns. Other apps appear only in the status line after Stop. |

**Open (the owner's call):** the cross-bot activity feed still goes into every coding prompt with every repository's recent activity, as designed for awareness. Narrowing it to the locked repository would remove other repository names from coding prompts, and also the cross-bot awareness.

**Status:** code and tests are in the repo and pass. Nothing is live yet. The host needs the restart that is on hold (O-12), and the phone needs the new UI (version 403).

## 2027-01-01 — Device serials stay out of commits (decided by judgment)

| # | Decision | Why |
|---|---|---|
| SN-1 | Git history is not rewritten. The two test-phone serials stay in old commits of the public repository, and nothing is force-pushed | A rewrite of `main` alone leaves the serials in other refs: a mirror scan found 129 refs that reach commits with them, and 119 tips still hold the text. A full rewrite would move every branch and PR. Extends O-6. |
| SN-2 | A local guard, `scripts/check-device-serials.mjs`, runs at the `pre-commit` and `commit-msg` stages and blocks a commit whose staged files contain a listed serial. The list is a text file outside the repository | The guard stops new leaks without touching history. The list stays out of the repo, so the serials never appear in a tracked file. |
| SN-3 | The guard checks staged content and file names, ignores letter case, skips entries shorter than six characters, and names only files in its message | The commit is what leaks, so the index is what gets checked. A short entry would block every commit. The message must not repeat the serial. |

**Setup:** the list is `~/.iris-device-serials.txt`. A clone needs `pre-commit install` before the hook runs at commit time. Tests: `node --test scripts/check-device-serials.test.mjs`.

## 2027-01-01 — Build-plan gate counts what the agent can close (decided by judgment)

| # | Decision | Why |
|---|---|---|
| BP-1 | The open-row gate and the check-off nudge leave out rows owned by HUMAN, ADB or AUTO. An untagged row still counts | Those rows wait for a person, a device or an automation. Counting them sent the model back to finish work it could not do, turn after turn. |
| BP-2 | The quoted "Preserved source board" section is history and is not counted. It runs to its closing `</details>` tag, or to the end of the file when the tag is missing | The board says to prefer the lanes above. On the Point and Shoot board, the quote held 41 of the 116 rows the gate counted. |
| BP-3 | The "Continue remaining" button counts the same rows as the gate | The button counted dash bullets only, so it missed numbered rows and disagreed with the gate. |

**Checked:** on Iris's own board the gate reads 8 open rows, 7 of them AGENT, which matches the board's tally. The Point and Shoot board reads 75 live open rows, 59 of them the agent can close, instead of 116.

**Status:** code and tests are in the working tree, uncommitted. A running host keeps the old rule until its next restart (O-12 is still on hold).

## 2027-01-01 — Gap-list build decisions (decided by judgment)

| # | Decision | Why |
|---|---|---|
| RW-1 | Remote worker machines are not built now. A second machine, if wanted later, is reached through the existing pairing, in a new board row with its own queue and state | The host keeps one queue, one tally and one set of run files. A second host needs those split first, and no second machine is in daily use. |
| TS-1 | The inbound webhook listener stays off. Team steering from Slack or PR threads waits for the owner to choose the port, the allowlist and who may start a run | Starting the listener opens a network port that can start runs. The code exists but has no caller, and the owner has not chosen the settings. A guard test holds this state (`inbound-wiring.test.ts`). |
| MC-1 | Meeting audio stays on this machine, is deleted after its transcript is written unless the owner keeps it, and needs a confirmed consent that everyone was told. The phone recorder waits for a device test | Recording people without their knowledge is the main risk. The host rules can be tested here; the recorder cannot. |
| TS-2 | The inbound listener is wired once, in `inbound-listener.ts`, and stays off until `inbound.json` turns it on. It listens on 127.0.0.1 only, on port 7843, and needs a secret of at least 16 characters and a non-empty sender allowlist. Each message is queued for the owner. A channel message never starts a run; routing one into a run is not built, so STR-11 stays open | Queuing is the smallest useful step: the owner reads what was sent and starts any run from the phone. A chat message can carry a prompt injection, so it must not start a coding run without a person. Port 7843 sits beside the host's 7842, and loopback keeps it off the LAN. Supersedes the wait in TS-1. |
| CI-1 | In a CI fix turn, a git push asks the owner at every level, Turbo included. A call to an MCP or other outside tool also asks there, because it may push. A scheduled turn holds the step, so nothing pushes. The Claude leg is left out of CI fix turns, because it has no phone callback | A push must not depend on the bot's level (board row FU-01). The gate covers the pool path, the CLI legs and the repo worktree path. The Claude leg cannot ask, so it is skipped rather than trusted. |
| SC-1 | A scheduled dependency scan runs every 1 to 168 hours, for up to five repos. When it finds something, the phones get a proposal with the comment text. The comment posts only when the owner sends the confirmed post | A scan that posts by itself would comment on PRs with no person involved. A proposal keeps the owner in the loop and reuses the confirmed post that GAP-06 built. |

**Checked:** the inbound listener's only production caller is `inbound-listener.ts`, which starts only when `inbound.json` turns it on (TS-2). The guard test `inbound-wiring.test.ts` holds that state. The Android Java compile passes (`compileDebugJavaWithJavac`, Gradle 8.14.9, offline). The host typecheck passes with `tsc --noEmit`. The gap-build test files pass.

**Status:** code, tests and feature docs are in the working tree, uncommitted. The host keeps the old code until its next restart.

## 2027-01-01 — News evaluation decisions (decided by judgment)

| # | Decision | Why |
|---|---|---|
| NW-1 | `LITELLM_MIN_VERSION` stays at `1.115.1`. It is not raised to `1.116.0` | None of the 1.116.0 fixes sits on a path Iris runs today. The thinking-block 400 fix needs history compression interception, which the generated config does not enable. The PgBouncer fix is already in 1.115.1. The one breaking change (a thinking block from another conversation on `/v1/messages`) has no caller in `packages/pool/src`. A higher floor would refuse every install on 1.115.x until its owner upgrades, and nothing here needs that yet. Revisit when compression interception or a `/v1/messages` caller is added. |
| NW-2 | `pnpm permissions check` is not added to CI | The official 12.31.0 changelog lists it, but the installed `pnpm@12.31.0` rejects it as an unrecognized subcommand, so a CI step would fail on every run. The 2026-12-28 note stands. Re-check when the `packageManager` pin moves. |

**Checked:** the installed pnpm binary (`pnpm permissions --help`), the changelog text (`unpkg.com/pnpm@12.31.0/CHANGELOG.md`), the pool package (no `/v1/messages`, PgBouncer or compression references), the generated LiteLLM config (no compression setting), and the connected device (Android 13, API 33).

## 2027-01-01 — Strengthen-list build decisions (decided by judgment)

| # | Decision | Why |
|---|---|---|
| SB-1 | Approved plan steps are written as board list rows in the board's own format, not as table rows | The tally counts list rows only, so table rows never counted as open work. A plan step names no files, so its row has no scope trailer. |
| SB-2 | The rewind preview only reads: it lists the files a rewind would change. Per-hunk revert is not built | A per-hunk revert changes working-tree files one piece at a time. Each piece needs its own recovery ref before anything is discarded (rule R-03), so it needs its own design. |
| SB-3 | The subagent view reads the existing store only. Worktree cleanup is not built | Removing a worktree can lose unsaved work in it. A cleanup rule needs a decision about what is safe to remove. |
| SB-4 | A chain starts only from a run that ends with "ran" in a scheduled or event tick, and a chained run never starts another chain. Run now does not start chains | A chain that could start a chain could loop without end. One level is enough for watch-then-act. Run now runs outside the tick, so it stays a plain run. |
| SB-5 | Knowledge-base text is split at headings and blank lines. A heading stays with its section, and only a block longer than the limit is cut by size | A fixed-size cut split headings from their text. Sections are kept whole while they fit. |
| SB-6 | Skill search ranks a match in the name above a match in the description, and never returns a disabled skill | The name is the handle the owner chose for a skill. A disabled skill must not reach the model. |
| SB-7 | The eval gate fails a model whose pass rate drops by more than two percentage points, and fails closed when no baseline is saved. Saving a baseline needs confirm | Pass rates are percentages. A missing baseline must not look like a pass. The baseline is what later runs are judged against, so the owner confirms it. |

**Checked:** the tests listed in `docs/features/strengthen-wins.md` pass (22 files, then the chain and routine files). The host typecheck passes with `tsc --noEmit`.

**Status:** code, tests and docs are in the working tree, uncommitted.

## 2027-01-01 — Open-row decisions, build pass (decided by judgment)

| ID | Decision | Why |
| --- | --- | --- |
| CP-1 | A change proposal is a folder under `docs/changes/<slug>/` with `proposal.md` (Why, What changes, Impact) and `tasks.md` (check boxes). A slug is lowercase letters, digits and hyphens, at most 40 characters. An existing folder is refused, never overwritten (STR-03) | A reviewed proposal must not be overwritten by a new one with the same name. The slug rule keeps folder names safe on any disk. |
| SK-1 | Shared skill libraries are listed in `IRIS_HOME/skill-libraries.json`: absolute paths, at most 10, each read only as a folder of skills. They are listed after the four local sources, so a library never shadows a local skill (STR-12) | A library must not replace a skill the owner already has. Relative paths and missing folders are skipped, so one bad entry cannot break the list. |
| WT-1 | A worktree is removed only when it is an Iris worktree (a temp folder named `iris-wt-*`, or under `.iris-worktrees`), is not active, is clean, is merged into main, and has been idle for at least an hour. Branches are kept. The plan is read first, and the removal uses git's own checks, with no force. Nothing runs on a timer (STR-06) | A worktree with uncommitted or unmerged work must never be removed. Read-then-apply lets the owner see what would go. |
| WT-2 | A temporary worktree's diff includes new files. Its changes are staged in the disposable worktree before the diff is read (STR-06) | Before this change, a new file's content was lost and only its name was listed. |
| RH-1 | Per-hunk revert is built on the host and on the phone. A hunk is reverted only with `confirm: true`, and only when its fingerprint matches the hunk the owner was shown. The tracked edits are kept under `refs/iris/recovery` first. The phone needs a second tap (STR-05) | A revert discards work. An index that now points at a different hunk must not discard a hunk the owner did not see. |
| CR-1 | Tracker credentials are saved encrypted in `connectors.json`. The status shows only set or not set, with the site or channel. A blank secret keeps the saved value. The Slack poller reads the newest 20 messages of one channel, with the token only in the Authorization header (FU-03, GAP-05) | A token must not reach the phone, a URL or a log. A blank field must not erase a saved token. |
| PC-1 | The project checks sheet opens from the Bots tab. It shows spec text, review findings and deploy URLs escaped. Posting a scan comment needs a confirm tap on the phone, and the host also needs `confirm: true` (FU-02, FU-06 consent screen) | The host already refuses an unconfirmed post. The phone adds a second prompt, so one stray tap cannot post. |
| IR-1 | Inbound channel messages are queued in the inbox and start no run. The owner starts any run from the phone. Routing a message to a run is not automatic (STR-11) | A message from outside must not start work without the owner. This keeps TS-2 as the rule. |
| EV-1 | No CI job runs the eval check. The local gate is the `eval_gate` control (STR-13) | The eval history is kept on this machine (SB-7), so a CI job could not read it. |
| KB-1 | The workspace idea is covered by each bot's own worktree (`bot-worktree.ts`), so no new workspace is built. File upload into the knowledge base is declined for now (STR-08) | An uploaded file is untrusted input. It needs its own security review and a phone file picker that has not been device-tested. |
| VO-1 | Verified in code, not on a device: desktop voice uses a local streaming speech daemon on 127.0.0.1:8082 when it answers. The phone has an energy-based voice activity detector (`voice-realtime.js`). The device check of the phone's voice input is parked (STR-04) | The row asks for a verification first. The device part needs the test phone, which is not attached. |
| AL-1 | The lock-screen status line shows only that Iris is working or waiting, never task or reply text. The line itself is parked until the device check (STR-10) | The lock-screen privacy rule: no reply text on the lock screen. |


**Checked:** the gate watcher passes (`watch-agent-gates --once --autofix --scope auto`: mode full, exit 0, and it changed no files). `pnpm lint` passes (ESLint and Prettier, exit 0). The full test suite passes (`vitest run`: 932 files and 6,583 tests passed, 2 expected failures, 8 skipped). The Node test files in the package `test` script pass (74 of 74). The host typecheck passes with `tsc --noEmit`. The quick gates pass: feature specs, markdown tables, file encoding, doc links, README health, repo hygiene, device serials, file limits, and the board tally.

**Status:** code, tests and docs are in the working tree, uncommitted. Nothing is committed, pushed, merged or released. The rows parked on a paired phone, a device check, an owner decision, a model download or a merge are listed in BUILD_PLAN.md with their reason.

## 2027-01-01 — Parked-row automation (decided by judgment)

| ID | Decision | Why |
| --- | --- | --- |
| PK-1 | CI-finished alerts honour the owner's global snooze and mute (the controls with no schedule id). The gate is kept in `IRIS_HOME/alert-gate.json` and read on each CI event, so a change takes effect at once. A per-schedule snooze or mute does not reach CI alerts (`alert-gate.ts`, `control.ts`) | Schedules hold back their own alerts. A CI run belongs to no schedule, so only the global controls can apply to it. |
| PK-2 | The PWA shows the same CI line as Android: the title names the result (passed, failed or finished) and the branch, and the body is the run title. No log text. It goes through the shade notice (`ci-alert.js`). The native Android line is unchanged | One wording on both phones. Only the branch, the result and the run title leave the host, so no CI log reaches the lock screen. |
| PK-3 | The llama.cpp check measures decode and prompt speed only, on the Muse Glimmer GGUF on disk, comparing b13841 with b13842 (CPU x64 builds). It runs no speculative decoding, because no draft on disk shares the target's tokenizer (`llama4` pre-tokenizer, 202,048 tokens) | Speculative decoding needs a draft model with the same tokenizer. Without one, the two builds can still be compared on decode speed, which is the part of the row that can be measured now. |
| PK-4 | `scripts/parked-rows.mjs` is a read-only status check. For each parked row it prints ready, blocked, owner or paused, with the next step. It never downloads, installs, restarts, changes a setting or prints a device serial | Every parked row waits on an owner action or on a fact outside the repo. A status check shows what can move without acting on anything. |
| PK-5 | Device scripts pick the test phone by model (CPH2655) or by API level. They take no serial and print none, and they never touch emulator-5560. Install and launch run only with `--apk` or `--launch` | Serials stay out of tracked files and command text, as decided in the device serials entry earlier today. |
| PK-6 | The Android 18 Beta 2 row stays in the Local lane. Its duplicate in the Backlog is removed, and the facts it held moved into the lane row | One row per task. The owner asked for the duplicate News Bot copies to be removed on 2026-12-28, and the same rule applies here. |
| PK-7 | STR-02 speaker models: `sherpa-onnx-pyannote-segmentation-3-0` (6,958,444 bytes) and `3dspeaker_speech_campplus_sv_en_voxceleb_16k` (29,596,979 bytes), 36.6 MB together, from the sherpa-onnx releases. The download needs the owner's yes. Licences are not checked yet | They are the segmentation and speaker-embedding models that diarization needs. Licences come before use. |
| PK-8 | icon-factory: Blender 5.3.1, Windows x64 MSI (`blender-5.3.1-windows-x64.msi`, 383,569,920 bytes), from download.blender.org. The install needs the owner's yes | 5.3.1 is the newest patch that winget lists for the 5.3 line (winget also lists 5.2.3, 5.3.0 and an LTS). Check the download against its winget SHA256, 7FEE8F729B655C758097C70800D0E9C582F7308B6C619647D1CF0BFBE423E8B0. |

**Checked:** the full `vitest run` passes on the final tree: 935 test files passed (5 skipped), 6,601 tests passed (2 expected fail, 8 skipped), exit 0. Earlier runs had three red tests: two phone version checks and one host guest-access test (`device-scopes.test.ts`). Another session edited the UI counter and those files during the runs; all three pass on rerun. The `images-sealed` check pinned the literal 405, which went stale, so it now checks that the service-worker cache matches `UI_VERSION` and that the version is at least 405. Also passing: host `tsc --noEmit` (exit 0), `pnpm lint` (exit 0), the 17 node test files in the `test` script (exit 0), and the quick gates (README health, markdown tables, file encoding, repo hygiene, device-serial guard, command parity, bootstrap, feature specs, file limits, web import hygiene; all exit 0). The gate watcher (`watch-agent-gates --once --autofix --scope auto`) passed twice: `Feature gate passed`, exit 0. Device: the read-only smoke on the test phone, chosen by model, passed: version 1.9.0 (10900), the link service running, no crashes or ANRs in the log buffer. It installed and launched nothing.

**Status:** code, tests and docs are in the working tree, uncommitted. Nothing is committed, pushed, merged, released, downloaded, restarted, paired or installed on a phone. The device check (FU-05) and the other parked rows wait on the owner steps in BUILD_PLAN.md. The debug APK on disk was built before the UI counter moved on, so it needs a rebuild before any install.

## 2027-01-01 — Owner decisions executed (`1A`–`9A`)

| ID | Decision | Result |
| --- | --- | --- |
| OD-7 (`2A`) | `llama.cpp` `b13841` vs `b13842` CPU x64 decode benchmark on `Muse-Glimmer-1.5-30B-Q4_K_M.gguf` (`--reps 1`) | decode `1.67 -> 1.63 tok/s` (`-2.3%`), prompt `30.63 -> 25.94 tok/s` (`-15.3%`). Report saved at `~/.iris/bench/llamacpp-1798850105990.json`. Both downloaded zips and extracted build dirs deleted afterwards to save disk. |
| OD-8 (`2A`) | `STR-02` speaker models licence check & download (`36.6 MB`) | Verified permissive licences: `sherpa-onnx` (**Apache-2.0**), `pyannote-segmentation-3-0` (**MIT**, CNRS), `3dspeaker_speech_campplus_sv_en_voxceleb_16k` (**Apache-2.0**). Wired `packages/host/src/meeting-diarize.ts` + tests; smoked `sherpa-onnx-offline-speaker-diarization.exe` on 1 s 16 kHz WAV (**RTF 0.061**). |
| OD-9 (`3B`) | PR `#89` Dependabot auto-merge | Owner enabled `Allow auto-merge`; PR `#89` **merged** (`2027-01-02T00:31:07Z`). |
| OD-10 (`5A`) | `S93-06` clean-room "Ready for instructions" push state | Dropped dependency on 404 `ArmorerLabs/Armorer-Gauntlet`; implemented clean-room `packages/host/src/ready-notify.ts` + tests, wired into `control.ts` and `IrisLinkService.java` (`AL-1`-compliant text only). |
| OD-11 (`7A`) | `#197` Muse Glimmer GGUF on disk (`17.3 GB`) | Kept file on disk (actively served by `llamacpp` leg); closed `#197` as superseded (no Ollama import). Blender (`icon-factory`) skipped per `2A`; Android 18 (`6A`), `BL-1`/`BL-2`/`BL-6`/`BL-7` & Tauri `2.14.x` (`9A`) stay parked. |

## 2027-01-02 — News Bot sweep items completed (`NB-1`–`NB-6`)

| ID | Source | Resolution |
| --- | --- | --- |
| NB-1 | `whichllm` v0.6.12 (PR #372, #370, #353/#354) | Ported into `packages/host/src/local-gguf-makers.ts` (re-exported by `local-score.ts`): 10 missing official GGUF makers (`meta-models`, `thinkingmachines`, `inclusionAI`, `Nanbeige`, `tencent`, `IFM`, `LiquidAI`, `openbmb`, `reflection`, `CohereLabs`), standalone `dspark`/`dspine` draft-head filter, `inkling` 1 unsupported-arch flag, and unified/iGPU `effectiveSharedMemoryGb` sizing. |
| NB-2 | `llmfit` v1.1.28 (PR #1460, #1461, #1470) | Kept existing vLLM CUDA floor (`7.0`) and multi-GPU VRAM pooling; added `isIntegratedGpuName` (Panther Lake Arc B390/B370, Arc Pro B390/B370 as iGPUs; `b390m` and discrete Arc untouched) and `mlaKvCacheGb` (`glm_moe_dsa` MLA KV sizing) in `packages/host/src/local-fit.ts`. |
| NB-3 | `opencode` v2.7.0 (Watch) | Already covered: bots do not expose arbitrary script `fetch()`; `web_search`/`web_fetch` are removed & refused when `webTools === false` (`pool-runtime.ts`) and guarded by `ssrf-guard.ts` DNS/redirect checks (`pool-web.ts`). No code added. |
| NB-4 | `kilocode` v7.11.5 (Watch) | `packages/host/src/arg-allowlist.ts` already enforces exact argv matching and rejects shell metacharacters/unclosed quotes uniformly. Added POSIX-shell-variant (`sh`, `dash`, `ksh`, `/bin/sh`, `/usr/bin/dash`, newline injection) tests to `arg-allowlist.test.ts`. |
| NB-5 | `planning-with-files` v3.37.5 (Watch) | `packages/adapter-claude/src/agent-events.ts` separates `kind: "edit"` (`tool_use`) from `kind: "result"` (`ok: !block.is_error`); Iris has no markdown catch-up parser that counts failed `Write`/`Edit` tool calls as completed work. No code change needed. |
| NB-6 | Graphiti MCP v2.0.0 (Watch, design input) | `packages/host/src/bot-memory.ts` already isolates bot memory per-bot (`bot-memory/<sanitizedBotId>.md`) with no shared default `"main"` group; only explicit owner `profile-facts.json` is shared. |
