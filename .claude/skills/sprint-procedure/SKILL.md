---
name: sprint-procedure
description: Run one BUILD_PLAN sprint end to end in this repo: name the next open row, build it test-first, run the gates, and close the sprint with the smoke check. Use when asked to work the board, build the next row, or close a sprint.
disable-model-invocation: false
---

# Sprint procedure

Source of truth: `AGENTS.md` (Session Protocol) and `BUILD_PLAN.md`. This skill packages those steps; if they disagree, follow `AGENTS.md`.

## Per row

1. Name the next open 🔲 row in `BUILD_PLAN.md` (Sequential first). Read only that row's scope.
2. Write the tests first. Run them and confirm they fail for the reason the change fixes.
3. Make the change inside the row's scope.
4. Run `pnpm lint` and `pnpm test`. Both must pass.
5. Run `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`. Fix what it reports.
6. Mark the row ✅ with a short note: what was built, the tests, the gate result, and anything not checked on a device.

## Per sprint

1. When every row in the sprint is ✅, run `python3 scripts/agent-run.py smoke-sprint --require` before starting the next sprint.
2. Record the milestone in `.agent/AGENT_MEMORY.md` and append decisions to `docs/DECISIONS.md`.

## Never

- Mark a row ✅ with failing tests or with a device check that has not been run. Say it is unchecked instead.
- Push, deploy, or stop a live host run without the owner's OK.
- Edit outside the active row's scope.

## Update check

Dependency updates have their own procedure: see the `update-deps` skill.
