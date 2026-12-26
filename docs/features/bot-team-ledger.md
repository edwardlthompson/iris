# Feature: bot-team-ledger

Global bot-team delegation ledger (`~/.iris/ledger/rows.json`) with per-bot monthly spend caps, PM delegation tools, overlap/cascade/verify-before-active rules, audit reporting, worker prompt injection, orchestrator archetype, and job-description creation step.

## Acceptance criteria

- ✅ Per-bot `monthlyCapUsd` field is zod-validated (default `null`) and enforced against ledger spend before turns with a settled `held by budget` reply (`S87-01`).
- ✅ Phone bot form edits/clears `monthlyCapUsd`, bot card displays remaining cap, and cap-hit thread messages show reason + `Raise` button (`S87-02`).
- ✅ Ledger rows conform to strict Zod schema at `~/.iris/ledger/rows.json` with atomic writes honoring `IRIS_HOME` (`S87-03`).
- ✅ Overlap, verify-before-active (with Turbo PM bypass), cascade delete, and approval narrowing rules enforced (`S87-04`).
- ✅ Six PM tools (`ledger_list`, `ledger_audit`, `ledger_save`, `delegate_run`, `delegate_now`, `review_worker`) wired with approval ladder kinds (`S87-05`).
- ✅ `ledger-audit.ts` detects orphan routines, missing routines, and claimed-but-unset rows; `ledger-panel.js` renders keep/pause/delete table in Bots tab (`S87-06`).
- 🔲 Worker prompt injects active ledger rows newest-first, capped at 8 rows / 1,200 chars (`S87-07`).
- 🔲 `orchestrator` archetype in `bot-router.ts` carries ledger tools and 5-question interview producing `proposed` rows only (`S87-08`).
- 🔲 Seven-column job-description step in bot creation (`S87-09`).
- Named primary CTA: Save / Raise / Keep / Pause / Delete per row.
- Empty state: shows helpful hint when no ledger rows exist.
- Error / loading: validation failures return explicit errors; unreadable ledger fails safe without silent overwrite.
- Offline/error behavior: local JSON store works fully offline; failed validation never mutates existing rows.
- Accessibility: semantic table/buttons with accessible labels in `ledger-panel.js` and `#btMonthlyCap`.
- i18n: English copy matching existing Bots tab strings.

## Open items

- 🔲 S87-04: `ledger-rules.ts` (overlap, cascade, verify-before-active, approval narrowing)
- 🔲 S87-05: six PM tools in `bot-tool-defs.ts`, `pool-tools.ts`, `approval-ladder.ts`
- 🔲 S87-06: `ledger-audit.ts` + `apps/phone/www/ledger-panel.js`
- 🔲 S87-07: prompt line injection in `pool-context.ts` (8 rows / 1,200 chars)
- 🔲 S87-08: `orchestrator` archetype + 5-question interview in `bot-router.ts`
- 🔲 S87-09: seven-column job-description step in `bots-tab-form.js` / `bots-tab.js`
- 🔲 S87-A1: ADB check of ledger panel at 360 px on a device

## Smoke scenario

1. _Given_ Iris host and phone UI are running
2. _When_ owner creates a bot with a spend cap, delegates a `proposed` ledger row, and opens the Bots ledger panel
3. _Then_ the cap, remaining budget, audit state, and row controls render without console errors.

## Container map

| Layer | Path |
|---|---|
| Logic | `packages/host/src/bots-schedules.ts`, `budget-guard.ts`, `ledger.ts`, `ledger-rules.ts`, `ledger-audit.ts` |
| Tools & routing | `packages/host/src/bot-tool-defs.ts`, `pool-tools.ts`, `approval-ladder.ts`, `pool-context.ts`, `bot-router.ts` |
| View | `apps/phone/www/bots-tab-form.js`, `bots-tab.js`, `bots-thread-html.js`, `ledger-panel.js` |
| Tests | co-located `*.test.ts` beside host modules and `apps/phone/src/*.test.ts` |
| Wiring | `bots-tab.js` + `pool-tools.ts` |

## Tests

- Automated: yes — `bots-schedules.test.ts`, `budget-guard.test.ts`, `bots-spend-cap.test.ts`, `ledger.test.ts` (plus row tests added in `S87-04`..`S87-09`).
- Coverage: schema validation, atomic persistence, spend cap boundaries, rule enforcement, tool dispatch, audit joins, prompt caps, and UI markup/controls.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `pnpm typecheck && pnpm --filter @iris/host test && pnpm --filter @iris/phone test`

## Definition of Done

Every `S87-01`..`S87-09` row passes its tests and commits cleanly on `sprint/87-ledger`; `S87-A1` remains open until checked on a physical device.

## Notes

- Pre-made defaults (section 6): max 5 workers per PM; global ledger rows; workers may refuse with `ledger_blocked`; `review_worker` spends tokens on failing runs only.
