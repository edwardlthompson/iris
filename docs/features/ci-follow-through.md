# Feature: CI follow-through loop (GAP-02)

> Gap list row GAP-02 (top 2). A failing CI run on a watched branch starts one fix turn, up to a cap. A green run resets the count.

## Acceptance criteria

- ✅ A failing run starts one fix turn, and the prompt names the run (`ci-follow-through.test.ts`, `ci-loop-routine.test.ts`)
- ✅ The same run is never acted on twice (`ci-loop-routine.test.ts`)
- ✅ After the cap, the loop stops and the run log says why (`ci-loop-routine.test.ts`)
- ✅ A green run resets the count (`ci-loop-routine.test.ts`)
- ✅ The loop never merges and never force-pushes; the fix prompt forbids both (`ci-follow-through.test.ts`)
- 🔲 Approval before each push is not enforced by the loop. It depends on the bot's own approval level (decision CI-1). Open risk; follow-up row

## Smoke scenario

1. _Given_ a CI loop routine on a repo, with two fix attempts allowed
2. _When_ CI fails on `main`
3. _Then_ one fix turn runs, and the run log reads "Fix attempt 1 of 2"
4. _When_ a later run fails too, _Then_ attempt 2 runs; _when_ a third fails, _then_ the loop stops and the log says why

## Container map

| Layer | Path |
|-------|------|
| Decisions (attempts, prompt, parsing) | `packages/host/src/triggers/ci-follow-through.ts` |
| Routine wiring (`followCi`, trigger check) | `packages/host/src/triggers/routines.ts` |
| Events it reads (`ci_failure`, `ci_success`) | `packages/host/src/triggers/git-events.ts` |
| The fix turn itself | `packages/host/src/triggers/production.ts` (`runRoutineTurn`) |

## Tests

- Automated: yes — `packages/host/src/triggers/ci-follow-through.test.ts`, `packages/host/src/triggers/ci-loop-routine.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| The loop could push without asking | The prompt forbids merges and asks for approval, but the real guard is the bot's approval level. Open risk (CI-1); follow-up row |
| Only the newest CI event should count | `followCi` acts on the newest `ci_failure` or `ci_success` of the pass and ignores older ones |
| A cap of zero or a huge cap | The trigger check allows 1 to 5 attempts |
