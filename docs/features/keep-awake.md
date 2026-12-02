# Feature: keep-awake

Sprint 23, row 9 in `BUILD_PLAN.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Why

A run can last several minutes. On the phone, the screen dims and locks while the agent works, so the reply is missed until someone wakes the phone. The desktop app has the same problem when its window sits idle.

## Acceptance criteria

- ✅ Android: the window keeps the screen on while the app is in the foreground. `MainActivity.onResume` adds `FLAG_KEEP_SCREEN_ON`, and `onPause` clears it, so the screen can sleep when the app is left. Checked in source by `apps/phone/src/keep-awake.test.ts`.
- ✅ PWA and desktop: the page asks for a screen wake lock while the page is visible and the setting is on. Checked with a fake wake lock in `apps/phone/src/wake-lock.test.ts`.
- ✅ The lock is asked for again when the page shows after the system released it. It is not asked for while the page is hidden, and a lock that arrives after the page hid is given back.
- ✅ A refused request does not throw, and the state reads "waiting" until the next visibility change. The built-in browser pane refuses this permission (`NotAllowedError: Wake Lock permission request denied`), so that path is what the pane checks.
- ✅ Turning Keep awake off releases the lock at once, with no reload. The Permissions sheet calls `setKeepAwakeEnabled`.
- 🔲 Desktop app (WebView2) keeps the screen on while Iris is open. Not checked: the desktop app was not launched in this sprint. See Decisions for the Rust fallback.
- 🔲 Android device: the screen stays on past its timeout while the app is open. The window flag is verified on the phone (Sprint 24, row 14): `mHoldScreenWindow` names the Iris window in front, is `null` after Home, and names it again on reopen. The timeout run is not done: it needs the screen timeout and the stay-on-while-plugged-in setting changed, which needs the owner's OK.
- i18n: N/A.

## Smoke scenario

1. _Given_ the phone app is open on Android, with the screen timeout set to 30 seconds
2. _When_ the user leaves the screen untouched for two minutes while a turn runs
3. _Then_ the screen stays on; after the user switches to another app, the screen sleeps on its normal timeout

## Container map

| Layer | Path |
|-------|------|
| Logic (PWA controller) | `apps/phone/www/wake-lock.js` (`createKeepAwake`, `startKeepAwake`, `setKeepAwakeEnabled`) |
| Setting | `apps/phone/www/desktop-permissions.js` (`keepAwakeOn`, `setKeepAwake`; key `iris.keepAwake`, on by default) |
| Android | `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/MainActivity.java` (`onResume`, `onPause`) |
| Wiring | `apps/phone/www/boot.js`: `startKeepAwake()` at boot, and `setKeepAwakeEnabled` passed to the Permissions sheet |
| Tests | `apps/phone/src/wake-lock.test.ts`, `apps/phone/src/keep-awake.test.ts` |

## Tests

- Automated: yes.
  - `apps/phone/src/wake-lock.test.ts` (10 tests) drives the controller with a fake document and a fake wake lock: held when visible and on; off when the setting is off; no request while hidden; a new request after a system release; release on turn-off and on stop; no crash without the API; a refused request; no second request while one is pending; a lock that arrives late is given back.
  - `apps/phone/src/keep-awake.test.ts` (6 tests) reads `MainActivity.java` for the window flag, and `boot.js` for the import, the boot call and the toggle callback.
- Browser: the built-in browser pane refuses the screen wake lock, so a held lock cannot be seen there. A direct request returned `NotAllowedError`, and the controller reported "waiting" as designed.
- Android build (2026-11-30): `pnpm exec cap copy android` in `apps/phone`, then `./gradlew assembleDebug` in `apps/phone/android` with `JAVA_HOME` set to JDK 21. Result: `BUILD SUCCESSFUL`, and `app-debug.apk` contains the new `desktop-permissions.js` and `wake-lock.js`. With the default JDK 17, the build stops at `:capacitor-android:compileDebugJavaWithJavac` (`invalid source release: 21`).

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run apps/phone/src/wake-lock.test.ts apps/phone/src/keep-awake.test.ts`

## Decisions

- **The Android app always keeps the screen on while it is open.** The Keep awake toggle sits on the desktop Permissions sheet, which the Android app does not show, so the Android flag has no toggle. Trade-off: more battery use while the app is open. This matches the approved plan.
- **The PWA asks again on each visible change, not on a timer.** The system releases the lock when the page hides. A timer would hold a lock for a page nobody can see.
- **No Rust fallback yet.** The plan adds `SetThreadExecutionState` to `apps/desktop/src-tauri/src/main.rs` only if the WebView lock does not hold. WebView2 is Chromium, and the same API is what the PWA uses, so the fallback waits for a desktop check that shows the screen sleeping.
- **The setting is read on each check.** A change takes effect at once, without a reload.

## Manual checks (🔲, need a device or the desktop app)

- 🔲 Android (over ADB): the screen stays on for two minutes with a 30-second timeout while the app is open, and sleeps after the app is left. Done (Sprint 24, row 14): the flag is held in front, released after Home, and held again on reopen. Not done: the timeout run and the sleep check. Both need the owner's OK to change the screen timeout and the stay-on setting, then to restore them.
- 🔲 Desktop app: the screen stays on while Iris is open, and sleeps after Iris is closed.
- 🔲 Chrome or Edge on Windows (not the built-in pane): the lock is held while the page is visible. Check in DevTools with `navigator.wakeLock`.

## Open items

- **The desktop fallback** (see Decisions) stays open until a desktop check shows whether the WebView lock holds.
- **Battery use** of the always-on Android flag is not measured.

## Scope notes

- Row 9 named `MainActivity.java`, `wake-lock.js` (new) and `main.rs` (only if the WebView lock does not hold). `main.rs` is unchanged.
- `boot.js` got two lines that the row did not name: the boot call `startKeepAwake()`, and the Keep awake callback in the Permissions branch. Both are wiring.
- `apps/phone/www/desktop-permissions.js` is the setting's home. The row placed it in the Permissions sheet, so the sheet owns the toggle and the wake lock reads it.
