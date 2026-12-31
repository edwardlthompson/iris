# Phone pairing reliability

**Status:** the host fixes are live since 21:34:26 (pid 26968). The phone fixes are installed on the test phone, `<phone-serial>`, since 21:40:35, and on the tablet, `<tablet-serial>`, since 21:43:31. The owner approved both installs. The timeout path has not been tested on the device.

## Acceptance criteria

- ✅ Pairing challenge latency under 100 ms on loopback and LAN (measured: 2–9 ms after fix, was 0.7–4.2 s).
- ✅ Host CPU usage under 50% of one core during idle polling (measured: 33%, was ~100%).
- ✅ Saved-token pairing succeeds within the phone's 8 s window (measured: 2–125 ms).
- ✅ A closed socket immediately frees its pending slot instead of holding it for 10 s.
- ✅ Pairing failures report a specific reason (busy, timeout, proof_mismatch) instead of a generic "Rejected".
- 🔲 Main-thread stalls under 1 s for pairing (still 1.4–3.4 s during unified view rebuild; needs a worker thread decision).

## Smoke scenario

1. _Given_ the phone and tablet are connected to the host on the LAN, and the host is running on port 7842
2. _When_ the phone app starts and attempts pairing with its saved token
3. _Then_ the host answers the challenge within 100 ms, the token is verified, and the chat view appears without the user typing a code

## Container map

| Layer | Path |
|-------|------|
| Host auth handler | `packages/host/src/control-auth.ts` (`admitPendingSocket`) |
| Host control loop | `packages/host/src/control.ts` (`openSocket`, `handlePair`) |
| Host pair timing | `packages/host/src/pair-timing.ts` |
| Host thread handoff | `packages/host/src/thread-handoff.ts` (`clearNewChat`) |
| Phone pairing logic | `apps/phone/www/boot.js` (`tryPair`) |
| Phone secure channel | `apps/phone/www/secure-channel.js` (`pairFailureMessage`) |
| Pair timing records | `~/.iris/pair-timing.jsonl` |
| Feature doc | `docs/features/phone-pairing.md` |

## Tests

- Automated: yes. `packages/host/src/control-auth.test.ts` (2 new tests for `admitPendingSocket`: a closed socket frees its slot; a refusal is reported). `apps/phone/src/secure-channel.test.ts` (16 tests, covers failure reasons and message wording). Host: `vitest run pair` and `control-auth` pass 27 tests; five `control-*` files pass with `--testTimeout=60000` (21 tests). Phone: full `vitest run` passes 153 files, 1425 tests. `npx tsc --noEmit -p packages/host/tsconfig.json` exits 0. Prettier is clean on the changed files.

## Fallback validation

- Why tests are not feasible: N/A, automated tests exist.
- Commands, from the repo root:
  - `npx vitest run packages/host/src/control-auth.test.ts` — slot management and refusal reporting.
  - `npx vitest run apps/phone/src/secure-channel.test.ts` — failure messages and reasons.
  - `scripts/verify.sh` — full gate.

## What happened (2026-12-13)

- The OnePlus 13 (test phone `<phone-serial>`) showed "Pairing rejected by host" from about 20:50 local. The last pairing the host recorded was at 20:53:52 local. Nothing has been recorded since.
- The host's main thread was saturated. Since its start at 20:49:25 the host used about 100% of one core. Probe sockets (open, read the challenge frame, close; no pairing and no failure count) got their challenge after 0.7 to 4.2 s, on loopback as well as over the LAN. The phone allows 8 s for the whole handshake.
- The pairing recorded at 20:53:52 spent 7.9 s inside the host's handler. The phone's 8 s window had probably closed by then, so the reply and the new token in it were lost.
- The phone most likely lost its saved token. `tryPair` removed the token after any failed saved-token attempt, including a timeout, and then retried by code. After that, only a code pairing could succeed. The phone's storage can't be read from here, so this is the best reading of the records, not a confirmed one.
- Some refusals left no trace. A socket turned away at the pending gate, and some early turn-aways, closed or answered without a pair-timing record.

## Causes and fixes

| Cause | Where | Fix (source only) |
|---|---|---|
| The unified chat view was rebuilt on every 2 s poll, saturating the main thread | `packages/host/src/thread-handoff.ts` `clearNewChat` | Acts only when a New-chat cut exists (earlier change, tested) |
| A saved token was forgotten on a timeout | `apps/phone/www/boot.js` `tryPair` | Forgets only on `proof_mismatch`. `pairOver` now reports why it failed |
| A closed socket held a pending slot for 10 s | `packages/host/src/control-auth.ts` `admitPendingSocket`, `packages/host/src/control.ts` `openSocket` | A socket that closes gives its slot back at once |
| Silent refusals | `control.ts` `openSocket` and `handlePair`; `pair-timing.ts` | Refusals are recorded as `reply: "refused"` with a reason |
| "Rejected" was shown for a busy or slow host | `apps/phone/www/secure-channel.js` `pairFailureMessage` | A busy host and a timeout each get their own text |

## Still open

- **Main-thread stalls remain.** The unified view still blocks the loop for 1.4 to 3.4 s, about once per cache lifetime (4 s, or four builds, whichever is longer). A pairing that meets one stall can still miss the 8 s window. The rule that pairing answers in under a second needs the build off the main thread (a worker thread, or a cached read per source). That is a decision for the owner.
- **A late reply is still lost.** A reply that arrives after the phone's 8 s window is discarded. With the token kept, the phone now pairs again by code instead of losing its token for good.
- **Outside the release-loop container.** These changes are in `packages/host` and `apps/phone/www`. They sit outside the loop's feature folder, as the earlier host change did.

## Tests

- `packages/host/src/control-auth.test.ts`: two new tests for `admitPendingSocket` (a closed socket frees its slot; a refusal is reported). Red first ("admitPendingSocket is not a function"), then green.
- `apps/phone/src/secure-channel.test.ts`: the failure expectations now name the reason. New tests cover a host refusal reason and the wording of the messages. Red first (6 failed), then green (16 pass).
- Host: `npx tsc --noEmit -p packages/host/tsconfig.json` exits 0. `vitest run pair` and `control-auth` pass 27 tests. The five `control-*` files that time out at 5 s pass with `--testTimeout=60000` (21 tests), including the pairing test over a real socket.
- Phone: a full `vitest run` in `apps/phone` passes 153 files and 1425 tests.
- Prettier is clean on the changed files. `boot.js` parses and is Prettier-clean.

## Measured after the restart (21:34:26)

- Challenge latency: 2 to 9 ms over loopback and the LAN (before: 0.7 to 4.2 s).
- Host CPU: 33% of one core over 15 s (before: about 100%).
- Both devices have sockets open to the host. Six pairings by saved token were logged between 21:34:29 and 21:34:38, at 2 to 125 ms each. The record does not say which device sent them.

## Done and open

1. Done: `packages/host/dist` was rebuilt, and the host was restarted (pid 26968) after a live-run check.
2. Done: the phone app was built with `node tools/release-loop.mjs --no-install`. The loop checked that the APK matches the 159 www files, is signed with the release certificate, and was built with Gradle 8.14.9. Then it was installed with `adb -s <phone-serial> install -r` at 21:40:35. The installed APK's SHA-256 matches the build, and the app's data was kept.
3. Done: after launch the app paired on its own. The host logged a code pairing at 21:40:44 and token pairings at 21:40:44 and 21:40:45. No code was typed and nothing was tapped.
4. Done: the same build went to the tablet (`<tablet-serial>`) at 21:43:31 with `adb -s <tablet-serial> install -r`. The installed APK's SHA-256 matches the build, and the tablet's screen shows the connected chat view. Open: the loop's saved state doesn't record these manual installs, so its next run would install on both devices. The app's versionCode stayed 10101, so the loop's skip check can't tell builds apart from versionCode alone.

## Checks that stay

- `probeHostSocket` in the release loop reads a host whose WebSocket upgrade takes more than 1 s as slow, and the install gate refuses to install then.
- Lines in `~/.iris/pair-timing.jsonl` with `"reply":"refused"` and `"reason":"too_many_pending"` are the early warning for a full gate. Read them first when pairing fails.
