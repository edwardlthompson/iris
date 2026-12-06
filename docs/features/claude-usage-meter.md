# Claude usage meter

Sprint 27, row 30. The Claude Code chip shows the plan's remaining session and weekly allowance. This doc covers how the reading is kept, when it is marked stale, and how the reset countdown moves.

## Acceptance criteria

- ✅ The reset times are stored as absolute times (ISO 8601), in memory and on disk, never as text. The countdown is worked out from the stored time each time the usage row is built. Tests: `packages/adapter-claude/src/oauth-usage.test.ts` ("keeps the reset times as absolute times, so the countdown moves"), `packages/host/src/claude-usage-row.test.ts` ("counts the reset down each time the row is built")
- ✅ A live reading is kept on disk with the time it was taken, and survives a restart. Tests: "returns a live reading as not stale, and keeps it on disk with its time", "keeps the last reading across a restart"
- ✅ When the live request fails, the last reading is shown marked stale, with its time. With nothing kept, the meter shows no reading. Tests: "marks the stored reading stale, with its age, when the live request fails", "keeps the last reading in memory after the minute, marked stale", "returns null when the live request fails and nothing is stored"
- ✅ The phone chip reads "stale · 2 h" in place of the numbers, and its tooltip for Claude Code reads "Run claude once to refresh the login." Test: `apps/phone/src/usage-stale.test.ts`
- ✅ No token refresh, and the credentials file is never written. Test: "asks only the usage endpoint, and leaves the credentials file as it was"
- ✅ A reading is requested at most once a minute. Test: "does not ask again within the minute it was read"
- ✅ An older cache that stored the reset as text is read, and that text is dropped rather than shown. Test: "reads an older cache that stored the reset as text, and drops that text"

## Smoke scenario

1. _Given_ Claude Code is logged in on the PC and the host is running
2. _When_ the phone opens the usage sheet, the Claude Code chip shows the session and week percentages, and the sheet shows the time left until each reset
3. _And when_ the usage request fails (the PC is offline, or the login has expired), the chip reads "stale · N min" or "stale · N h", and its tooltip says to run `claude` once to refresh the login
4. _Then_ the numbers shown are the last reading's, and the reset text moves on each later refresh

## Container map

| Layer | Path |
|-------|------|
| Stored reading, the once-a-minute live request, the stale fallback (no refresh) | `packages/adapter-claude/src/oauth-usage.ts` |
| The Claude row: countdown text, stale flag, time of the reading | `packages/host/src/claude-usage-row.ts` |
| Wiring into the usage snapshot | `packages/host/src/legs.ts` |
| Age, chip label and tooltip for a kept reading (pure) | `apps/phone/www/usage-stale.js` |
| The chip | `apps/phone/www/tools-ui.js` (`renderUsageBar`) |
| Tests | the files above, plus `packages/adapter-claude/src/adapter.test.ts` |
## Tests

- Automated: yes. `pnpm exec vitest run packages/adapter-claude packages/host/src/claude-usage-row.test.ts` and `pnpm --filter ./apps/phone exec vitest run src/usage-stale.test.ts src/sw-assets.test.ts`
- Coverage: the absolute reset times, the countdown at two read times, the live and stored readings, the stale fallback in memory and on disk, the restart, the one-minute throttle, the legacy cache, and the no-refresh rule. No test calls the live usage endpoint: `fetch` is stubbed.

## Fallback validation

- Unit: `pnpm exec vitest run packages/adapter-claude packages/host/src/claude-usage-row.test.ts`
- Phone: `pnpm --filter ./apps/phone exec vitest run src/usage-stale.test.ts`
- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Decisions

- **The countdown is computed when the row is built, not stored.** The stored value is the absolute reset time, so each build counts from the current time. Once a reset time has passed, the row reads "Full" until the next reading.
- **A failed request keeps the last reading and marks it stale.** It does not refresh the login. The tooltip tells the person to run `claude` once, which refreshes the login through Claude Code itself.
- **The age is the time since the reading was taken**, shown in minutes under an hour, in hours under two days, and in days after that.
- **The stale label is generic.** Any chip whose product is stale and has a time shows its age in place of the numbers, so the CLI meters with a kept reading show the same state. Only the Claude tooltip names Claude Code's login.

## Open items

- The age text updates when the host sends usage again, not on a timer. The chip does not tick between refreshes.

## CLI poll (2026-12-06)

Live readings prefer `claude -p "/usage" --output-format json` (same bars as the terminal; zero tokens). Absolute reset times still come from `GET /api/oauth/usage` when available. Parser: `packages/adapter-claude/src/cli-usage.ts`.
