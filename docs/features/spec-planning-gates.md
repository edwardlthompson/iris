# Feature: Spec-driven planning gates (GAP-03)

> Gap list row GAP-03 (top 3). A spec goes requirements, then design, then tasks. Each stage needs the owner's approval, in order. Approved tasks become board rows.

## Acceptance criteria

- ✅ A spec has three stages, approved in order (`spec-gates.test.ts`)
- ✅ Editing an approved stage clears its approval and the ones after it (`spec-gates.test.ts`, `spec-gates-io.test.ts`)
- ✅ Approved tasks become list rows in `BUILD_PLAN.md`, the form the board counts; each task is written once (`spec-gates-io.test.ts`)
- ✅ The phone can create, edit, approve and list specs through `spec_*` messages (`spec-gates-io.test.ts`)
- 🔲 No phone or desktop screen for specs yet
- 🔲 Plan mode (`plan-mode.ts`) still writes table rows, which the board does not count. Tracked as STR-03

## Smoke scenario

1. _Given_ the host is running on a repo with a `BUILD_PLAN.md`
2. _When_ the owner sends `spec_create`, then `spec_edit` with requirements, design and tasks
3. _And_ approves `requirements`, then `design`, then `tasks`
4. _Then_ `docs/specs/<slug>/` holds `requirements.md`, `design.md` and `tasks.md`, and `BUILD_PLAN.md` has one row per task

## Container map

| Layer | Path |
|-------|------|
| Rules: stages, approvals, checks, rows | `packages/host/src/spec-gates.ts` |
| Disk and board: state, files, row append | `packages/host/src/spec-gates-io.ts` |
| Messages: `spec_list`, `spec_get`, `spec_create`, `spec_edit`, `spec_approve` | `packages/host/src/control-code-extras.ts` |
| Output | `docs/specs/<slug>/` (state in `spec.json`), `BUILD_PLAN.md` |

## Tests

- Automated: yes — `packages/host/src/spec-gates.test.ts`, `packages/host/src/spec-gates-io.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| A task row could be written twice | Rows carry stable ids `SPEC-<slug>-<n>`; an id already on the board is skipped |
| A slug could reach outside `docs/specs` | Slugs are lowercase letters, digits and dashes only, and `specFolder` checks them |
| A failed board write could record an approval | The board is written first; a failure leaves the approval unrecorded |
