# Feature: remote-access

Sprint 26, rows 19 to 25 in `BUILD_PLAN.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Why

By default the phone reaches the computer only on the home Wi-Fi. Sprint 19 added Tailscale as the route off the LAN, but that needs an account, Tailscale on both ends, and a VPN profile on the phone. Sprint 26 replaces it with an opt-in Cloudflare quick tunnel: no account, and no VPN profile on the phone. cloudflared connects outward, so no port is forwarded and the host never listens publicly.

## Acceptance criteria

- ✅ Off by default. The Settings row "Remote access" turns the tunnel on or off. The choice is saved in `remote-access.json` under `IRIS_HOME` (or `~/.iris`). Checked by `packages/host/src/remote-access.test.ts` and `packages/host/src/control-remote-access.test.ts`.
- ✅ The host runs `cloudflared tunnel --no-autoupdate --url http://127.0.0.1:<port>` and reads the `trycloudflare.com` address from its output. After an exit it restarts after 1 s, 2 s, 4 s and so on, up to one minute. A missing cloudflared is reported as `not_installed` and is not retried. Checked by `packages/host/src/tunnel.test.ts` and `packages/host/src/tunnel-parse.test.ts`.
- ✅ The PC stays awake while the tunnel runs: on Windows through `SetThreadExecutionState` with `ES_SYSTEM_REQUIRED`, and on macOS through `caffeinate`. The display may still sleep. Linux has no helper, so the PC is not kept awake there. Checked by `packages/host/src/keep-awake.test.ts`.
- ✅ The host publishes its sealed address to one secret gist, created with `public: false` through the user's `gh` login. Each paired device has its own file, and a removed device's file is set to null. Checked by `packages/host/src/tunnel-publish.test.ts` against a fake `gh`.
- ✅ The phone opens its file with its token and connects to the tunnel. The page does it (`apps/phone/www/tunnel-address.js`), and the Android service does it while the WebView is paused (`RemoteAddress.java`). Checked by `apps/phone/src/tunnel-address.test.ts`, `apps/phone/src/native-link.test.ts` and `RemoteAddressTest.java`.
- ✅ The page reads the gist from the GitHub API by its ID, not from the raw URL, which contains the GitHub username. Its request carries only `Accept` and `If-None-Match`. CORS was checked against `api.github.com`: `Access-Control-Allow-Origin: *`, the ETag is exposed, and `If-None-Match` is allowed in the preflight. Checked by hand with curl, and by `tunnel-address.test.ts`.
- ✅ Code pairing is refused through a tunnel. A request with `cf-ray` or `cf-connecting-ip` can pair only with a proof, never with the six-digit code. Checked by `packages/host/src/control-pair.test.ts` and `packages/host/src/control-auth.test.ts`.
- ✅ The phone's rungs are LAN, then the Cloudflare tunnel (`cf-tunnel`), then a custom tunnel (`IRIS_TUNNEL_WS`), then loopback over adb. Tailscale is no longer a rung, and a 100.64.0.0/10 address is never sent. Checked by `packages/relay-core/src/ladder.test.ts`, `packages/host/src/transport-rungs.test.ts`, `apps/phone/src/rung-order.test.ts` and `IrisLinkServiceTest.java`.
- ✅ The Settings row shows the host's state: off, starting, on, restarting, or not installed, with the host's own detail. Checked by `apps/phone/src/settings-remote.test.ts`.
- 🔲 The VPN notice shows while a VPN is the active network. The logic is tested, but on a phone it needs a VPN profile, which only the owner can turn on. Row 25.
- 🔲 Live, on a phone: over mobile data with Wi-Fi off, the phone reaches the computer through the tunnel for 30 minutes, survives a PC sleep and wake, and has no VPN profile. Row 25, which needs the owner's OK.
- i18n: N/A.

## Smoke scenario

1. _Given_ the host is running and Remote access is off, with cloudflared installed
2. _When_ the user turns Remote access on in Settings, then turns Wi-Fi off on the phone
3. _Then_ the Settings row reads "On", and the phone's link comes back on the `trycloudflare.com` address without re-pairing

## Container map

| Layer | Path |
|-------|------|
| Host tunnel | `packages/host/src/tunnel.ts`, `packages/host/src/tunnel-parse.ts` |
| Host setting and state | `packages/host/src/remote-access.ts`, `packages/host/src/control.ts` (`remote_access`), `packages/host/src/runtime.ts` |
| Host keep-awake | `packages/host/src/keep-awake.ts` |
| Host gist | `packages/host/src/tunnel-publish.ts` |
| Host pairing checks | `packages/host/src/control-auth.ts` |
| Shared address format | `packages/relay-core/src/address.ts`, `packages/relay-core/test/vectors.json` |
| Rungs | `packages/relay-core/src/ladder.ts`, `apps/phone/www/rung-order.js` |
| Phone page address | `apps/phone/www/tunnel-address.js` |
| Phone native link | `apps/phone/www/native-link.js`, `IrisLinkService.java`, `RemoteAddress.java`, `IrisLinkPlugin.java` |
| Phone Settings row and notice | `apps/phone/www/settings-sheet.js`, `apps/phone/www/onboarding-state.js`, `apps/phone/www/boot.js` (wiring) |

## Tests

- Automated: yes.
  - Host: `tunnel.test.ts`, `tunnel-parse.test.ts`, `keep-awake.test.ts`, `tunnel-publish.test.ts`, `tunnel-publish-cap.test.ts`, `remote-access.test.ts`, `control-remote-access.test.ts`, `control-auth.test.ts`, `control-pair.test.ts`, `control-keepalive.test.ts`, `devices-store.test.ts`, `transport-rungs.test.ts`.
  - Shared: `packages/relay-core/src/address.test.ts` (the vectors that the host, the page and the Android service all check) and `ladder.test.ts`.
  - Phone: `tunnel-address.test.ts`, `gist-poller-reset.test.ts`, `keepalive.test.ts`, `persist-storage.test.ts`, `native-link.test.ts`, `remote-access.test.ts`, `settings-remote.test.ts`, `rung-order.test.ts`, `sw-assets.test.ts`.
  - Android (JVM): `RemoteAddressTest.java`, `IrisLinkServiceTest.java`, `ControlCryptoTest.java`.
- The Android VPN check (`IrisLinkPlugin.vpn`) is a platform call with no JVM test. It is checked on the device in row 25.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Focused run: `pnpm exec vitest run apps/phone/src/tunnel-address.test.ts apps/phone/src/native-link.test.ts apps/phone/src/settings-remote.test.ts packages/host/src/tunnel.test.ts packages/host/src/tunnel-publish.test.ts`
- Android run: `apps/phone/android/gradlew.bat -p apps/phone/android :app:testDebugUnitTest --offline`, with `JAVA_HOME` set to a JDK 21 (the default JDK 17 cannot compile capacitor-android)

## Decisions

- **A Cloudflare quick tunnel, not Tailscale.** No account and no VPN profile. The trade-off: quick tunnels carry no uptime promise, and their address changes at each start. The phone finds the new address through the gist.
- **The address goes to a secret gist, not to GitHub Pages.** A gist needs no commit and no deploy delay, and the existing `gh` login creates it. The gist holds ciphertext only, but its URL contains the GitHub username, so the phone never uses the raw URL.
- **Off by default, and opt-in.** The tunnel puts the host's sealed control channel on the internet, so the owner has to turn it on.
- **The native service reads the gist too.** The WebView pauses in the background, so the Android service reads the gist itself, with the same backoff as the page.
- **What Cloudflare can see.** The tunnel ends TLS at Cloudflare. After pairing, the control messages are sealed with a key derived from the token (Sprint 25), so Cloudflare sees ciphertext only.

## Staying connected off the home network (Dec 2026)

The phone dropped each time the owner left home. Each cause below was found in the code, and each fix has a test. The one exception is the `devices.json` backup test, which was written with its fix rather than before it. Host items go live when the host restarts. Page items go live on the next page load (`UI_VERSION` 342).

- **The gist listing cap.** GitHub lists at most 300 files per gist, sorted by name, and flags the list `truncated`. With 810 devices, many phones' addresses were not in the list, so they had no remote route. The publisher now writes the 250 most recently seen devices (`GIST_FILE_CAP` in `tunnel-publish.ts`) and reads the `truncated` flag.
- **Dead sockets went unnoticed.** Nothing checked an idle link, so a dead one was found only when the owner sent a message. Ping and pong now run both ways every 20 s, sealed. The page declares the link dead after 45 s of silence, and only once the host has answered a ping (`keepalive.js`, `control.ts`).
- **Slow fallback.** Each LAN rung waited 8 s, and the gist was read only after every rung had failed, with backoff up to 2 min. LAN rungs now wait 4 s and tunnel rungs 8 s (`rungTimeoutMs`). The gist poller resets when the page returns to the foreground or the network comes back (`tunnel-address.js`).
- **Browser storage eviction.** The browser can evict the saved pairing. The page asks for persistent storage on boot (`persist-storage.js`).
- **Device store races and damage.** Concurrent pairings could lose writes, and a damaged `devices.json` lost every pairing. Writes now go through one queue per file, with an atomic temp-file write, and a `devices.json.bak` copy is read when the primary is damaged (`devices.ts`).
- **Ranking by last seen.** The gist ranked devices by pairing time, not by use. Last-seen is now written at most every 10 minutes and used for ranking (`touchDevice`, `pairedTokensByRecency`).
- **The shade Disconnect button.** One tap forgot the pairing. The button is removed (see [android-background-link.md](android-background-link.md)).
- **Pairing storms.** One address could create pairings without limit. It may now create at most 20 new devices per hour (`NEW_DEVICES_PER_HOUR`, `control-auth.ts`).

Decision: the gist publishes the 250 most recently seen devices, not all of them. A device outside that list has no remote address until it next connects on the LAN, which refreshes its last-seen time and republishes the gist.

## Manual checks (🔲, row 25)

- 🔲 Over mobile data with Wi-Fi off, the phone reaches the computer through the tunnel for 30 minutes.
- 🔲 The PC sleeps and wakes during that time, and the phone reconnects without re-pairing.
- 🔲 No VPN profile is on the phone. With one on, the Settings notice shows.
- 🔲 The Settings row reads "On" while the tunnel is up, and "Off" after the setting is turned off.

## Open items

- **Code pairing still sends the device token in clear text on the LAN.** Only the first pairing by code does this, and a LAN observer who records it gets the token. SPAKE2 would close it; it is not in Sprint 26.
- **Quick tunnels can drop briefly.** The LAN keeps working while the tunnel is down.
- **The gist needs one LAN contact.** The phone learns the gist ID from the `paired` message, so the first remote connection needs one LAN pairing after the setting is turned on.
- **A revoked `gh` login stops publication.** The gist URL still holds the GitHub username.
- **Tunnel latency is not measured** against `PAIR_TIMEOUT_MS` (10 s, in `IrisLinkService.java`). The challenge adds a round trip.
- **Linux does not keep the PC awake** while the tunnel runs.
- **Test devices in `devices.json`.** The file holds 810 entries. About 594 were created in one burst on 15 Dec, most likely by tests. They are not pruned: pruning needs the owner's decision.

## Scope notes

- Rows 22 and 23 widened their scopes for the wiring, the cache bumps and the Java plumbing. The changes are listed in `BUILD_PLAN.md`.
- The working-tree `README.md` no longer names Tailscale. The committed copy still does, and the README refresh (Sprint 39) brings it in line.

## Tunnel RTT Measurement (2026-12-01)

- **Tunnel:** `wss://dan-principle-collectors-elder.trycloudflare.com`
- **WebSocket open:** `1,001 ms`
- **Challenge received:** `1,002 ms` (well under `PAIR_TIMEOUT_MS` = `10,000 ms` and the PWA `2,500 ms` LAN check)
- **Code-pair refusal (`code_needs_lan`):** `1,119 ms` (`117 ms` round trip after challenge)
