# Feature: Post-deploy watch with revert proposal (GAP-07)

> Gap list row GAP-07 (top 7). Probes a site after a deploy. A run of failed checks marks it regressed and proposes a revert. The host never reverts on its own.

## Acceptance criteria

- ✅ A watch is probed about once a minute, and regresses after its run of failed checks (`deploy-watch.test.ts`)
- ✅ One proposal per regression, not one per failed check (`deploy-watch.test.ts`)
- ✅ A revert runs only for a regressed watch, and only after `confirm: true`; it commits locally and never pushes (`gap-controls.test.ts`, `deploy-watch.test.ts`)
- ✅ The probe pass takes no git runner, so it cannot revert (`deploy-watch.test.ts`)
- ✅ A corrupt watch file is left alone, not overwritten (`deploy-watch.test.ts`)
- 🔲 No phone screen for watches yet; the phone receives `deploy_regressed` only
- 🔲 Not exercised against a real deployment

## Smoke scenario

1. _Given_ the owner sends `deploy_watch_add` with an https URL and a repo
2. _When_ the site fails three checks in a row
3. _Then_ the phone gets `deploy_regressed` with the proposal text
4. _When_ the owner sends `deploy_revert_confirm` with `confirm: true`
5. _Then_ a local revert commit exists in the repo, and nothing is pushed

## Container map

| Layer | Path |
|-------|------|
| Rules, probe, storage, proposal, confirmed revert | `packages/host/src/triggers/deploy-watch.ts` |
| Runner hook (`pollDeploys`) | `packages/host/src/triggers/routine-runner.ts` |
| Production wiring | `packages/host/src/triggers/production.ts` |
| Messages: `deploy_watch_*`, `deploy_revert_confirm` | `packages/host/src/control-code-extras.ts` |
| Broadcast of `deploy_regressed` | `packages/host/src/control.ts` |

## Tests

- Automated: yes — `packages/host/src/triggers/deploy-watch.test.ts`, `packages/host/src/gap-controls.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| A probe pass could revert a commit | The probe path has no git runner; only `confirmDeployRevert` runs git |
| A revert could run on a site that recovered | Only a `regressed` watch can be reverted, and a recovered site returns to `watching` |
| Two writers could lose a watch | The tick re-reads the file before it writes, and keeps a revert made during its probes |
