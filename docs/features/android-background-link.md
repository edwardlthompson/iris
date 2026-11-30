# Android background link and onboarding

## Acceptance criteria

1. With the app in the background, a turn that finishes on the host posts a notification (`message turn_complete foreground=false`, then `notify … enabled=true`).
2. After a failed rung or a network change, the service moves to the next rung and reconnects without an app restart.
3. A changed tunnel address in the host's `paired` message reaches the phone on its next connect, and the bundled `pair-code.json` is never used as live.
4. Returning from the background keeps the screen and the composer draft, and does not reopen onboarding.

## Smoke scenario

1. _Given_ the phone is paired and the link is up on a rung
2. _When_ the app goes to the background and a test prompt finishes on the host
3. _Then_ a notification is posted, and returning to the app keeps the screen, the draft and the onboarding state

## Container map

- `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkService.java`: the foreground service and its socket.
- `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/IrisLinkPlugin.java`: the bridge to the web view (rungs, `openUrl`, `listen`).
- `apps/phone/www/native-link.js`: the paired rung list and rung order.
- `apps/phone/www/boot.js`: `resumeWalk`, the quiet reconnect on return.
- `apps/phone/www/onboarding.js` and `onboarding-state.js`: the sheet and its rules.

## Fallback validation

- Repo gate (from the repo root): `bash scripts/validate-bootstrap.sh --agent`
- Device check: steps 1 to 6 of "Device validation (manual)" below, on a phone with the app installed.

## What it does

- `IrisLinkService` (Android foreground service) holds its own socket to the host while the app is in the background, so turn-finished notifications still arrive.
- It tries the host rungs in order (tunnel, LAN, adb loopback), rotates on failure, backs off after a full cycle, reconnects on network change, and sends a ping every 20 s.
- It reconnects only when its configuration changes; a start with the same configuration leaves a live socket alone.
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

Justification for the native Java: `IrisLinkService` and `IrisLinkPlugin` call Android and OkHttp APIs that need a device or an instrumented build. There is no JVM unit-test target in `apps/phone/android`, so they are validated on a device with the steps below.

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

## Remote access (Tailscale)

The onboarding sheet has a "Reach your computer away from home" step. It shows the route the phone is using now:

- **On (Tailscale)**: the socket is on a 100.x address. Works anywhere.
- **Temporary tunnel address**: works anywhere, but the address can change when the computer restarts. The sheet offers Tailscale.
- **Home Wi-Fi only**: the socket is on a LAN address.
- **Checking**: not connected yet. The sheet refreshes every 3 s until the route is known.

The steps link to the Play Store page for Tailscale (`com.tailscale.ipn`) and to tailscale.com/download. `IrisLinkPlugin.openUrl` only opens https pages on those two hosts.

Manual check: with the Tailscale app signed in on the phone and computer, the sheet shows "On". Turn Wi-Fi off (`adb -s <serial> shell svc wifi disable`) and the link must come back on the 100.x address.

## Voice input (dictation)

The microphone button in the composer dictates into the message box. It uses no account:

- **Android app:** `IrisLinkPlugin.listen` runs Android's speech recognizer (the phone's own speech service). Partial words stream into the box while you speak. The first tap asks for the microphone permission. Tap again to stop.
- **Other browsers:** the Web Speech API, when the browser has it. Otherwise the button is hidden.

`voice.js` holds the session, `voice-ui.js` the button. `joinDictation` is unit-tested. The Java side needs a device, so it is checked by hand: tap the mic, allow the microphone, say a sentence, and check that the words appear in the box.
