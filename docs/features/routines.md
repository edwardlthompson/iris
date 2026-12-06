# Feature: Routines by polling (Phase 1)

> Spec: [docs/specs/bot-parity-plan.md](../specs/bot-parity-plan.md), Phase 1. Board row: "P2 Routines by polling". Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Status

The trigger core, the host routes, the 30-second run loop, the cheap-model judge, and the phone editor are built and tested in code. The board row is marked done with these items not checked (S86-27): the phone editor on a device or in a browser, its accessibility, a live watched page, a live GitHub poll, and a live judge call. See "Not checked" below.

## Acceptance criteria

- ✅ A watched page is checked no more often than every 15 minutes, and a change fires the routine once (`watch-page.test.ts`, `routines.test.ts`)
- ✅ A judgment check with a rule runs the main turn only on yes: no means no main call, yes means one main call (`judgment.test.ts`, `routine-runner.test.ts`)
- ✅ GitHub events come from one poll every 5 minutes; the first poll is a baseline and fires nothing (`routines.test.ts`, `github-connector.test.ts`)
- ✅ A scheduled routine runs at most once in five minutes (`limits.test.ts`, `routines.test.ts`)
- ✅ Limits: 50 routines per bot, 200 runs per routine in an hour, 300 runs in an hour in total, 20 run records per routine (`limits.test.ts`, `routines.test.ts`)
- ✅ Each run record says what triggered it: schedule, watch, github or manual (`routines.test.ts`)
- ✅ A watched address must be public http or https, with no credentials; local, private and link-local hosts are refused, and each redirect is checked again (`watch-page.test.ts`)
- ✅ Routes in `control.ts` list, save, delete and run a routine (`routines_list`, `routine_save`, `routine_delete`, `routine_run_now`). There is no WebSocket test: the routes are thin wrappers over tested functions (S86-25)
- ✅ The phone's bots tab has a Routines panel: a Run now, Edit and Delete for each routine, and a form to add one or change it. The form-to-routine mapping is tested (`bots-routines-form.test.ts`). The wiring is not device-checked (S86-26)
- ✅ The tick runs inside the host every 30 seconds (`startRoutineLoop`, `control.ts`), with a cheap model as the judge (`veniceJudge`) and the bot's own turn as the main run (`runRoutineTurn`). The loop logic is tested with a fake judge and a fake main turn (`routine-runner.test.ts`). The live judge is not run
- ✅ Empty, loading and error states in the phone editor: "Loading routines…" until the host's list arrives, "No routines yet" and "Make a bot first" when there is nothing to show, and a rejected save shows the host's message in the status line. Not checked on a device
- 🔲 Accessibility of the phone editor, with a keyboard and a screen reader. Each field has a label and each button has text, but this is not checked
- ❌ Webhook triggers: deferred until a stable address exists (spec decision 2)

## Smoke scenario

1. _Given_ an enabled routine whose schedule is due and whose rule the judge accepts
2. _When_ the host's 30-second pass runs
3. _Then_ the bot turn runs once, a run record is saved, and a second pass inside five minutes does not run it again

## Container map

| Layer | Path |
|-------|------|
| Limits and run windows | `packages/host/src/triggers/limits.ts` |
| Watched pages | `packages/host/src/triggers/watch-page.ts` |
| Judgment check | `packages/host/src/triggers/judgment.ts` |
| Cheap-model judge | `packages/host/src/triggers/judge.ts` |
| Routine model, store, tick | `packages/host/src/triggers/routines.ts` |
| Pass loop and serial runs | `packages/host/src/triggers/routine-runner.ts` |
| Production wiring: main turn, judge, GitHub poll, 30-second loop | `packages/host/src/triggers/production.ts` |
| Routes and loop start | `packages/host/src/control.ts` (`routines_list`, `routine_save`, `routine_delete`, `routine_run_now`, `startRoutineLoop`) |
| Phone editor: form helpers | `apps/phone/www/bots-tab-form.js` |
| Phone editor: panel, click and submit | `apps/phone/www/bots-tab.js` |
| Phone editor: actions and `routines_list` | `apps/phone/www/boot.js` |
| GitHub events | `packages/host/src/github-connector.ts` (`pollOnce`) |
| Tests | co-located `*.test.ts` in `packages/host/src/triggers/`, and `apps/phone/src/bots-routines-form.test.ts` |

## How a run happens

- Each pass, every 30 seconds, checks each enabled routine. A schedule runs when its cron matches the current minute and five minutes have passed since its last run. A watched page is checked when its 15-minute interval has passed. GitHub is polled once every five minutes for all GitHub routines together.
- The limits below apply before a run starts. A run that a limit holds is recorded as `limited`.
- A routine with a rule runs the judgment check first. A "no" stops the run. A judge that fails or gives an unclear answer also stops the run before the main turn (S86-23).
- The main turn is the bot's own turn, through the same path a schedule uses (`executeSchedule`). The trigger's context goes after the prompt. A routine whose bot was deleted is refused.
- A run now starts even when the routine is not due. It waits for a pass that is already running, so two passes never overlap.
- Each run is saved as a run record (the last 20 per routine), and the run shows in the bot's thread.

## Judgment check

An optional plain-language rule. The judge is injected, so the tick never picks a model itself. The production judge is a cheap Venice model (`openai-gpt-4o-mini-2024-07-18`, `JUDGE_MODEL`) that answers yes or no. It reads its key from `VENICE_API_KEY`. With no key, a failed request, a 10-second timeout, or an unclear answer, the main turn does not run (S86-23).

## Limits

| Limit | Value | Where |
|-------|-------|-------|
| Routines per bot | 50 | `MAX_ROUTINES_PER_BOT`, checked in `saveRoutine` |
| Gap between scheduled runs | 5 minutes | `SCHEDULED_MIN_GAP_MS`, checked in `RunLimiter.check` |
| Runs per routine per hour | 200 | `MAX_RUNS_PER_ROUTINE_PER_HOUR` |
| Runs per hour in total | 300 | `MAX_RUNS_PER_HOUR` |
| Run records kept per routine | 20 | `RUN_RECORDS_KEPT` |
| Watched page check interval | 15 minutes | `WATCH_MIN_INTERVAL_MS` |
| GitHub poll interval | 5 minutes, shared | `GITHUB_POLL_MS` |

The hourly windows are in memory, so a restart empties them. The last run time of each routine is saved, so the five-minute gap survives a restart.

## Tests

- Automated: yes. Co-located tests in `packages/host/src/triggers/` and `apps/phone/src/bots-routines-form.test.ts`.
- Coverage: the acceptance criteria above name the test files. A live page, a live GitHub poll, and the phone editor on a device stay 🔲.

```
pnpm exec vitest run packages/host/src/triggers
pnpm exec vitest run apps/phone/src/bots-routines-form.test.ts
```

Expected: the triggers folder has 7 files and 37 tests, and the phone form test has 11 tests. The fetch path (`fetchPageText`) is tested with a stubbed `fetch`. It is not tested against a live site.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist). A live watched page, a live judge call, and the phone editor on a device are not run here.
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run packages/host/src/triggers apps/phone/src/bots-routines-form.test.ts`

## Not checked

- A live watched page, and a live `gh` run for GitHub events.
- A real cheap model as the judge. It needs `VENICE_API_KEY`, and no run has used one yet.
- The phone editor on a device or in a browser: the Routines button, the kind switch, and the save, run, edit and delete round trip. The phone build that includes this change has not been installed.
- Keyboard and screen reader use of the editor (the accessibility item above).
- Missed runs: a schedule does not catch up on times when the host was off. The pass checks only the current minute.
- Existing schedules are not moved to routines (S86-20).

## Decisions

Recorded in `docs/DECISIONS.md` as S86-20 to S86-26.
