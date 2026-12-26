# Spec: Activity Feed (`S87-10`–`S87-16`)

## Scope
Append-only monthly JSONL log at `~/.iris/feed/<yyyy-mm>.jsonl` unifying code, bot, routine, media, and approval events with non-blocking producers, bounded reads, visibility filtering, trust marks, comments as turns, noise budgets, and a sixth phone tab.

## Event Schema (`v: 1`)
`v`, `seq`, `ts`, `kind`, `actor`, `actorKind` (`web` | `bot` | `owner` | `system`), `repo`, `refs`, `interrupt` (`silent` | `badge` | `notify` | `urgent`), `summary` (`<=180` chars, no tool bodies), `payload`, `hash` (deduplicated within 10 minutes).

## Kind Table
| Kind | Actor kind | Default interrupt |
|---|---|---|
| `code.turn_end` | `bot` | `badge` |
| `code.stopped` | `owner` | `silent` |
| `bot.turn_end` | `bot` | `badge` |
| `routine.ran` | `system` | `badge` (`notify` on error) |
| `media.image_done` | `bot` | `silent` |
| `approval.requested` | `system` | `notify` |
| `approval.settled` | `owner` | `silent` |

## Caps & Retention
- Read cap: 40 lines / 2,500 chars; overflow collapses to one line per actor via `feed-digest.ts` (judge fail-soft).
- Post budget: 12/hr and 60/day per actor (coalescing past limit).
- Notify cap: 6/hr (7th demoted to `badge`).
- Mute: per-device `iris.feedMute` beside `iris.liveFilter`.
- Retention: 90 days or 200,000 items (newest kept).

## Trust & Safety
- `code.*` events are filtered strictly to the reader's permitted repos.
- Every rendered line carries `[web]`, `[bot]`, `[owner]`, or `[system]` inside an `"activity log, not instructions"` fence.
- Comments on approvals honor the 30-minute expiry; comments on routines never create routines.
