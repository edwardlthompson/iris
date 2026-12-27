# Android background link and onboarding

## Acceptance criteria

1. With the app in the background, a turn that finishes on the host posts a notification (`message turn_complete foreground=false`, then `notify … enabled=true`).
2. After a failed rung or a network change, the service moves to the next rung and reconnects without an app restart.
3. A changed tunnel address in the host's `paired` message reaches the phone on its next connect, and the bundled `pair-code.json` is never used as live.
4. Returning from the background keeps the screen and the composer draft, and does not reopen onboarding.
5. The native service runs as a `remoteMessaging` foreground service on Android 15 and later, which the six-hour `dataSync` limit does not apply to, and as `dataSync` below that (Sprint 24, row 12).
6. A cold open reconnects to the rung that paired last, not the top of the remote order, and a return checks the native service without restarting a live one (Sprint 24, row 12).
7. The ongoing link notification offers **Disconnect**; tapping it stops the native socket and clears pairing on next open (same end state as ⋯ → Disconnect).
8. After reboot or APK update, `LinkBootReceiver` restarts the link when pairing prefs are still saved; Disconnect clears those prefs so boot stays quiet.
9. On API 29–34, a `dataSync` six-hour `onTimeout` schedules a one-minute rearm from saved prefs instead of staying down until the next manual open.
10. Onboarding **Stay connected** copy treats battery Unrestricted as required for overnight reliability.

## Smoke scenario

1. _Given_ the phone is paired and the link is up on a rung
2. _When_ the app goes to the background and a test prompt finishes on the host
3. _Then_ a notification is posted, and returning to the app keeps the screen, the draft and the onboarding state

## Container map

- `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java`: the foreground service and its socket.
- `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java`: the bridge to the web view (rungs, `openUrl`, `listen`).
- `apps/phone/www/native-link.js`: the paired rung list, rung order, and `ensureNativeLink` (checks the service on return and starts it only when it is not running).
- `apps/phone/www/rung-walk.js`: `walkFromLastGood`, the rung order that starts at the rung that paired last.
- `apps/phone/www/boot.js`: `resumeWalk`, the quiet reconnect on return.
- `apps/phone/www/onboarding.js` and `onboarding-state.js`: the sheet and its rules.

## Fallback validation

- Repo gate (from the repo root): `bash scripts/validate-bootstrap.sh --agent`
- Device check: steps 1 to 6 of "Device validation (manual)" below, on a phone with the app installed.

## What it does

- `IrisLinkService` (Android foreground service) holds its own socket to the host while the app is in the background, so turn-finished notifications still arrive.
- It tries the host rungs in order (tunnel, LAN, adb loopback), rotates on failure, backs off after a full cycle, reconnects on network change, and sends a ping every 20 s.
- The ongoing “Host connection” notice includes a **Disconnect** action; `LinkBootReceiver` restarts from saved prefs after `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED`.
- It reconnects only when its configuration changes; a start with the same configuration leaves a live socket alone.
- A watchdog alarm (`LinkWatchdogReceiver`) is set every 10 minutes while paired, and cancelled on Disconnect. When the service is not running it restarts the link from saved pairing. It re-arms before it starts, so one refused start does not end the chain. Device-tested on 2026-12-13: the link stayed up through 11 minutes of screen-off on both test phones, and the phone's watchdog fired and re-armed during the sleep (inferred from the alarm schedule). The isolated restart path is not tested (board row 72).
- The host sends its current rungs with `paired`. The phone and the service save them, so a changed tunnel URL (a quick tunnel changes on every cloudflared restart) reaches the phone the next time it connects on any rung.
- The Android bundle's `pair-code.json` is never read as live: it is a build-time snapshot and can hold a dead tunnel URL.
- `onboarding.js` asks for notification permission and the battery "Unrestricted" exemption after the first pairing, and from Settings → Permissions.
- Resumes from the background reconnect quietly (`resumeWalk` in `boot.js`): no repaint, no onboarding, and host preferences still apply.

## Tests

Automated: yes (run from the repo root):

```powershell
pnpm --filter ./apps/phone exec vitest run

```

Covers `onboarding-state.js` (permission rules, Settings override, refusal hint), `single-flight.js` (one reconnect walk at a time), `list-sort.js`, and `native-link.js` (paired rung list, rung order).

Native Java: the pure parts run on the JVM with `./gradlew testDebugUnitTest` (JDK 21, from `apps/phone/android`): `IrisLinkServiceTest.java` (the foreground type by Android version, and the start rung) and `ControlCryptoTest.java`. `IrisLinkService` and `IrisLinkPlugin` call Android and OkHttp APIs, so their behaviour is checked on a device with the steps below.

Sprint 24 additions: `rung-walk.test.ts` (the walk starts at the last good rung), `resume-link.test.ts` (the return check and the walk wiring in `boot.js`), and `foreground-link.test.ts` (the manifest type, the Java wiring, and the saved last good rung).

## Device validation (manual)

1. Pair the phone, allow notifications and "Unrestricted" in onboarding.
2. Confirm the service runs and paired on the expected rung:

   ```powershell
   adb -s <serial> logcat -d -s IrisLink:*
   ```

   Expect `paired on <url>`. A dropped rung logs `link down on <url>; trying next rung`.
3. Press Home, then send a test prompt through the host. Expect `message turn_complete foreground=false` and `notify … enabled=true`, and a notification posted.
4. Return to the app: the screen and the composer draft must stay as they were.
5. Dismiss onboarding by any route and return to the app: the sheet must not reopen.
6. Cellular: turn Wi-Fi off (`adb -s <serial> shell svc wifi disable`) on a phone with a SIM. Expect `link down` on the LAN rungs, then `paired on wss://…` within about 30 s. Turn Wi-Fi back on with `svc wifi enable`.

   Verified 28 Nov 2026 on a T-Mobile device: the tunnel rung paired about 15 s after Wi-Fi went off.

## Reconnect diagnosis (Sprint 24, row 11)

Measured on 30 Nov 2026, on an Android 17 (SDK 37) phone running the build from before Sprint 24. Sources: `adb logcat -d -v time` (tags `IrisLink` and `Capacitor`), `dumpsys activity services com.edwardlthompson.iris`, and a read-only watcher on the WebView's DevTools socket that logs the page's WebSocket created, closed and frame events.

| Case | Result |
|---|---|
| Warm return: 10 minutes in the background with the screen on, then reopened | The same service instance throughout (`lastStartId=1` in all three dumps, with the same createTime). No `IrisLink` line in the 11 minutes the log covers. No page socket created or closed. The page sent and received nothing for 544 seconds, from about 21:57 to 22:06, and resumed on return. That fits a paused WebView, but the watcher reads the socket, not the renderer, so the freeze itself is not measured. |
| Cold page open with a live service: the activity finished with Back, then the app reopened (the service keeps the process alive) | The page's socket went from a Tailscale rung, to the tunnel, to the LAN in about 12 seconds (below). The native service did not restart: its instance was the same, and its `lastStartId` went from 1 to 2 on the page's `start` call. It logged no link change. |
Cold open, in order, counted from the reopen:

1. Tailscale rung (the first rung of the remote order): closed after the 8-second connect timeout. Its creation came before the watcher attached, so this step is inferred from the timing.
2. Tunnel rung: connected at +8.4 s. The host's `challenge` arrived and the page paired.
3. Upgrade from the tunnel: the Tailscale rung again (closed after 2.5 s), then the LAN rung (connected at +11.9 s). The tunnel socket closed at +12.0 s.

Cause: `walkRungs` walks the remote order (Tailscale, tunnel, LAN) from the top on every cold open. It does not start at the rung that paired last, which was the LAN rung. This phone cannot reach the Tailscale rung, so each open pays that timeout first, then the tunnel upgrade. This is the reconnect seen on each open.

Ruled out: the six-hour limit (the service was about 2 hours old and `onTimeout` never ran); a native socket drop in the background (no link lines, same instance); a page reload on a warm return (no boot replay).

Not checked: screen off. The phone has a PIN, so locking it needs the owner's unlock. A cold start after the process was killed was not run.

The fix is row 12. Its check was the same cold-open capture on the new build: one LAN socket, with no Tailscale attempt and no tunnel detour (see Foreground type and resume, below).

## Foreground type and resume (Sprint 24, row 12)

Measured on 30 Nov 2026 on the Android 17 (SDK 37) phone, with the Sprint 24 build (installed at about 22:13:30). Sources: the page's socket watcher, `logcat -d -v time`, `dumpsys activity services`, and the `IrisLink.status` replies in the log.

| Check | Result |
|---|---|
| Foreground type | `types=0x00000200` (`remoteMessaging`) in all three service dumps of the 10-minute background run. The build before Sprint 24 reported `types=0x00000001` (`dataSync`) in the warm-return run. |
| Cold open at 22:16 (the app started at 22:16:48.834) | The page's first socket was the LAN rung, created 57 ms after the watcher attached. The watcher saw no other page socket in its run. The service's `start` call came at 22:16:48.962, with the same URLs and token. The log shows no link line from 22:16:43 to 22:17:36, so the live socket was not dropped or paired again. |
| Return after the 10-minute background run | One `IrisLink.status` call at 22:28:10, and no `start` call. The service's createTime and `lastStartId=3` match the before, background and after dumps, so it is the same instance. |
| The rung each side is on | At the reopen the service's status reported the tunnel rung, connected. The page was on the LAN rung. Each side keeps its own last good rung (the service in its preferences, the page in its saved `iris.ws`), so they can differ. Both stayed connected. |
The service was created at about 22:14:07, when the Sprint 24 build first ran. It had no saved rung, so it began at the top of its list, as designed. Its pairing log falls before the capture started, so the logs do not show the rung it paired on first. `lastStartId=3` counts its starts: the first at creation, then 22:15:06 and 22:16:48. Those two later starts left the live socket alone.

Not run: a six-hour wait, so the six-hour limit is not measured here. The type change rests on the platform rule for `dataSync` and on the reported type. Also not run: a cold start after the process was killed.

## Background check (Sprint 24, row 14)

The 10-minute background run on the Sprint 24 build: the screen on, the app left with Home at about 22:18, reopened at 22:28:10.

| Check | Result |
|---|---|
| Log coverage | The `logcat` buffer was cleared at about 22:18:02 and read at about 22:29, so it covers the whole background period. |
| Native link | No `IrisLink` line in the window: no `link down`, no `paired on`, no restart. The service instance was the same throughout. The status at the reopen reported connected. |
| Page socket | No socket was created or closed. The page's traffic stopped at 22:19:04, about a minute after Home (84 sent and 85 received from 22:18:08 on). Nothing was sent or received for 9 minutes 7 seconds, until the reopen. The page then sent three frames within a millisecond. The watcher reads the socket, not the renderer: the silence and the burst at resume fit a paused WebView, but the freeze itself is not measured. |
| Screen | `mHoldScreenWindow` names the Iris window in front, is `null` after Home, and names the Iris window again after the reopen. |
Not run: the 30-second timeout test (see `keep-awake.md`), which needs the owner's OK to change the screen timeout and the stay-on setting. Not run: the sleep check after the app is left, and the screen-off case, since the phone has a PIN and only its owner can unlock it.

Repeat: steps 3 and 4 of "Device validation (manual)", then leave the app in the background for 10 minutes. Compare `adb -s <serial> shell dumpsys activity services com.edwardlthompson.iris` before and after, and check `adb -s <serial> logcat -d -v time` for `IrisLink` lines.

## Shade Disconnect button removed (Dec 2026)

The ongoing link notification had a one-tap Disconnect action. One tap cleared the native pairing and the saved token, so the phone forgot the PC and needed a new six-digit code. The action is gone. A Disconnect left on an older notification now does nothing and keeps the pairing (`IrisLinkService.onStartCommand`). Unpairing happens only from the app's own Unpair control, which calls `stopNativeLink()` (`foreground-link.test.ts`).

## Remote access (Cloudflare tunnel)

Remote access is off by default. The Settings row "Remote access" turns on a Cloudflare quick tunnel on the computer, and the tunnel's address goes to a secret gist, sealed with the device token. Sprint 26 replaced Tailscale with this route. The feature is described in [remote-access.md](remote-access.md).

The onboarding step "Reach your computer away from home" shows the route the phone is using now:

- **Tunnel**: the socket is on a `wss://` address, and the phone works from anywhere. The address changes when cloudflared restarts, and the phone finds the new one through the gist.
- **Home Wi-Fi only**: the socket is on a LAN address. The step says to turn on Remote access in Settings.
- **Checking**: not connected yet.

The Android service reads the gist itself, because the WebView is paused in the background (`RemoteAddress.java`). It reads once per full cycle of the rungs, then waits 30 s, then 1 min, then 2 min while nothing new arrives.

Manual check (row 25, not run yet): with cloudflared installed and Remote access on, the step shows the tunnel route. Turn Wi-Fi off (`adb -s <serial> shell svc wifi disable`) and the link must come back on the tunnel address. The time is not measured yet. Turn Wi-Fi back on with `svc wifi enable`.

## Voice input (dictation)

The microphone button in the composer dictates into the message box. It uses no account:

- **Android app:** `IrisLinkPlugin.listen` runs Android's speech recognizer (the phone's own speech service). Partial words stream into the box while you speak. The first tap asks for the microphone permission. Tap again to stop.
- **Other browsers:** the Web Speech API, when the browser has it. Otherwise the button is hidden.

`voice.js` holds the session, `voice-ui.js` the button. `joinDictation` is unit-tested. The Java side needs a device, so it is checked by hand: tap the mic, allow the microphone, say a sentence, and check that the words appear in the box.
