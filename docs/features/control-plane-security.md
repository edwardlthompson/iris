# Feature: control-plane-security

Sprint 25, rows 15–18 in `BUILD_PLAN.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.

## Why

Before this feature, the device token crossed the LAN in plain JSON on every connect (`IrisLinkService` and `boot.js`), and every control message after pairing was plain JSON. Anyone on the same Wi-Fi could read the token, the prompts, the approvals and the live output. The frame key was derived from the public fingerprint, so it protected nothing. The Cloudflare tunnel for remote access (Sprint 26) must not ship before this does.

## Acceptance criteria

- ✅ A paired phone never sends its token. It answers the host's challenge with `HMAC-SHA256(token, "iris-auth|" + nonce)`, and the host checks that against each stored device in constant time. The only time a token crosses the wire is the first code pairing, on the LAN (see Open items).
- ✅ Every control message after pairing is sealed with XSalsa20-Poly1305 under a per-connection key, `HKDF-SHA256(token, salt = nonce, info = "iris-control|v1")`. Plain JSON on a sealed socket closes it (1008 `sealed_only`). A frame that does not open closes it (1008 `bad_seal`).
- ✅ Code pairing (the six-digit code) works on the LAN only. A request with `CF-Ray` or `CF-Connecting-IP` is refused with `code_needs_lan`.
- ✅ Unpaired sockets: at most 5 open (the sixth is closed 1013 `too_many_pending`), each closed after 10 s with no message from it (1000 `pair_timeout`). Every message restarts the 10 s, and 60 s in all is the most. Five failed proofs or codes from one address block it for 60 s (`too_many_attempts`). Until pairing, only `status` and `pair` are answered (`not_paired` otherwise).
- ✅ An unpaired `status` says only that the host is here and that the socket is not paired. Legs, models and usage go to paired phones only.
- ✅ The legacy plaintext pairing (`{type:"pair", token}`) is refused (`legacy_pair_disabled`) unless `IRIS_LEGACY_PLAINTEXT_PAIR=1`. It is removed one release after the Android and PWA builds in this feature.
- ✅ The fingerprint-derived frame key (`packages/host/src/runtime.ts`) and `relayKeyFromPublic` are gone.
- ✅ The phone answers the challenge and opens sealed frames. Android does it in `IrisLinkService.java`; the PWA does it in `apps/phone/www/secure-channel.js`, which `boot.js` calls. Both match `packages/relay-core/test/vectors.json`.
- Accessibility: N/A, no UI change.
- i18n: N/A, no user-facing strings.

## Smoke scenario

1. _Given_ the host runs with a paired phone, and the phone has its saved token
2. _When_ the phone reconnects on the LAN
3. _Then_ the phone is paired, a prompt round-trips, and the captured frames contain neither the token nor the prompt text

## Container map

| Layer | Path |
|-------|------|
| Logic (host) | `packages/host/src/control.ts` (handshake, seal gate), `control-auth.ts` (limits, legacy flag), `control-channel.ts` (sealed send), `devices.ts` (proof check) |
| Logic (shared) | `packages/relay-core/src/auth.ts`, `crypto.ts`, `frame.ts`, `relay.ts`, `packages/relay-core/test/vectors.json` |
| Logic (PWA) | `apps/phone/www/secure-channel.js` (`pairOver`, `secureSocket`), `apps/phone/www/vendor/` (vendored `@noble`, see its README) |
| Logic (Android) | `apps/phone/android/app/src/main/java/com/edwardlthompson/iris/ControlCrypto.java`, `Salsa20.java`, `Poly1305.java`, `XSalsa20Poly1305.java` |
| Wiring | `apps/phone/android/.../IrisLinkService.java` (`handleText`, `handleSealed`), `apps/phone/www/boot.js` (`connect`, `openPaired`), `apps/phone/www/sw.js` (precache) |
| Dev tool | `packages/host/scripts/routing-smoke.mjs` (pairs the same way the phone does) |

## Tests

- Automated: yes
  - Shared vectors, Node: `packages/relay-core/src/vectors.test.ts`. Phone: `apps/phone/src/secure-channel.test.ts`. Both must give the same proof, session key and sealed bytes.
  - Shared crypto: `packages/relay-core/src/auth.test.ts`, `crypto.test.ts`.
  - Host handshake and limits: `packages/host/src/control-pair.test.ts`, `control-auth.test.ts`, `control-channel.test.ts`, `devices-proof.test.ts`.
  - Host over a real socket: `packages/host/src/control-loopback.test.ts`. It runs a real `RelayServer` with a real `ws` client, and asserts that the token and the prompt text appear in no frame, in either direction.
  - PWA handshake: `apps/phone/src/secure-channel.test.ts` (`pairOver`: proof path, code path, refusals, timeout).
  - Android: `apps/phone/android/app/src/test/java/com/edwardlthompson/iris/ControlCryptoTest.java`. It checks the RFC 7539 Poly1305 vector, the four shared vectors, and refusal of a changed ciphertext, a changed tag, another key, a short frame and a malformed nonce.
- Coverage: the shared vectors pin the bytes; the loopback test pins what crosses the wire.

## Fallback validation

- Why tests are not feasible: N/A (automated tests exist)
- Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`
- Android, on JDK 21 (`JAVA_HOME` must point at a JDK 21 for this project): `cd apps/phone/android && ./gradlew :app:testDebugUnitTest --offline`

## Decisions

- **No WebCrypto on the phone.** The phone loads the PWA over plain HTTP from the LAN (`scripts/serve-phone.mjs` listens on `0.0.0.0`), and `crypto.subtle` does not exist in an insecure context. `apps/desktop/serve.mjs` binds only `127.0.0.1`, which browsers treat as secure, but no phone can reach it. WebCrypto has no XSalsa20-Poly1305 in any case. The phone uses vendored `@noble` builds (`apps/phone/www/vendor/README.md`).
- **No native crypto library on Android.** `javax.crypto` has no XSalsa20-Poly1305, and no ChaCha20 provider the app can rely on at minSdk 24. `apps/phone/android/app/build.gradle` is left unchanged. `ControlCrypto` and its three helpers are pure Java; only `javax.crypto` HMAC is used.
- **Poly1305 in 26-bit limbs, not `BigInteger`.** `BigInteger` arithmetic is not constant-time, and the limb form keeps the one-time key off that path.
- **The unpaired `status` is narrowed.** It used to return the legs, models and usage to any socket, which would have leaked them through a tunnel.

## Manual checks (🔲, need a device)

- 🔲 Pair an Android phone on the LAN with this build. `adb logcat -s IrisLink` should show `paired on ws://…`, and none of `host refused the pairing` or `a sealed frame did not open`.
- 🔲 Open the PWA over LAN HTTP, pair it, and send one prompt.
- 🔲 Once Sprint 26 is in, check the same through the tunnel, and that a code pairing from a tunnel request is refused.

## Open items

- **Code pairing still sends the new token in clear once, on the LAN.** A LAN observer who records that first pairing gets the token. SPAKE2 closes that; it is not in this feature.
- **The challenge adds a round trip.** Measure it on a real tunnel against `PAIR_TIMEOUT_MS` (10 s, `IrisLinkService.java`) and against the 2.5 s the PWA allows each LAN rung when it leaves the tunnel (`boot.js`, `upgradeFromTunnel`).
- **Old builds need the PC and the phone updated together.** A new phone waits for the host's challenge, so it cannot pair with a host from before this change. An old phone sends the plaintext token, which the host refuses with `legacy_pair_disabled` unless `IRIS_LEGACY_PLAINTEXT_PAIR=1` is set on the PC. A session paired that way stays plain JSON, because the old build expects it.
- **Tunnel detection relies on headers.** Code pairing is refused only when `CF-Ray` or `CF-Connecting-IP` is present. Confirm on a live tunnel that Cloudflare sends them.

## Scope notes

Rows 17 and 18 did not list every file the work touched. These were added, and are part of the same change:

- `apps/phone/www/sw.js`: the new modules and vendored files joined the precache list, and the cache name went from `iris-shell-v95` to `iris-shell-v96`, so existing installs take the new list.
- Row 18: `ControlCrypto.java`, `Salsa20.java`, `Poly1305.java`, `XSalsa20Poly1305.java`, `ControlCryptoTest.java`, `packages/host/src/control-auth.ts`, `packages/host/scripts/routing-smoke.mjs`, and the tests named above.

## SPAKE2 library research (2026-12-01)

No independently audited SPAKE2 library was found for Java or JavaScript. Candidates:

- [flyfish233/spake2-java](https://github.com/flyfish233/spake2-java): built for Android wireless-debugging pairing. Its audit claim covers that branch only, and its README says it is not a general-purpose PAKE library.
- [cryptography-cafe/spake2](https://github.com/cryptography-cafe/spake2): pure Java, Java 7 or newer. No audit stated.
- [@cipherman/pake-js](https://www.pkgstats.com/pkg:@cipherman/pake-js): SPAKE2+ and CPace. Its own docs say not for production without an independent audit.
- npm [spake2](https://socket.dev/npm/package/spake2): no formal audit. Its page says it likely is not constant time.
- [spake2-wasm](https://github.com/okdistribute/spake2-wasm): wraps a Rust library and runs in browsers. No audit stated.

Decision for the owner: fund an external review of one library (a new dependency, so the owner's OK is needed), or keep code pairing on the LAN and record the clear-text risk. Hand-written crypto stays out, per the board rule.
