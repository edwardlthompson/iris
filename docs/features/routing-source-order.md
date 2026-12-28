# Feature: routing-source-order

> Owner-configurable source order for model routing (`S90-01`–`S90-15`). Decisions pre-made per the 2026-12-27 brief. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Acceptance criteria

- ✅ `S90-01` Pure source vocabulary (`leg:*`, `vendor:*`, `pool`), vendor derivation, `DEFAULT_SOURCE_ORDER`, and `orderSources`.
- ✅ `S90-02` `legOrder` in `ui-prefs.json` (zod-validated, unknown ids dropped, fail-closed on unreadable file, `resetLegOrder`).
- ✅ `S90-03` Router orders candidates by source after `presetCeiling` bounds qualifying rungs; tier ceiling still filters.
- ✅ `S90-04` Exhausted or unfunded source is skipped without ending the walk; continues to next source.
- ✅ `S90-05` `snapTier` keeps enabled tiers without reordering; `shiftRung`/`insertAfter` escalates within the current source group before moving to the next source.
- ✅ `S90-06` Route reason names the source and any fall-through (e.g. `vendor:google exhausted, next leg:claude`).
- ✅ `S90-07` Routing menu order list with 44 px Move up / Move down buttons and Reset row, saving on every move.
- ✅ `S90-08` Routing menu shows first choice per enabled tier under the order list.
- ✅ `S90-09` Pointer drag in addition to arrows; repaint suppressed during drag and executed once on drop.
- ✅ `S90-10` Ladder page fourth mode `"My order"`, showing source order, source label, tier dot, score-scaled bar, persisted.
- ✅ `S90-11` Four "not an order" strings updated conditionally for order mode while preserving existing wording in other modes.
- ✅ `S90-12` PNG layout and drawing follow the active mode including order mode.
- ✅ `S90-13` Empty, single-source, all-exhausted, unfunded-source, and no-prefs states render explicit sentences.
- ✅ `S90-14` Accessibility: ordered list semantics, live-region move announcement, focus retention on moved row button.
- ✅ `S90-15` Final docs, README routing line, CHANGELOG entry, and version check.

## Open items

- `S90-01`–`S90-15`: done (block end)
- `S90-A1`, `S90-A2`: open (device checks, physical phone)
- `S90-H1`: open (default in force: section 3 vocabulary and default order)

## Smoke scenario

1. _Given_ Iris host and Routing menu are open with Savings and Free tiers enabled.
2. _When_ owner moves `vendor:google` above `leg:claude`, `pool`, and `leg:ollama`.
3. _Then_ Routing menu preview and `routePrompt` pick a Gemini model under $1.50 first; if exhausted, fall through to `leg:claude` and record the reason; ladder page "My order" mode and PNG export match.

## Container map

| Layer | Path |
|-------|------|
| Host pure logic | `packages/host/src/route-source.ts`, `packages/host/src/tier-shift.ts` |
| Host prefs & router | `packages/host/src/prefs.ts`, `packages/host/src/route-prompt.ts`, `packages/host/src/route-note.ts` |
| Phone pure logic | `apps/phone/www/routing-source-order-model.js`, `apps/phone/www/ladder-plan-model.js`, `apps/phone/www/ladder-routing-chart.js` |
| Phone UI views | `apps/phone/www/tools-ui.js`, `apps/phone/www/ladder-plan-view.js` |
| Tests | `packages/host/src/route-source.test.ts`, `packages/host/src/prefs.test.ts`, `packages/host/src/route-source-order.test.ts`, `packages/host/src/tier-shift.test.ts`, `apps/phone/src/routing-order-menu.test.ts` |

## Tests

- Automated: yes — vitest unit tests across host and phone listed in Container map.
- Coverage: pure logic, prefs fail-closed handling, router ceiling+order interaction, exhaustion, UI rendering/drag/a11y, PNG layout.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `bash scripts/verify.sh` (`pnpm lint && pnpm typecheck && pnpm test`)

## Definition of Done

Every `S90-*` row ✅ with passing tests on `sprint/90-order`. `S90-A1`/`S90-A2` remain 🔲 (require device). `S90-H1` remains open with default in force. `docs/STATE.md` records block completion.

## Notes

- Pre-made decisions: unit = source (leg or vendor); default order = `leg:claude, leg:cursor, leg:antigravity, leg:grok, leg:codex, pool, leg:ollama`; edited in Routing menu, read-only in ladder page order mode; arrows primary, drag additive; unknown ids dropped on read; ceiling filters, order sequences; within-source order keeps existing score order.
- Existing hazard: `rowOf` in `ladder-plan-model.js` drops raw `leg`; add `legId` while keeping display `leg`.
