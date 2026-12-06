# Spec: Bot parity with Grok Bot, and what Iris can do with many models

Plan with decisions recorded, 2026-12-04. Phase 0 is built on this PC, 2026-12-05, except the Windows restart hold in 0.7, which is the owner's choice (a HUMAN row on BUILD_PLAN.md). The gate passes. Device checks are still open: see [docs/features/bots.md](../features/bots.md). The board rows for each phase, and the open items carried over from earlier work, are in [BUILD_PLAN.md](../../BUILD_PLAN.md): the Local agent lane and Owner decisions and device checks.

## Goal
Bring Iris bots up to the Grok Bot features that suit a local, single-owner assistant, and keep the model choice Iris already has, which Grok Bot does not offer. Image generation is out of scope: the owner is building a separate images section.

## Trigger / users
The owner. Bots run in the Iris host on the PC. They are used from the Android app, the PWA or the desktop app over the paired link. There are no other users.

## What Grok Bot does (from its own docs)
- Runs on a persistent cloud computer per user, built on Cursor. Work continues when the laptop or phone is closed. Cloud storage is required.
- Per-bot memory (preferences, rules, dated work log). Facts such as name and time zone are shared across bots.
- Secrets: Vault, a 1Password connection and Secure Form, where the bot never sees the values. One-time codes come from email. The user takes over for SSO, passkeys, CAPTCHA and bank checks.
- Approvals: Auto Review is on by default. Cards offer Allow once, Always allow or Deny. Unattended approvals expire after about 30 minutes. Outgoing email and Slack become drafts unless disabled.
- Skills shared across bots. "Teach a task" records a browser workflow for up to 10 minutes and creates a draft skill.
- Routines with schedule or event triggers: Slack, GitHub, Teams, Linear, Sentry, PagerDuty, bot email, Gmail, webhook, and watched apps or web pages. A judgment check can gate a run.
- Initiative: a starred primary bot suggests routines as cards and never creates one alone.
- Team Bots (Team or Enterprise plans): roles, private chats, shared memory and skills, group chats.
- Meetings in Google Meet, Zoom and Teams: joins, takes notes, answers when addressed, and sends a summary and action items.
- MCP over Streamable HTTP and SSE, with OAuth 2.1. Connectors for Gmail, Calendar, Drive, Notion, Slack, Linear, GitHub, Outlook and more.
- Documents and editable Pages; pictures and short clips; voice chat, voice memos and dictation.
- Enterprise inference hooks (beta): a policy check on every model request.
- No model choice for the user. The platform picks per task from first- and third-party models. Team allowlists do not apply.

## Iris today (checked against the code, 2026-12-04)
- Bot record: name, persona (4,000 characters max), optional pinned model, chat or repo mode, and a `webSearch` flag ([bots-schedules.ts:6](../../packages/host/src/bots-schedules.ts)).
- One turn runner for user messages and peer questions ([bot-run.ts:105](../../packages/host/src/bot-run.ts)). Without a pin, the model is picked by archetype (chat, research, reasoning, fast) from benchmark scores ([bot-router.ts:183](../../packages/host/src/bot-router.ts)). A pinned model is used alone. Otherwise the turn falls back to two ranked backups, then a last-resort model, then Venice direct, which is text only ([bot-run.ts:61](../../packages/host/src/bot-run.ts)).
- Approval levels and reply tiers exist only in the coding chat: four approval levels (Turbo, Auto, Ask, Ultra safe; default Ask) in [approval-ladder.ts](../../packages/host/src/approval-ladder.ts), and reply tiers (Savings, Balanced, Performance, Max) in [tier-shift.ts](../../packages/host/src/tier-shift.ts). Bots have neither (gap 1).
- Bot to bot: `list_bots` and `ask_bot`. A chain stops at 3 bots, and a turn asks at most 4 questions. Each answer is saved in the thread of the bot the user is talking to ([bot-peers.ts:4](../../packages/host/src/bot-peers.ts)).
- Documents: `create_document` writes xlsx, docx, pptx, pdf, csv, md, txt or html. Charts are bar, line or pie ([bot-tool-defs.ts:2](../../packages/host/src/bot-tool-defs.ts)).
- Schedules: 5-field cron, presets and custom. Per bot, notify on always or on error, Run now, and results land in the bot's thread ([schedule-runner.ts:17](../../packages/host/src/schedule-runner.ts), [bots-tab-form.js:11](../../apps/phone/www/bots-tab-form.js)).
- Starter presets: Morning AI Brief (daily 7:00), Daily Repo Patrol (daily 6:00), Quick Chat and Deep Analyst ([bots-tab-form.js:21](../../apps/phone/www/bots-tab-form.js)).
- Chat-bot tools: web_search, web_fetch and save_memory. Repo-bot tools: the full coding set, including spawn_subagents (up to 4 workers, optional git worktree) and MCP list and call ([pool-tools.ts:186](../../packages/host/src/pool-tools.ts), [pool-tools.ts:442](../../packages/host/src/pool-tools.ts)).
- Model pool: a LiteLLM proxy on 127.0.0.1:4000 that serves Venice and OpenRouter models, among others. The monthly cap (default $25) stops pool calls. At 80% of the cap, routing switches to cheap picks ([budget-guard.ts:25](../../packages/host/src/budget-guard.ts)).
- Quiet hours hold schedule notices for a morning digest. The runs still happen ([control.ts:531](../../packages/host/src/control.ts)).
- Voice: browser speech for dictation, read-aloud and a hands-free call overlay ([bot-voice.js:10](../../apps/phone/www/bot-voice.js)).
- Images: a local ComfyUI engine in the Images tab. Bots cannot use it. Bot image generation is out of scope; the images section covers it.
- MCP: stdio servers from `.cursor/mcp.json` or `~/.iris/mcp.json`. The model reaches them through generic `mcp_list` and `mcp_call`. Each call starts the server process again ([pool-mcp.ts:44](../../packages/host/src/pool-mcp.ts)).
- Keep-awake: the host keeps the PC awake only while remote access is on. Enabled schedules do not keep it awake ([remote-access.ts:77](../../packages/host/src/remote-access.ts)).
- Benchmark snapshot now on disk: 266 model names across 29 categories ([ladder-snapshot.json](../../apps/phone/www/ladder-snapshot.json)).

### Gaps found while mapping (bugs, unsafe defaults, and slow replies)
1. Repo bots always run in turbo, with no approval step: `turbo: !askedBy && bot.mode === "repo"` ([bot-run.ts:118](../../packages/host/src/bot-run.ts)). In turbo, `propose_command` sends any shell string to `exec`. The allowlist (git status, git diff, pnpm test, pnpm lint) applies only when turbo is off ([pool-tools.ts:90](../../packages/host/src/pool-tools.ts)). Edits apply immediately in every mode.
2. `mcp_call` runs without approval in any mode ([pool-runtime.ts:466](../../packages/host/src/pool-runtime.ts)).
3. Repo bots act on the single locked repo. With no saved lock, the lock becomes the git root of the host's working directory ([workspace-lock.ts:73](../../packages/host/src/workspace-lock.ts)). If the host starts inside the Iris checkout, repo bots edit Iris.
4. Chat bots' `save_memory` writes to the locked repo's shared memory file ([pool-runtime.ts:486](../../packages/host/src/pool-runtime.ts)). Chat turns skip repo context ([pool-runtime.ts:352](../../packages/host/src/pool-runtime.ts)), so chat bots never read it back. Their memory is write-only, while the coding legs do read that file.
5. `webSearch` is saved on the bot, but the runner never reads it. I found no phone control for it. The web tools are always offered.
6. Scheduled runs get no bot tools. `executeSchedule` calls `runPoolTurn` without `botTools` ([schedule-runner.ts:32](../../packages/host/src/schedule-runner.ts)), so a scheduled brief cannot attach a document or ask a peer.
7. Bot turns carry text only. `runBotTurn` takes no images ([control.ts:1398](../../packages/host/src/control.ts)), although the pool path accepts up to four.
8. Schedules run only while the host process is up and the minute matches. A run missed while the PC slept is not replayed ([schedule-runner.ts:58](../../packages/host/src/schedule-runner.ts)). Keep-awake covers only remote access.
9. Automatic routing needs the snapshot file, found by paths relative to the host's working directory ([bot-router.ts:63](../../packages/host/src/bot-router.ts)). If neither path exists, nothing is ranked, and every automatic pick falls back to one model. Not yet checked on the installed app.
10. The phone shows each reply's model name, not its reason or cost ([bots-thread-html.js:25](../../apps/phone/www/bots-thread-html.js)). The cost is stored with each reply.
11. No feature doc covers Iris bots. `docs/features/grok-bots.md` covers this repo's maintenance use of Grok Bot, not Iris bots.
12. Still open from earlier: `~/.iris/ui-prefs.json` lost its preset, model, leg and approval keys. `readPrefs` returns `{}` on a read error, and `savePrefs` then writes only the patch ([prefs.ts](../../packages/host/src/prefs.ts)). The cause is not confirmed.
13. Bot replies arrive only when complete. `runBotTurn` passes no `onEvent`, so streamed text deltas are dropped and the phone shows nothing until the turn ends ([bot-run.ts:105](../../packages/host/src/bot-run.ts)).
14. The top pick fails first. The proxy log has 226 failed `venice/...` model-group calls, 214 of them for Gemini models, each with HTTP 400 and "No fallback was attempted". In the saved bot threads, 8 of the 9 successful replies had a Gemini model picked first, and only 1 was answered by Gemini, so most turns wait for the failure and then a slower backup answers. Reply times: across all 11 saved bot entries, the median is 25.5 s and the 90th percentile 169.7 s. Two of those entries are fast failures (about 1 s, not ok), which pull the median down. Among the 9 successful replies alone, the median is 89.1 s and the slowest is 256.2 s. The cause of the 400 is not yet known; 0.13b logs the upstream body to find it.
15. A stalled model holds the turn. Each candidate gets one `AbortSignal.timeout(180_000)` ([pool-stream.ts](../../packages/host/src/pool-stream.ts)) before the next is tried. There is no time-to-first-token deadline.
16. Routing has no memory of failures and no speed term. `rankVeniceBotModels` ranks by benchmark average with a coverage boost, so a model that keeps failing keeps its place ([bot-router.ts:139](../../packages/host/src/bot-router.ts)).
17. Archetype detection reads the whole prompt, persona included. Generic words such as "daily" and "today" can send a casual chat to a research model ([bot-router.ts:118](../../packages/host/src/bot-router.ts)).
18. The reason saved with each reply describes the picked model, not the one that answered, so a thread can name a model that did not answer ([bot-run.ts](../../packages/host/src/bot-run.ts)).
19. A chat bot keeps and sends its last 20 messages, and peer questions run one after another ([pool-runtime.ts](../../packages/host/src/pool-runtime.ts)).
20. Each turn probes the proxy's model list first. The probe takes up to 1.5 s even when the proxy is down, and a failed probe is not cached ([pool-runtime.ts](../../packages/host/src/pool-runtime.ts)).

## Comparison: Grok Bot feature to Iris status

Status: **Have** = same in Iris. **Partial** = some of it. **Missing** = not there. **Ahead** = Iris does it and Grok Bot's docs do not describe it. **Different** = a different design. **Deferred** = planned later, with the reason in the phase column. **Out of scope** = covered elsewhere by the owner.

| # | Grok Bot | Iris today | Status | Phase |
|---|---|---|---|---|
| 1 | Persistent cloud computer; work continues with the laptop closed | Runs on the PC. Schedules run only while the host is up and the PC is awake | Missing | 0.7 (keep-awake), 1 |
| 2 | Per-bot memory: preferences, rules, dated work log; view, edit, forget | 10-exchange window per bot. Chat-bot memory is write-only (gap 4) | Partial | 0.4, 2 |
| 3 | Facts shared across bots (name, time zone) | None | Missing | 2 |
| 4 | Skills library shared across bots | Starter presets only | Missing | 2 |
| 5 | Teach a task: record a browser workflow into a draft skill | No browser control | Missing | 4d |
| 6 | Vault, 1Password, Secure Form (bot never sees values) | Provider keys in the host keystore. No per-bot secrets | Missing | 3b, 4c |
| 7 | One-time codes from email; user takes over for SSO, passkeys, CAPTCHA | None | Missing | 4c |
| 8 | Approval cards (Allow once, Always, Deny) and Auto Review | Coding chat has an approval ladder. Bots skip it (gap 1) | Missing | 0.1 |
| 9 | Unattended approvals expire after about 30 minutes | None | Missing | 0.1 |
| 10 | Outgoing email and Slack become drafts by default | No outgoing channels | Missing | 3b |
| 11 | Schedule routines | Cron presets and custom cron, per bot, Run now | Have | 0.7 (catch-up) |
| 12 | Event triggers: Slack, GitHub, Teams, Linear, Sentry, PagerDuty | None | Missing | 1 (polling), 3a (GitHub) |
| 13 | Gmail new-mail trigger; bot email address | None | Missing | 3b |
| 14 | Webhook trigger: POST with a bearer key | None | Deferred | Deferred (Phase 1: needs a stable address) |
| 15 | Watch an app or web page on a schedule | None. `web_fetch` exists as a tool | Missing | 1 |
| 16 | Judgment check before a routine runs | None | Missing | 1, 7.6 |
| 17 | Routine limits: 50 per bot, 300 runs an hour | Monthly spend cap only | Partial | 1 |
| 18 | Primary bot suggests routines; never creates them alone | None | Missing | 5 |
| 19 | Team Bots: roles, private chats, shared memory | Single owner | Missing (by design) | Deferred |
| 20 | Bots coordinate with each other | list_bots, ask_bot; chain of 3; 4 questions a turn | Have | - |
| 21 | Group chats with several bots | No group thread | Missing | 5 |
| 22 | Meetings: join Meet, Zoom or Teams; notes and action items | None | Missing | Deferred |
| 23 | Attachments in: 20 per message; images, documents, video | Bots take text only (gap 7) | Missing | 0.8 (images), 3b |
| 24 | Documents out | create_document: 8 formats, charts | Have | - |
| 25 | Editable living pages | None. Documents are one-shot | Missing | 6 |
| 26 | Pictures and short clips on request | Local ComfyUI, Images tab only | Out of scope | Images section |
| 27 | Voice chat, voice memos, dictation | Dictation, read-aloud, hands-free call (browser speech) | Partial | 6 |
| 28 | Connectors: Gmail, Calendar, Drive, Notion, Slack, Linear, GitHub, Outlook, Teams | None | Missing | 3a (GitHub), 3b |
| 29 | MCP over Streamable HTTP and SSE, with OAuth 2.1 | Stdio only, one process per call, no OAuth | Partial | 3b |
| 30 | MCP tool annotations; elicitation becomes an approval card | Generic mcp_call, ungated (gap 2) | Missing | 0.2, 3b |
| 31 | Enterprise inference hooks (policy check on every model request) | None | Missing | Deferred |
| 32 | Platforms: macOS, Windows, Linux, iOS, Android | Android app, PWA, Windows desktop. Host keep-awake on Windows and macOS only | Partial | - |
| 33 | Model choice | Pin per bot or schedule; otherwise automatic by benchmark | Ahead | - |
| 34 | Shows which model answered | Model name per reply. Reason and cost stored, not shown. The reason names the picked model (gap 18) | Partial | 0.11, 0.13b |
| 35 | Spend control | Monthly cap, 80% auto-switch, savings log | Ahead | 7.4 (per-bot caps) |
| 36 | Quiet hours | Schedule notices queue in a morning digest | Have | - |
| 37 | Parallel workers for coding | spawn_subagents: up to 4, optional git worktree | Have | - |
| 38 | Checks after edits | Turbo runs typecheck or tests, then one self-repair pass | Have | - |
| 39 | Works without a subscription | Pays per provider key through the pool | Different | - |

## Models Grok Bot cannot match

Grok Bot gives the user no model choice. The platform picks per task, team allowlists do not apply, and cloud storage is required.

### Works now
1. **Pin a different model per bot and per schedule** ([bots-schedules.ts:10](../../packages/host/src/bots-schedules.ts)). For example, a cheap model for the morning brief and a strong one for the analyst.
2. **Automatic picks by benchmark.** The pick comes from the benchmark snapshot. The reason shown names the picked model, not always the one that answered (gap 18), until 0.13b is in.
3. **Vendor failover.** Two ranked backups from the same archetype, then a last-resort model, then Venice direct ([bot-run.ts:61](../../packages/host/src/bot-run.ts)). A failing first pick makes the reply slow until 0.13c is in (gaps 14 to 16).
4. **Spend control across every model.** Monthly cap, and an automatic switch to cheap picks at 80% ([budget-guard.ts:25](../../packages/host/src/budget-guard.ts)).
5. **Second opinions across vendors.** A bot pinned to one model family can ask a bot pinned to another with `ask_bot`. Grok Team Bots coordinate only on one vendor's models.
6. **Data policy per model.** The pool serves OpenRouter models, and the picker shows each one's retention setting ([pool-models.ts:92](../../packages/host/src/pool-models.ts)).

### Needs building
7. **Local models with a "local only" guarantee** (Ollama, LM Studio). A bot marked local makes no cloud call at all. Automatic routing skips models without benchmark rows ([bot-router.ts:150](../../packages/host/src/bot-router.ts)), so local models need their own tier or must be pinned. Grok Bot needs cloud storage.
8. **Bake-off.** The same question goes to several models, and the answers appear side by side with model, cost and time. A judge model can pick or merge them.
9. **Cheap screen, strong write.** A cheap model decides whether a routine should run, and the strong model runs only on yes. Grok's judgment check runs on Grok's models.
10. **Cross-family code review.** A repo bot's diff goes to a reviewer pinned to another family. Peers are chat-only today, so this needs an explicit, approved diff tool.
11. **Re-run any reply with another model** in one tap.
12. **Delegate coding to a leg.** A repo bot hands a task to Claude Code, Codex, Grok Build or Cursor and reads the result. The legs exist for the coding chat, not for bots.
13. **Per-bot and per-schedule spend caps**, on top of the monthly cap.

### Honest limits
- Iris needs the user's provider keys and accounts. Grok Bot works after a subscription sign-in.
- Benchmark data comes from a snapshot file. A stale or missing snapshot weakens routing (gap 9).
- Iris runs on the PC unless the user adds an always-on host.
- Speed is only partly in Iris's control. The 0.13 fixes stop a failing first pick from holding the reply. A slow provider still gives a slow reply, and the thread shows which model answered.

## Requirements (phased)

### Phase 0: Make the current bots safe, correct and quick (size M, do first)
- **0.1 Bot approval levels.** Each bot gets the coding chat's four levels, Turbo, Auto, Ask and Ultra safe, from `approval-ladder.ts`. The default is Ask. Each bot also gets a reply tier, Savings, Balanced, Performance or Max, which names the benchmark band its replies come from. It defaults to Balanced, as the coding chat does. If no model in that band answers, the router uses the next band down, then the next up, and the reply's reason says so. Each bot tool maps to a tool kind (edit, command, web, memory, document, peer, MCP), and the level decides what asks. The mapping lives in `approval-ladder.ts`. Turbo stays available as an explicit choice. A pending approval waits in the bot's thread for 30 minutes, then expires, as Grok's approvals do. Reuse the coding chat's approval path. Fixes gap 1 and the approval rows (8, 9) of the table. *Test:* a stubbed turn at Ask that runs `curl` is held until approved. At Turbo it runs without asking. A new bot starts at Ask.
- **0.2 `mcp_call` asks for approval** at the bot's level, like a command. Fixes gap 2. *Test:* at Ask, a stubbed `mcp_call` is held.
- **0.3 Explicit repo lock.** Repo bots refuse to run until the user sets the lock. There is no automatic lock from the host's working directory. Fixes gap 3. *Test:* with no saved lock, a repo turn is refused with a clear reason.
- **0.4 Per-bot memory for chat bots.** Store notes in `~/.iris/bot-memory/<botId>.md` and inject them into that bot's prompt, under a size cap. Repo bots keep the repo memory. Fixes gap 4. *Test:* after save_memory, the next prompt includes the note, and the repo memory file is unchanged.
- **0.5 Enforce `webSearch`.** Off removes the web tools, and a phone toggle sets it. Or remove the field. Fixes gap 5. *Test:* off means no web tool names in the request.
- **0.6 Scheduled runs get bot tools** (ask_bot, create_document) and the same approval rule. A scheduled run that reaches a step needing approval stops at that step, and its thread records "held for approval". The step does not run. Fixes gap 6. *Test:* a scheduled turn returns the document. A scheduled command with no approval channel does not run.
- **0.7 Power for schedules and Windows restarts.** Keep the PC awake while any schedule is enabled, not only while remote access is on. It blocks system sleep only, so the display can still turn off. Keep-awake stops when the last schedule is disabled. Windows Update restarts are held by one of two settings, and the owner picks which:
  - *Active hours* (Settings, Windows Update, Active hours): Windows does not restart during the window. The window can be up to 18 hours a day. No admin rights are needed.
  - *Group policy* "No auto-restart with logged-on users for scheduled automatic updates installations": stops restarts while anyone is signed in. It needs admin rights. This PC runs Windows 11 Pro, so the policy is available.

  The host reads the current settings and reports them. It changes neither setting until the owner confirms. Also, on host start, a schedule missed in the last 12 hours runs once and is marked "caught up". Fixes gap 8. *Test:* with a fake clock, keep-awake is active only while a schedule is enabled, and a missed schedule fires once.
- **0.8 Images reach bot turns as input.** Use the existing `userContent` path with the four-image cap. This is image input, not generation. Fixes gap 7. *Test:* one image gives one image part in the request. Five images give four.
- **0.9 Routing fails loudly.** When no snapshot is found, the reply says so, and the phone shows it. Decide whether to ship the snapshot with the host. Fixes gap 9. *Test:* a missing snapshot returns the "no benchmark data" reason.
- **0.10 Preferences fail closed.** An unreadable `ui-prefs.json` is not overwritten. Writes are atomic. `IRIS_HOME` is honored. Fixes gap 12. *Test:* an unreadable file makes savePrefs refuse and report the error.
- **0.11 Show the reason, cost and answering model** under each reply on the phone. Fixes gap 10. *Test:* the thread entry renders the answering model, the reason and the cost.
- **0.12 Write `docs/features/bots.md`** with acceptance criteria and tests, as CLAUDE.md requires. Fixes gap 11.
- **0.13 Make replies faster.** The causes are gaps 13 to 20. Build 0.13b first, so the before and after numbers come from the same measure.
  - **0.13a Stream.** Pass `onEvent` for bot turns and send text deltas to the phone as they arrive. While reasoning deltas arrive, show a "thinking" state with elapsed time. Streamed text stays out of lock-screen notifications, as the existing rule requires. Fixes gap 13. *Test:* with a stub that sends deltas, the thread shows an in-progress entry before the turn ends.
  - **0.13b Measure.** For each reply, record time to first token, total time, model calls, each attempt's status with the proxy's 400 text, tool steps, candidates tried, the model that answered and the model picked. Show them in the thread. Log the upstream body of each 400 before choosing the fix for gap 14. Fixes gap 18. *Test:* a stub where the first candidate fails records two attempts and names the second as the answering model.
  - **0.13c Failure-aware routing.** A model that returns HTTP 400 or a 5xx three times in an hour is skipped for that bot for the next hour. Within the reply tier, candidates are ranked by measured time to first token as well as benchmark score. Only prompts that ask for depth in plain words (for example "in depth" or "thorough") keep quality-first picks. Archetype detection reads the user's message, not the persona, and drops generic words such as "daily" and "today" from the research triggers. Fixes gaps 16 and 17. *Test:* after three 400s, the model is not first. A casual message with a research-flavored persona still picks chat.
  - **0.13d Fail fast.** Move to the next candidate when a model sends no token for 20 seconds. Cap a chat turn at 90 seconds overall. Send chat bots the last 6 messages, not 20. Allow chat bots at most 3 tool steps. Ask peer bots in parallel inside the 4-question budget. Cache a failed model-list probe for 30 seconds. Fixes gaps 15, 19 and 20. *Test:* with a fake clock, a stream that never sends a token is abandoned at 20 seconds. A failed probe is not repeated within 30 seconds.

### Phase 1: Routines by polling (size M to L)
- Trigger types, in order: Schedule (exists, with 0.7 catch-up). Watch a web page (polled no more often than every 15 minutes, hash compared, fires on change). GitHub events, polled, through Phase 3a.
- **Webhooks are deferred.** The owner chose polling for now. A webhook needs an address that does not change, and quick tunnels change on restart. Webhooks return when a named tunnel on a domain the owner controls is set up. Until then, Grok's webhook trigger (row 14) stays deferred.
- **Judgment check:** an optional plain-language rule that a cheap model checks. The main turn runs only on yes. *Test:* no means no main call. Yes means one main call.
- **Limits and records:** 50 routines per bot; the last 20 run records kept per routine; at least 5 minutes between scheduled runs; 300 runs an hour in total and 200 per routine. Each run record says what triggered it. *Test:* the limiter at the boundary.
- *Files:* new modules under `packages/host/src/triggers/`; routes in `control.ts`; a routine editor in the phone's bots tab.

### Phase 2: Memory, skills and shared facts (size M)
- View, edit and forget per-bot memory on the phone. Durable facts and a dated work log, with a size cap.
- Shared profile facts (name, time zone), opt-in, visible to every bot.
- Skills: markdown files in `~/.iris/skills/`, attached per bot and named in the prompt. Export and import as files, which shares skills without accounts.
- *Test:* forget removes the note from the next prompt. An attached skill's text reaches the prompt.

### Phase 3: Connectors and MCP (size L)
- **3a GitHub first, through the `gh` CLI.** Read PRs, issues, review requests, CI status and mentions, polling for them as Phase 1 does. Comment on or open a PR only after approval. A bot never merges. *Test:* with a fake `gh`, a read runs at Ask, and a comment is held until approved.
- **3b Other connectors and MCP.**
  - MCP transports: stdio (exists), Streamable HTTP and legacy SSE. Keep sessions open instead of starting a process per call.
  - Register each MCP tool as a function with its own schema, not through generic `mcp_call`. Add a per-bot tool allowlist.
  - Tool annotations drive approval. A readOnlyHint tool runs without asking. Anything else asks. Elicitation becomes an approval card.
  - OAuth 2.1 with PKCE for remote servers. Tokens stay in the host keystore.
  - Then Gmail, Calendar and Drive, then Slack, Notion and Linear. Google and the others each need an OAuth app that the user registers.
  - Outgoing email and Slack messages are drafts by default. Sending asks first.
  - *Test:* a fake stdio server and a fake HTTP server. A read-only tool runs. A destructive tool asks.

### Phase 4: Browser control and secure handoff (size L, highest risk; in scope, after Phase 0 and 3a)
- **4a Browser read.** A headless browser tool (Playwright, pinned) opens a page and reads it as text. Each bot has a domain allowlist. Opening a page asks at Ask, as web fetch does. *Test:* a page outside the allowlist is refused.
- **4b Browser actions.** Click and type. Each action is classed as read or act, and act runs through the bot's approval level. *Test:* at Ask, a click is held until approved.
- **4c Secure handoff and secure fill.** When a site asks for a sign-in, 2FA or a CAPTCHA, the run pauses, a visible window opens for the owner, and the run resumes on OK. A per-bot secret store where the model sees only that a secret exists. A `secure_fill` tool types the value and returns no value. *Test:* the tool result never contains the value. Needs a security review before it ships.
- **4d Teach a task.** Record up to 10 minutes of browser actions into a draft skill (needs Phase 2).

### Phase 5: Primary bot, group threads and templates (size M)
- A starred primary bot offers work and flags missing connectors. It proposes routines as cards with Add and Dismiss, and never creates one on its own. *Test:* no routine exists without a tap.
- Group thread: one thread with several bots. The user's message goes to each, and the replies arrive in order, using the ask_bot path.
- Templates: export and import a bot with its routines and skills as one file.
- Multi-user Team Bots stays out of scope. It needs accounts and an auth design.

### Phase 6: Editable pages and voice (size M per item)
- Editable pages: an HTML document that a bot can update in place, keeping earlier versions.
- Voice: optional local speech-to-text and a better voice than the browser's. Browser speech stays as the fallback.
- Image and video generation are out of scope here. The owner's images section covers them.

### Phase 7: Multi-model features (size S to M each)
- **7.1 Local model provider:** an OpenAI-compatible endpoint for Ollama and LM Studio, labelled "local". A "local only" bot refuses cloud models. *Test:* with a stub, a local bot never calls a cloud model. Can start after Phase 0.
- **7.2 Bake-off:** ask N models the same question. Show side-by-side answers with model, cost and time. An optional judge picks or merges.
- **7.3 Re-run** any reply with another model.
- **7.4 Per-bot and per-schedule spend caps**, shown on the bot.
- **7.5 Cross-family review:** a repo bot's diff goes to a reviewer pinned to another family, through an explicit diff tool with approval.
- **7.6 Cheap screen, strong write** as a routine option (needs Phase 1).
- **7.7 Delegate to a coding leg** from a repo bot.

### Deferred or not recommended now
- **Meetings** (join Meet, Zoom or Teams; notes). Needs a consent and recording design, and transcription. Comes after voice.
- **Multi-user Team Bots.** Needs accounts and auth.
- **Enterprise inference hooks.** The local equivalent is a policy script that allows or denies each outgoing prompt. Optional later.
- **Webhook triggers.** Wait for a stable address (Phase 1).
- **Image and video generation.** The owner's images section covers them.
- **X tagging.** No Iris equivalent. Skip.

## Sequencing
1. **Phase 0** first, including 0.13. Every later phase adds power to bots that currently act without approval. Start 0.13b (measure) and 0.13c (routing) early, since they are the most visible fix.
2. **Phase 3a (GitHub)**, then **Phase 1** (routines by polling). GitHub events are the first triggers that need polling.
3. **Phase 4a to 4c** (browser) after Phase 0's approvals, with 4c last.
4. **Phase 7.1 to 7.4** alongside Phase 0 or right after. These are unique to Iris and use the existing routing.
5. **Phase 2** (memory and skills) and **Phase 3b** (other connectors and MCP), alongside Phases 1 and 4.
6. **Phases 5 and 6**, last.

## Out of scope
- Image and video generation. The owner's separate images section covers them.
- Any change to a Windows update setting without the owner's confirmation.
- Multi-user Team Bots, meetings, enterprise inference hooks, and webhooks until a stable address exists.
- Code for any phase before its row is started on the board. This file sets the scope; BUILD_PLAN.md tracks the work.

## Acceptance checks
- Every comparison row marked Missing or Partial has a phase. Rows marked Deferred or Out of scope say where they went.
- Phase 0 closes gaps 1 to 20. Each fix has a test that fails before the fix and passes after.
- The speed work is measured against one measure: 0.13b is in place before 0.13c, so the before and after reply times are comparable.
- Each phase ships with `docs/features/<name>.md` and tests, as CLAUDE.md requires.
- Notifications never show reply text on the lock screen. This is an existing rule and stays, and streamed text follows it.

## Assumptions (flagged)
- The Grok Bot pages are the public docs as read on 2026-12-04. Some features are beta or planned, such as inference hooks and MCP subscriptions.
- Iris keeps running on the user's PC. No cloud component is assumed.
- Provider keys (Venice, OpenRouter) are on the host.
- The benchmark snapshot can ship with the host. To be confirmed (gap 9).
- This PC runs Windows 11 Pro, so the group policy in 0.7 is available. Active hours is available on every Windows edition.

## Decisions (2026-12-04) and open questions

Decided by the owner:
1. **Power.** Keep the PC awake while any schedule is enabled (0.7). Prevent restarts for Windows updates, with the mechanism confirmed before any change.
2. **Webhooks.** Poll for now. Webhooks wait for a stable address (Phase 1).
3. **Approvals and replies.** Bots get the coding chat's four approval levels, default Ask (0.1), and the reply tier setting (Savings, Balanced, Performance, Max). "How the bot replies" is read as the reply tier.
4. **Browser.** In scope, sequenced after Phase 0 (Phase 4).
5. **Connectors.** GitHub first, through the `gh` CLI (Phase 3a).
6. **Images.** Image generation is out of scope. The owner's separate images section covers it.
7. **Speed.** Added as 0.13. Implementation waits for the owner's go-ahead.

Still open:
a. Which local runner first: Ollama, LM Studio, or both? (7.1)
b. Does the installed app run the host from a folder that contains `ladder-snapshot.json`? (gap 9)
c. Does the `ui-prefs.json` loss reproduce? (gap 12)
d. Which Windows option holds update restarts (0.7): Active hours, or the group policy? *Recommendation:* the group policy, because schedules can run at any hour and Active hours covers at most 18 hours a day. It needs admin rights and the owner's confirmation before any change.
e. The upstream cause of the Gemini HTTP 400s (gap 14). 0.13b logs the upstream body to answer this.

## Files likely touched (Phase 0)
- `packages/host/src/`: `bot-run.ts`, `pool-runtime.ts`, `pool-stream.ts`, `pool-tools.ts`, `pool-context.ts`, `schedule-runner.ts`, `bots-schedules.ts`, `control.ts`, `bot-router.ts`, `bot-threads.ts`, `bot-peers.ts`, `approval-ladder.ts`, `tier-shift.ts`, `workspace-lock.ts`, `keep-awake.ts`, `remote-access.ts`, `prefs.ts`, and a new `bot-memory.ts`. Each gets a test file next to it.
- `apps/phone/www/`: `bots-thread-html.js`, `bots-tab.js`, `bots-tab-form.js`.
- `docs/features/bots.md` (new).

## Sources (Grok Bot docs, read 2026-12-04)
- [grok.com/product/bot](https://grok.com/product/bot)
- [Grok Bot 1.0 announcement, 11 Nov 2026](https://grok.com/news/grok-bot-1-0)
- [FAQ](https://docs.grok.com/grok-bot/faq)
- [How Grok Bot works](https://docs.grok.com/grok-bot/how-grok-bot-works)
- [Skills, routines and automations](https://docs.grok.com/grok-bot/skills-routines-and-automations)
- [Routine triggers](https://docs.grok.com/grok-bot/routine-triggers)
- [Computer and apps](https://docs.grok.com/grok-bot/computer-and-apps)
- [Files and results](https://docs.grok.com/grok-bot/files-and-results)
- [Chat and collaboration](https://docs.grok.com/grok-bot/chat-and-collaboration)
- [Initiative](https://docs.grok.com/grok-bot/initiative)
- [Meetings](https://docs.grok.com/grok-bot/meetings)
- [MCP](https://docs.grok.com/grok-bot/mcp)
- [Inference hooks](https://docs.grok.com/grok-bot/inference-hooks)
- [Team Bots](https://docs.grok.com/grok-bot/team-bots)
- [Approvals, security and privacy](https://docs.grok.com/grok-bot/approvals-security-and-privacy)
- [Use cases](https://docs.grok.com/grok-bot/use-cases)
- [Tag on X](https://docs.grok.com/grok-bot/tag-on-x)
- [Grok Build: agent messaging](https://docs.grok.com/build/features/agent-messaging)
- [Grok Build: subagents](https://docs.grok.com/build/features/subagents)
- [Documentation index](https://docs.grok.com/llms.txt)
