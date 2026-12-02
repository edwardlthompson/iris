# Feature: android-haptics

Sprint 24, rows 13 and 14 in `BUILD_PLAN.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Why

The phone gives no tactile cue when a prompt goes out, when a turn finishes, when the agent waits for an answer, or when a run is stopped. The screen is the only signal, and it is easy to miss with the phone face down or in a pocket.

## Acceptance criteria

- ✅ Each app event plays one haptic: send, turn finished (`done`), needs an answer (`attention`), error, and stop. The mapping lives in `apps/phone/www/haptics.js` and is checked by `apps/phone/src/haptics.test.ts`.
- ✅ Events with no haptic (chat, status, paired, and any unknown name) play nothing.
- ✅ Outside the Android app (the desktop app and the browser) nothing is played and nothing throws.
- ✅ A failed haptic call returns false and does not break the page.
- ✅ Native mapping: each kind maps to a system feedback constant, with a fallback below Android 11 (`CONFIRM`, `REJECT`) and Android 14 (`SEGMENT_TICK`). Checked by `HapticKindsTest.java`.
- ✅ Device: each kind reaches the vibrator on the phone (row 14). Checked with `dumpsys vibrator_manager` on an Android 17 phone: one vibration per kind from the app, with the constants in "Device evidence".
- 🔲 Device: the haptics respect the system's touch-feedback setting (turn it off in the phone's settings and check that nothing plays). Needs the user's OK before changing a system setting.
- i18n: N/A (no text).

## Smoke scenario

1. _Given_ the Android app is open and paired with a host
2. _When_ the device check calls the haptic for each kind through the page's plugin bridge (no prompt is sent)
3. _Then_ `dumpsys vibrator_manager` lists one vibration per kind, and the page logs no errors

## Device evidence

Checked on 30 Nov 2026 on an Android 17 (SDK 37) phone, with the system's touch feedback on (`haptic_feedback_enabled` = 1) and the vibrator on. The page called `IrisLink.haptic` once per kind, through its plugin bridge, with no prompt sent. `dumpsys vibrator_manager` then listed one vibration per call, each with the reason `performHapticFeedback(constant=N)` from `com.edwardlthompson.iris`:

| Kind | Event | Constant (value) | Played as |
|------|-------|------------------|-----------|
| `send` | prompt sent | `VIRTUAL_KEY` (1) | CLICK |
| `done` | turn finished | `CONFIRM` (16) | CLICK |
| `attention` | needs an answer | `LONG_PRESS` (0) | HEAVY_CLICK |
| `error` | error | `REJECT` (17) | DOUBLE_CLICK |
| `stop` | run stopped | `CONTEXT_CLICK` (6) | TICK |
| `select` | sheet selection (not wired yet) | `SEGMENT_TICK` (26) | TICK |

Not checked: the touch-feedback-off setting. Turning it off changes a system setting, so it needs the owner's OK.

## Container map

| Layer | Path |
|-------|------|
| Event map and player | `apps/phone/www/haptics.js` (`hapticKindFor`, `playHaptic`) |
| Kind to system constant | `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java` (`haptic`, `hapticConstant`) |
| Wiring | `apps/phone/www/boot.js`: the host message listener in `bindSocket`, `sendPrompt`, and the two stop controls (`paintQueue`, `onStop`) |
| Tests | `apps/phone/src/haptics.test.ts`, `apps/phone/android/app/src/test/java/com/edwardlthompson/iris/HapticKindsTest.java` |

## Tests

- Automated: yes.
  - `apps/phone/src/haptics.test.ts` (9 tests): the event map, unknown names, the player outside the app, a kind it does not know, a plugin failure, and the boot wiring (the message listener, the send, and both stops).
  - `HapticKindsTest.java` (7 tests): each kind at the API levels that choose a fallback, and an unknown kind.

## Fallback validation

- Why the device part is manual: the vibrator is hardware, so the check reads the system's record of vibrations on the phone.
- Command (automated): `pnpm exec vitest run apps/phone/src/haptics.test.ts`
- Command (Java, JDK 21): `./gradlew testDebugUnitTest` in `apps/phone/android`
- Device check: `adb -s <serial> shell dumpsys vibrator_manager` after the smoke scenario above.
- Repo gate: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Decisions

- **One kind per event.** `send` taps like a key, `done` confirms, `attention` is a long press so it is felt through a pocket, `error` rejects, and `stop` uses a context click.
- **`View.performHapticFeedback` on the window's decor view.** It uses the system's constants and keeps the user's touch-feedback setting in force. No new dependency.
- **One hook for host messages.** Every incoming message goes through `playHaptic(hapticKindFor(msg.type))`, so a new event needs one line in the map and nothing else.
- **Sheet selections are mapped but not wired.** `select` maps to `SEGMENT_TICK` (Android 14+, otherwise `CLOCK_TICK`). No settings-sheet control calls it yet; it needs its own wiring row.

## Open items

- Sheet selections are not wired (see Decisions).
- A haptic plays only while the page is in view. In the background the turn-finished notification is the signal; the link service posts it.
