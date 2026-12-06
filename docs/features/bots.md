# Feature: bots

Bots are Iris's owner-only assistants. They run in the Iris host on the PC, and the owner talks to them from the phone over the paired link. A bot has a name, a persona, an optional pinned model, a chat or repo mode, a web-search switch, an approval level and a reply tier.

This doc lists what the bots do today, the acceptance criteria, and the tests that cover them. The plan for the rest is in [docs/specs/bot-parity-plan.md](../specs/bot-parity-plan.md). Open rows are in [BUILD_PLAN.md](../../BUILD_PLAN.md).

Legend: ✅ built and covered by automated tests. 🔲 open: a device check, a test not yet written, or an owner decision. The line says which.

## Acceptance criteria

### Replies

- ✅ A reply shows while the model writes it: waiting, then thinking with the seconds elapsed, then the answer text as it streams. The phone gets a live update at most every 250 ms. A live update never raises a notification, and the reply is saved when the turn ends. Tests: `bot-stream`, `control-bot-stream`, `bots-live`.
- ✅ Each reply's thread entry records how it was reached: milliseconds to the first token and in total, the number of requests sent to the proxy, the tool steps, the model the router picked and the one that answered, and each attempt with its status. Tests: `bot-timing`, `bot-run-routing`.
- ✅ Under each reply the phone shows the model that answered, the reason it was picked, and the cost. A failed reply shows none of them. Tests: `bots-reply-details`. 🔲 Not checked on a device.
- ✅ A model that gets three HTTP 400 or 5xx refusals from one bot within an hour is skipped for that bot for the next hour. Rate limits and 404s do not count. A bot with a pinned model does not count, since that model is its only one. Tests: `bot-router-failures`, `bot-run-routing`.
- ✅ Within a reply tier, models are ordered by benchmark score divided by log2(2 + median first-token seconds), so a fast model can rank above a slower one with a slightly higher score. A model with no measured first token counts as 2 seconds. A prompt that asks for depth, such as "in depth", "thorough" or "comprehensive", keeps the benchmark order. Tests: `bot-router-failures`, `bot-router-tier`.
- ✅ A model that sends no token for 20 seconds is passed over when another candidate is left; the last candidate is always waited for. A failure is remembered for 30 seconds, and then the proxy is asked again. A chat turn is stopped at 90 seconds of working time, and no fallback runs after it. Time spent waiting for an owner's approval or another bot's reply does not count, so a late answer still reaches the asker. Tests: `bot-fail-fast`, `turn-clock`, `pool-runtime-approval`.
- ✅ A chat bot sees the last 6 messages of its thread and makes at most 3 tool steps in a turn. Tests: `bot-fail-fast`.
- ✅ With no benchmark snapshot, the reply says so and goes out on a fixed model. Test: `bot-router-snapshot`. 🔲 Not checked on a device: whether the installed app finds `ladder-snapshot.json` beside the host (open question b in [the spec](../specs/bot-parity-plan.md)).

### Memory

- ✅ A chat bot's `save_memory` note goes to that bot's own file, `bot-memory/<botId>.md` in the Iris home, dated. The next turn's system prompt includes it. The file keeps its newest 6,000 characters, and the prompt reads the newest 4,000. Tests: `bot-memory`, `bot-memory-turn`. 🔲 Not checked on a device.

### Pictures

- ✅ A `bot_run` message can carry pictures. The first four that are under 1.5 million characters of data reach the model. A model that refuses pictures is asked again with the text alone. Tests: `bot-images`. 🔲 Not checked on a device.
- ✅ The bot composer has a picture button. Each picture is shrunk the way the chat shrinks it (longer side 1,280 px, JPEG at quality 0.82), shows in a strip with a remove button, and goes with the message. A picture alone is a message. Tests: `photo-shrink`, `bots-images`. 🔲 Not checked on a device.

### Approvals, tools and safety

- ✅ Each bot has one of four approval levels, Turbo (YOLO), Auto, Ask and Ultra safe, with Ask as the default, and one of four reply tiers, Savings, Balanced, Performance and Max, with Balanced as the default. When Chat has saved `approval` / `disabledTiers` (or a tier `preset`) in `ui-prefs.json`, the bot turn uses those Chat settings so Turbo and switched-off Max/Performance match the Chat tab. Tests: `approval-bot`, `bots-approval`, `bots-approval-form`, `bot-run-approval`, `bot-chat-prefs`. 🔲 Not checked on a device: the approval card during a bot turn.
- ✅ At Ask, edits (documents included), commands, network calls, MCP calls and peer questions ask the phone, and reads and notes run. At Auto, commands, network calls, MCP calls, deletes, moves and peer questions ask the phone, and reads, edits and documents run. Ultra safe asks before every tool, reads included. Turbo asks for nothing. Tests: `approval-bot`, `pool-runtime-approval`, `bot-run-approval`.
- ✅ A bot's approval goes to every open paired phone, and the first answer counts. With no open phone, the step is refused at once. A pending approval that no phone answers within 30 minutes counts as Deny. Tests: `approvals`, `control-bot-peers`.
- ✅ A bot's approval opens as a sheet on the phone, on any tab. It names the bot, who asked it (the asking bot, for a peer question), and the step. It shows the whole step in a scrollable box, so a long question is not cut short. An `ask_bot` reads "Ask <bot>: <question>", and a document reads "Make a file: <title> (<kind>)". It says what Allow and Deny do, including that no answer within 30 minutes counts as Deny. Tests: `bot-approval-sheet`, `pool-runtime-approval`. 🔲 Not checked on a device: the sheet during a live exchange.
- ✅ A repo bot refuses to run until the owner chooses its repo. A lock the host wrote from its own folder does not count as a choice. Tests: `bot-repo-lock`.
- ✅ The web-search switch is enforced. When it is off, the request offers no web tools, and a web call the model makes anyway is refused. When it is on, the request offers `web_search` and `web_fetch`. Tests: `bot-web-search`, `bot-run-approval`, `bots-approval-form`. 🔲 Not checked on a device: the Web search select.

### Peers, documents and schedules

- ✅ A bot can ask another bot during its turn with `list_bots` and `ask_bot`. A chain of bots stops at three, and one turn asks at most four bot questions. The answer is recorded in the thread the user is reading, as a peer entry, before the bot's reply. Tests: `bot-peers`, `bot-peer-tools`, `control-bot-peers`. 🔲 A live exchange on the phone is not yet run (ADB row on BUILD_PLAN.md).
- ✅ `create_document` makes an xlsx, docx, pptx, pdf, csv, md, txt or html file that the owner can save. A bot's files are served only from that bot's own thread. Tests: `bot-peer-tools`, `control-bot-peers`, `bot-documents`, and the files in `packages/host/src/documents/`. 🔲 Saving through the phone's system file picker is not yet run on the device (ADB row on BUILD_PLAN.md).
- ✅ A scheduled run is a bot turn with the bot's tools and approval level. A run that reaches a step needing approval stops there, and its thread says the step was held. A missed time is caught up once, when it is within the last 12 hours. The PC stays awake while a schedule is on. Tests: `schedule-hold`, `schedule-catch-up`, `schedule-keep-awake`, `keep-awake`. 🔲 Not checked on a device: a real idle timeout, and a catch-up after a real restart.
- ✅ Preferences fail closed. A `ui-prefs.json` that cannot be read or does not hold a settings object is never overwritten, and a read of it gives no settings. The phone is told the change did not save. Tests: `prefs`. 🔲 No test yet for a file that is not JSON, or for the phone's `prefs_not_saved` message. Restoring the settings already lost is an owner decision (HUMAN row on BUILD_PLAN.md).

## Smoke scenario

1. _Given_ the host runs, the phone is paired, and a chat bot exists with a pinned model
2. _When_ the owner sends the bot a message from the phone
3. _Then_ the reply streams in the thread, the saved reply shows its model, reason and cost under the text, and the thread entry records its timing, with no errors in the phone console

## Container map

| Layer | Path |
|-------|------|
| Turn runner | `packages/host/src/bot-run.ts` |
| Routing | `packages/host/src/bot-router.ts` |
| Pool calls and tools | `packages/host/src/pool-runtime.ts`, `pool-stream.ts`, `pool-tools.ts` |
| Thread and memory | `packages/host/src/bot-threads.ts`, `bot-memory.ts` |
| Peers | `packages/host/src/bot-peers.ts`, `bot-peer-tools.ts` |
| Approvals | `packages/host/src/approval-ladder.ts`, `approvals.ts` |
| Preferences | `packages/host/src/prefs.ts` |
| Schedules | `packages/host/src/schedule-runner.ts`, `bots-schedules.ts`, `keep-awake.ts` |
| Host wiring | `packages/host/src/control.ts` (`bot_run`, `bot_thread`, `prefs`) |
| Phone view | `apps/phone/www/bots-tab.js`, `bots-thread-html.js`, `bots-tab-form.js`, `bot-documents.js` |
| Phone pictures | `apps/phone/www/photo-shrink.js`, `boot.js` |
## Tests

- Automated: yes. Host tests are the files in `packages/host/src` whose names contain `bot` (for example `bot-stream.test.ts` and `approval-bot.test.ts`), plus `control-bot*`, `pool-runtime-approval`, `schedule-*`, `keep-awake`, `approvals`, `prefs`, and `packages/host/src/documents/`. Phone tests are the files in `apps/phone/src` whose names start with `bot` or `bots-`, plus `photo-shrink.test.ts`.
- Coverage: each criterion above names its test files. A criterion that needs a device stays 🔲 until it is checked there.

## Fallback validation

- Why tests are not feasible: N/A. The host and phone logic is tested. Device checks need the owner's test phone, so they are not run here.
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run bot` runs every test whose file path contains `bot`. The full gate is `pnpm test`.

## Definition of Done

Every ✅ criterion has its tests passing in `pnpm test`. Every 🔲 is one of three things: a device check (the ADB rows on BUILD_PLAN.md), a test not yet written (named on its line), or an owner decision (a HUMAN row on BUILD_PLAN.md). The Phase 0 rows that built these are recorded in [COMPLETED_TASKS.md](../../COMPLETED_TASKS.md).

## Notes

- Out of scope here: image generation (the Images tab covers it), connectors, routines and team features. The spec lists them by phase.
- Known gap: the `save_memory` tool description in `packages/host/src/pool-tools.ts` still says "cross-agent repo memory". The schema is shared by every bot, so the chat prompt is what tells a chat bot its notes stay its own.
- Repo bots keep the shared repo memory. No test yet covers a repo bot's `save_memory`.
- A live reply lives in memory until its turn ends. Routing failure counts are kept in memory too, so a restart clears them.
