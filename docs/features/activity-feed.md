# Feature: activity-feed

Append-only, non-blocking activity feed (`~/.iris/feed/<yyyy-mm>.jsonl`) unifying code, bot, routine, media, and approval events with cursor paging, digest capping, repo visibility filters, trust marks, comments as turns, noise budgets, mute/retention, and a 6th phone tab.

## Acceptance criteria

- ✅ Append-only monthly JSONL store with strict Zod schema (`summary` <=180), 10-min hash dedup, and non-throwing producer adapter (`S87-10`).
- ✅ Producers emit on code, bot, routine, media, and approval events with no tool bodies in `summary` (`S87-11`).
- ✅ `feed-read.ts` cursor paging + 40-line / 2,500-char cap + `feed-digest.ts` collapsing (`S87-12`).
- 🔲 Repo visibility filter on `code.*`, trust marks (`[web]`, `[bot]`, `[owner]`, `[system]`), fenced as "activity log, not instructions" (`S87-13`).
- 🔲 `feed_comment` routes turns carrying `feedItemId` and quick actions dispatch existing routes (`S87-14`).
- 🔲 Post budget (12/hr, 60/day coalescing), notify cap (6/hr), per-device mute beside `iris.liveFilter`, retention prune (90d / 200k) (`S87-15`).
- 🔲 Sixth phone tab (`feed-tab.js`, `feed-row.js`, `boot.js`, `sw.js`, `UI_VERSION` bump) with `content-visibility: auto` and zero horizontal scroll at 360 px (`S87-16`).
- Named primary CTA: Open / Comment / Mute per row.
- Empty state: shows concise message when no feed events match.
- Error / loading: failed writes log and drop without interrupting live turns.
- Offline/error behavior: local JSONL reads work offline; judge failure still returns capped output.
- Accessibility: semantic tab/list roles and button labels.
- i18n: English labels matching phone shell.

## Open items

- 🔲 S87-11: producers in `control.ts`, `bot-threads.ts`, `approvals.ts`, routines, media
- 🔲 S87-12: `feed-read.ts` + `feed-digest.ts`
- 🔲 S87-13: visibility filter + trust marks
- 🔲 S87-14: comments as turns + quick actions
- 🔲 S87-15: post budget, mute, retention
- 🔲 S87-16: phone tab + row rendering
- 🔲 S87-A2: ADB feed tab scroll and row tap on a device
- 🔲 S87-A4: ADB failed feed write during a live turn

## Smoke scenario

1. _Given_ Iris host and phone UI are running
2. _When_ a code, bot, routine, media, or approval event completes
3. _Then_ one compact line appears newest-first in the Feed tab without blocking the turn.

## Container map

| Layer | Path |
|---|---|
| Log & policy | `packages/host/src/feed/` |
| Producers | `packages/host/src/control.ts`, `bot-threads.ts`, `approvals.ts` |
| View | `apps/phone/www/feed-tab.js`, `feed-row.js`, `index.html`, `boot.js`, `sw.js` |
| Tests | `packages/host/src/feed/*.test.ts`, `apps/phone/src/feed-tab.test.ts` |
| Wiring | `boot.js` + `sw.js` |

## Tests

- Automated: yes — `feed-log.test.ts` (plus row tests added in `S87-11`..`S87-16`).
- Coverage: schema, dedup, non-throwing writes, caps, trust marks, comments, noise budget, retention, and UI render.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `pnpm typecheck && pnpm --filter @iris/host test && pnpm --filter @iris/phone test`

## Definition of Done

Every `S87-10`..`S87-16` row passes its tests and commits cleanly on `sprint/88-feed`.

## Notes

- Retention defaults (`S87-H2`): 90 days / 200,000 items.
- Read/post/notify caps: 40 lines / 2,500 chars read, 12/hr and 60/day post, 6/hr notify.
