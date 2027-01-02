# Feature: Git event producers (GAP-01)

> Gap list row GAP-01 (top 1). Host-side producers that turn a watched repo's commits, pushes and CI results into routine events.

## Acceptance criteria

- ✅ A commit on a watched branch queues `commit <sha7> on <branch>: <subject>` (`git-events.test.ts`)
- ✅ A push that moves the remote head queues `push <sha7> to origin/<branch>` (`git-events.test.ts`)
- ✅ A failing CI run queues `ci_failure run <id>` once per run; a `gh` error keeps the previous state (`git-events.test.ts`, `git-events-poll.test.ts`)
- ✅ The first poll sets a baseline and reports nothing, so old history is not replayed (`git-events.test.ts`)
- ✅ Each git routine takes only events for its own folder, and each routine takes each event once (`git-trigger.test.ts`)
- 🔲 The one-minute poll cap is not tested on its own; it is checked by reading `git-events-poll.ts`

## Smoke scenario

1. _Given_ a git routine watches a repo folder on `main`, and the host is running
2. _When_ a new commit lands on `main`, or is pushed to origin
3. _Then_ the routine's next pass takes a `commit` or `push` event, and the run log shows it

## Container map

| Layer | Path |
|-------|------|
| Pure diff of two observations | `packages/host/src/triggers/git-events.ts` |
| Polling `git` and `gh` (no shell) | `packages/host/src/triggers/git-events-poll.ts` |
| CI-finished alert | `packages/host/src/triggers/ci-alerts.ts` |
| Event queue and take-once rule | `packages/host/src/triggers/webhook-server.ts` |
| Git trigger and its matching | `packages/host/src/triggers/routines.ts` |
| Wiring into the pass | `packages/host/src/triggers/routine-runner.ts`, `production.ts` |

## Tests

- Automated: yes — `packages/host/src/triggers/git-events.test.ts`, `git-events-poll.test.ts`, `git-events-alerts.test.ts`, `git-events-success.test.ts`, `git-trigger.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| A first poll could replay old failing runs as new | The first poll only sets the baseline (`ciBaselined`) |
| Two git routines on one queue could starve each other | `takeRoutineEvents` lets each routine take each event once |
| A `gh` outage could look like "all runs gone" | An error keeps the previous CI state and announces nothing |
