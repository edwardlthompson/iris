# Release celebration

Sprint 28, rows 33 and 34. When a release from a repo Iris has been locked to finishes, the phone shows confetti and plays a cheer, once per tag. A failed release is reported, never celebrated.

## Acceptance criteria

- ✅ A release is finished only when it is published, every asset is `uploaded`, and the newest run for its tag (if one exists) succeeded. Test: `packages/host/src/release-state.test.ts` (9 tests, on the recorded fixture)
- ✅ A failed run is reported as failed and is never celebrated. Test: "reports a failed run as failed, and does not celebrate it" (`packages/host/src/release-watch.test.ts`)
- ✅ Releases already there when a repo is first seen stay quiet, and each repo and tag is sent at most once. Tests: "seeds a repo on its first pass", "celebrates a release that finishes after the seed, once"
- ✅ The watch asks GitHub with ETags, sends the token only to api.github.com, and uses User-Agent `iris-host`. Tests: "sends the token only to api.github.com", "asks for changes with the ETag it last saw"
- ✅ Polling: every minute while a release is in progress, every fifteen minutes otherwise, every thirty minutes without a gh login; thirty-minute backoff when GitHub refuses. Tests: `nextPollDelayMs` (3), "backs off for half an hour when GitHub refuses"
- ✅ An event waits while a turn runs in its repo, is held until a phone is paired, and at most five are kept. Test: `packages/host/src/release-delivery.test.ts` (5 tests)
- ✅ The release event is a strict protocol schema: GitHub https links only, owner/name repos. Test: `packages/protocol/src/release.test.ts` (5 tests)
- ✅ The watch is off until the owner switches it on in Settings (Release watch row). The choice is kept in `release-watch.json` under the Iris home. Code: `packages/host/src/release-watch-switch.ts`, `packages/host/src/runtime.ts`
- 🔲 Live check against GitHub (needs the owner's OK): the asset `state` values and run fields match what GitHub returns. The fixture is modelled on the documented shapes, not recorded.
- ✅ Row 34: confetti and the cheer on the phone, in-app only, once per tag, played on the next foreground when the app was in the background. Tests: `apps/phone/src/celebrate.test.ts` (15 tests), `apps/phone/src/sw-assets.test.ts`

## Smoke scenario

1. _Given_ the watch is on, a repo Iris is locked to has a release still uploading, and its run is in progress
2. _When_ the release finishes, its files are uploaded and the run passes
3. _Then_ one `release` event for that tag reaches a paired phone, and the next pass sends nothing more
4. _Given_ a turn is running in that repo when the release finishes
5. _Then_ the event is held, and it is sent when that turn ends
6. _Given_ the release's run failed
7. _Then_ the event says `failed`, and the phone shows no celebration

## Container map

| Layer | Path |
|-------|------|
| Event schema (protocol) | `packages/protocol/src/release.ts` |
| Outcome of one release (pure) | `packages/host/src/release-state.ts` |
| GitHub remote parse (pure) | `packages/host/src/github-remote.ts` |
| Poll, ETag, seeding and the 24-hour limit (I/O injected, so tests use recorded responses) | `packages/host/src/release-watch.ts` |
| Undelivered queue and turn gate (pure) | `packages/host/src/release-delivery.ts` |
| Seen-store file | `packages/host/src/release-seen.ts` |
| Per-repo turn count | `packages/host/src/repo-turns.ts` |
| Repos Iris has been locked to | `packages/host/src/recent-repos.ts`, written by `workspace-lock.ts` |
| Real fetch, gh token, git remote, timer (composition) | `packages/host/src/release-runtime.ts` |
| Wiring: turn start and end, pairing hook, outbox | `packages/host/src/control.ts`, `packages/host/src/runtime.ts` |
| Phone: confetti and cheer (row 34) | `apps/phone/www/celebrate.js` (effects), `apps/phone/www/celebrate-logic.js` (pure); wired from `apps/phone/www/boot.js` |

## Tests

- Automated: yes. `pnpm exec vitest run packages/protocol/src/release.test.ts packages/host/src/release-state.test.ts packages/host/src/release-watch.test.ts packages/host/src/release-delivery.test.ts packages/host/src/release-seen.test.ts packages/host/src/repo-turns.test.ts packages/host/src/recent-repos.test.ts packages/host/src/github-remote.test.ts`
- Not unit-tested: `release-runtime.ts` (real network, `gh`, and git). It is thin composition and runs only once the owner turns the watch on.
- Recorded responses: `packages/host/test/fixtures/github-release-responses.json`. Its `_source` field says it is modelled on the documented shapes.
- Phone (row 34): `pnpm exec vitest run apps/phone/src/celebrate.test.ts apps/phone/src/sw-assets.test.ts`. The logic and the page parts are tested. The confetti and the sound are not tested in a browser; they are checked on a phone.

## Fallback validation

- Tests: the command above, then `pnpm typecheck`, `pnpm lint`
- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Decisions

- **Quiet on first sight.** Releases that were already finished when a repo was first seen are recorded and never celebrated. A release still in progress at that moment is watched, so its finish is celebrated.
- **The seen file is never pruned.** A release that is among the newest twenty listed must not be celebrated again after a year, so nothing is forgotten.
- **The turn gate is per repo.** A turn in one repo does not hold another repo's release.
- **Off by default.** The watch calls GitHub, so it starts only when the owner switches it on in Settings. The `IRIS_RELEASE_WATCH` variable no longer decides it (row 52).
- **The token stays on the PC.** It is the gh login, read with `gh auth token`, sent only to `api.github.com`, and never reaches the phone.
- **A run that was cancelled is recorded silently.** A release is shown only when it finished or failed.
- **Only `uploaded` finishes an asset.** Any other state keeps the release pending.
- **A release is watched for a day.** Beyond that it is left alone, so a forgotten draft does not poll forever.
- **At most five events wait.** The oldest is dropped first. Nothing is replayed once a phone has taken it.
- **Reduced motion.** The confetti is skipped when the system asks for less motion. The feed line still shows.
- **The cheer may need a tap.** A browser can hold audio until the screen is touched. Then the feed says "Tap the screen to hear the cheer." once, and the confetti still plays.

## Open items

- The live GitHub check needs the owner's OK. Until then the asset states and run fields are unverified.
- The watch covers the repos listed in `recent-repos.json`, the ten most recently locked. A repo never locked on this PC is not watched.
- The confetti and the cheer have not been seen on a phone. That waits for the APK install.
