# Feature: Strengthen-list wins (STR-01, 03, 05, 06, 07, 08, 09, 12, 13)

> Strengthen-list rows from `docs/GAP_LIST.md` §3. Each row below says what is built and tested, and what is not built. A row stays 🔲 on the board while any part of it is open.

## Acceptance criteria

- ✅ STR-01 — a diff already reviewed is skipped unless the owner forces a review (`bugbot-review.ts`, `str-wins.test.ts`)
- ✅ STR-09 — a PR review comment can be sent to the fix path (`gap-controls.test.ts`)
- ✅ STR-03 — change proposals are folders with `proposal.md` and `tasks.md`, slug-checked and never overwritten (`plan-mode.ts`, `plan-mode.test.ts`; decision CP-1). Approved plan steps are board rows (SB-1).
- ✅ STR-05 — a rewind shows the files it would change, read only, capped at 200 (`rewind-preview.ts`, `str-modules.test.ts`, `str-controls.test.ts`). Per-hunk revert works one hunk at a time: confirmed, fingerprint-checked, recovery ref first (`checkpoints.ts`, `checkpoint-hunks.test.ts`, `rewind-hunk-controls.test.ts`, `apps/phone/www/diff-sheet.js`, `apps/phone/src/diff-sheet-hunks.test.ts`; decision RH-1).
- ✅ STR-06 — a status view for background subagents (`subagent-status.ts`). Worktree lifecycle: the planner keeps any worktree with work in it and removes only clean, merged, idle Iris worktrees; branches are kept (`pool-worktree.ts`, `pool-worktree-lifecycle.test.ts`; decisions WT-1, WT-2).
- ✅ STR-07 (part) — a routine whose run ends with "ran" starts each chained routine once; a chained run starts no further chain (`routines.ts` `runChains`, `chain-routine.test.ts`). 🔲 The phone run log has no label for the chain trigger yet.
- ✅ STR-08 — knowledge-base text is split at headings and blank lines, and a heading stays with its section (`kb-chunk.ts`, `kb-chunk.test.ts`, `bot-kb.ts`). The workspace idea is covered by each bot's worktree, and file upload is declined (decision KB-1).
- ✅ STR-11 — inbound channel messages are queued and start no run; the owner starts any run from the phone (`inbound-listener.ts`, `inbound-channels.ts`, `inbound-wiring.test.ts`; decisions TS-2, IR-1).
- ✅ STR-12 — skill search returns the best matches, names first, and never a disabled skill (`skill-search.ts`, `skill-search.test.ts`). Shared skill libraries are read from `skill-libraries.json` and listed after the local sources, so they never shadow a local skill (`skill-loader.ts`, `skill-libraries.test.ts`; decision SK-1).
- ✅ STR-13 — the eval gate fails a model whose pass rate dropped by more than two percentage points, and fails closed with no baseline (`eval-gate.ts`, `str-modules.test.ts`, `str-controls.test.ts`). The check runs locally through `eval_gate`; no CI job reads the local history (decision EV-1).
- ⏸ STR-02, STR-04 and STR-10 are parked on a device check or a permitted download. Each row on the board says what it waits for.

## Smoke scenario

1. _Given_ a watched routine and a chained routine that names it, _when_ the watched routine's scheduled run ends with "ran", _then_ the chained routine runs once, with the upstream name and result in its context.
2. _Given_ a saved eval baseline, _when_ a model's pass rate falls by more than two points, _then_ `eval_gate` reports that model as a regression.
3. _Given_ a checkpoint, _when_ `rewind_preview` is sent, _then_ the changed files are listed and nothing is restored.
4. _Given_ a checkpoint with two edited hunks, _when_ `rewind_hunks` is sent and the first hunk is reverted with its listed fingerprint and `confirm: true`, _then_ only that hunk is discarded, the edits are kept under `refs/iris/recovery`, and a stale fingerprint changes nothing.

## Container map

| Layer | Path |
|-------|------|
| Review skip (STR-01) | `packages/host/src/bugbot-review.ts`, `control-code-extras.ts` |
| Plan rows and change proposals (STR-03) | `packages/host/src/plan-mode.ts` |
| Rewind preview (STR-05) | `packages/host/src/rewind-preview.ts` |
| Per-hunk revert (STR-05) | `packages/host/src/checkpoints.ts`, `apps/phone/www/diff-sheet.js` |
| Subagent status (STR-06) | `packages/host/src/subagent-status.ts` |
| Worktree lifecycle (STR-06) | `packages/host/src/pool-worktree.ts` |
| Inbound channels (STR-11) | `packages/host/src/inbound-listener.ts`, `packages/host/src/inbound-channels.ts` |
| Skill libraries (STR-12) | `packages/host/src/skill-loader.ts` |
| Routine chaining (STR-07) | `packages/host/src/triggers/routines.ts` (`runChains`, `checkChainTrigger`) |
| Knowledge-base chunks (STR-08) | `packages/host/src/kb-chunk.ts`, `packages/host/src/bot-kb.ts` |
| Skill search (STR-12) | `packages/host/src/skill-search.ts` |
| Eval gate (STR-13) | `packages/host/src/eval-gate.ts`, `packages/host/src/eval-regression.ts` |
| Controls | `packages/host/src/control-code-extras.ts` (`skill_search`, `subagent_status`, `rewind_preview`, `eval_gate`, `eval_baseline_save`) |

## Tests

- Automated: yes — `packages/host/src/str-modules.test.ts`, `packages/host/src/str-controls.test.ts`, `packages/host/src/skill-search.test.ts`, `packages/host/src/kb-chunk.test.ts`, `packages/host/src/plan-mode.test.ts`, `packages/host/src/triggers/chain-routine.test.ts`, `packages/host/src/str-wins.test.ts`, `packages/host/src/gap-controls.test.ts`, `packages/host/src/checkpoint-hunks.test.ts`, `packages/host/src/rewind-hunk-controls.test.ts`, `packages/host/src/pool-worktree-lifecycle.test.ts`, `packages/host/src/skill-libraries.test.ts`, `apps/phone/src/diff-sheet-hunks.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| The eval gate first used a fraction tolerance, but pass rates are percentages | Fixed: the tolerance is two percentage points, and a test pins the boundary |
| Fixed-size chunks split a heading from its text | Headings now stay with their section; only an over-long block is cut by size |
| Plan steps were table rows, which the tally never counts | Plan steps are now list rows in the board's own format |
| A chained routine could start another chain and loop | A chained run never starts a chain; a test names the case |
| A chain trigger could fall into the github branch of `tickOne` | An explicit early return; the chain is started only by `runChains` |
