# Feature: Phone alerts for waiting and finished CI (GAP-09)

> Gap list row GAP-09 (top 9). Waiting-on-you alerts already exist on Android for approvals, questions and "needs you". The gap was a CI-finished alert, and that is what this adds.

## Acceptance criteria

- ✅ A watched branch's finished CI run raises one `ci_finished` message to the phones (`git-events-alerts.test.ts`)
- ✅ The Android app shows one line: the branch and the result, passed, failed or finished. It carries no log text (code in `IrisLinkService.java`; the debug build compiles, 2027-01-01)
- ✅ Waiting-on-you alerts were already present and are unchanged: Android raises them for `tool_approval` and `needs_you`
- 🔲 The device check is not done (FU-05): it needs a host restart and an APK install, both with the owner's yes
- ✅ The PWA shows the same CI line (`apps/phone/www/ci-alert.js`; test `apps/phone/src/ci-alert.test.ts`)
- ✅ Snooze and mute hold back CI alerts, as schedules do (`packages/host/src/alert-gate.ts`; test `packages/host/src/alert-gate.test.ts`)

## Smoke scenario

1. _Given_ a tracked branch has a CI run in progress, and the Android app is paired
2. _When_ the run finishes
3. _Then_ the phone shows "Iris · CI passed on <branch>" with the run title (device check pending)

## Container map

| Layer | Path |
|-------|------|
| Alert emitter | `packages/host/src/triggers/ci-alerts.ts` |
| Poll that raises it | `packages/host/src/triggers/git-events-poll.ts` (`alert` dependency) |
| Broadcast to phones | `packages/host/src/control.ts` |
| Snooze and mute gate | `packages/host/src/alert-gate.ts` (read by `control.ts`) |
| PWA CI line | `apps/phone/www/ci-alert.js` (used by `apps/phone/www/boot.js`) |
| Android handler | `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java` (`ci_finished`) |

## Tests

- Automated: yes — `packages/host/src/triggers/git-events-alerts.test.ts`, `packages/host/src/alert-gate.test.ts`, `apps/phone/src/ci-alert.test.ts`

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --scope auto`

## Critique

| Issue | Resolution |
|-------|------------|
| The gap list said waiting replies had no alert | Wrong for approvals and questions, which already alert. The gap is CI-finished only; corrected in `docs/GAP_LIST.md` |
| A CI log could reach the lock screen | Only the branch, the result and the run title are sent |
| A throwing listener could stop the state being saved | The poller saves state before it alerts, and a listener error is caught |
