# Feature: Phone release loop

> Checklist markers: 🔲 open · ✅ done · ❌ blocked. Status: build, verify and the Gradle 8.14.9 build are proven on this machine, and the build-only runs are timed. The host check reads the host's WebSocket upgrade. The old `/health` check could never pass, because the host has no HTTP route. On 2026-12-13 the host answered the upgrade in 1.0 to 3.4 s, three runs in a row, which is over the 1 s pairing rule, so the install gate refuses. The cause is found (history 22). Its fix is in source only: the host's dist must be rebuilt and the host restarted, and both need the owner's approval. The install and the on-phone check wait for that, and for phone `<phone-serial>` to connect to the host.

## Test-device serials

The release tool reads the two serials from `apps/phone/tools/devices.local.json`, beside `release-loop.mjs`. That file is git-ignored, so the serials never enter the repository. Write it once on each machine:

```json
{"phone": "<phone-serial>", "tablet": "<tablet-serial>"}
```

Until it exists, a run that installs stops before it touches a device and says where to write the file.

## Acceptance criteria

- ✅ One command (`node tools/release-loop.mjs`, run from `apps/phone`) runs the guards, the tests, the bundle copy, the Gradle build, the APK check, the installs, and the phone check, and prints each stage with its time. Verified for the build-only mode (`--no-install`) on the timed runs below. The install stage's refusal was run live on 2026-12-13; a full install and the phone check are not yet run.
- ✅ A run that installs stops before the build if a device is missing. Observed: the first run stopped at the guards with `<phone-serial> is not connected` after 5.5 s, with nothing built or installed.
- ✅ A build-only run (`--no-install`) needs no device and does not read the host. Observed: the build and verify stages passed with the phone disconnected.
- ✅ A build-only run with nothing changed finishes in 2.6 s, down from 9.2 s. Observed on this machine after the speed-up (see the stage table).
- ✅ A stale or extra file inside the APK fails the run. Covered by the counterexample tests; the real APK passes (159 www files, no extra entries).
- ✅ A change to a test file, to the loop itself, or to any Gradle input reruns the work it affects. Covered by tests.
- ✅ A change to the Gradle version rebuilds the APK. Written red first; see the history below.
- ✅ A changed module reaches the tests of the modules that import it, directly or through others. Written red first; see the history below.
- ✅ The release build runs with the configuration cache. Measured: the APK entries stay identical and a www-only build is about 0.3 s faster. The build cache and parallel mode were measured and not adopted.
- ✅ Release APKs are built with the Gradle version the wrapper declares, 8.14.9. Observed: the build and verify stages report "built with Gradle 8.14.9, the wrapper's version". The owner approved the download, and it is cached.
- ✅ An install is refused while the host is not fast enough to pair, and no device is changed. Observed live on 2026-12-13: a run stopped at the install stage before any device command. That first refusal came from the old `/health` check, which cannot pass on this host, so it did not show the host's state. The socket check reads the host live as `slow` (1.0 to 3.4 s against the 1 s rule) three times in a row. The loop itself was not run again, so no device was touched.
- ✅ The host probe reads the upgrade, not plain HTTP. Tested with local servers (`probeHostSocket`, `classifyHostSocket`): an upgrade answered in time reads `up`, a 1.3 s answer reads `slow`, a silent host reads `hung`, a closed port reads `down`, and the server never answers a plain request.
- 🔲 A device that is not connected to the host fails the run, and an empty device check never passes. Tested as pure functions (`pairingProblems`). The probe that feeds them runs only after the host answers, so it is not yet run live.
- 🔲 Each device probe reads its own WebView only through its own port forward. Tested (`forwardProblem`); not yet run live.
- 🔲 Both devices run the new build with the matching versionCode. Blocked: phone `<phone-serial>` is not connected to the host. The tablet `<tablet-serial>` is connected.
- 🔲 The phone check reads the WebView's connection indicator through the app's own socket. Blocked: the phone is not connected to the host, and the host is too slow to pair.
- ❌ The Iris host answers a WebSocket upgrade within 1 s on `127.0.0.1:7842`. Blocked: on 2026-12-13 it answered in 1.0 to 3.4 s and used one full core. The cause is in history 22. The fix needs the host's dist rebuilt and the host restarted, which need the owner's approval.
- 🔲 The full run (install plus phone check) is timed. Blocked by the host and the phone.
- Not applicable: empty, error and loading states, accessibility and i18n. The loop is developer tooling with no UI.

## Smoke scenario

1. _Given_ the phone and the tablet are connected and unlocked, and `apps/phone` has a change to `www` or to `android/`
2. _When_ the user runs `node tools/release-loop.mjs` from `apps/phone`
3. _Then_ every stage prints `ok`, both devices report the new versionCode, the phone screenshot is saved under `apps/phone/android/app/build/release-loop/`, and the run ends without an adb error or a stale-APK error

## Container map

| Layer | Path |
|-------|------|
| Logic (pure checks and stages) | `apps/phone/tools/release-loop.mjs` |
| Tests | `apps/phone/src/release-loop.test.ts` (82 tests) |
| Feature doc | `docs/features/phone-release-loop.md` |
| Outputs (git-ignored, inside the Android build folder) | `apps/phone/android/app/build/release-loop/` (state and screenshot) |
| Build inputs | `apps/phone/www/`, `apps/phone/android/` (everything except Gradle's outputs and the copied bundle) |
| Host change, outside this container, listed for review | `packages/host/src/chat-view-cache.ts` and its test; `packages/host/src/thread-handoff.ts` (`clearNewChat`) and its test |

## Tests

- Automated: yes, `apps/phone/src/release-loop.test.ts` (82 tests). The host tests are listed under Fallback validation.
- Coverage: every guard has at least one counterexample that it must reject. The ladder assumptions also have counterexamples (fetch failure, corrupt preferences, no routing plan, legend at phone width, popup at the chart's corners, empty routing chart). The gates the stages call (`installGate`, `pairingProblems`, `forwardProblem`, `classifyHostSocket`, `probeHostSocket`) are unit-tested. Not unit-tested, and covered only by the end-to-end runs: the device calls in the install stage and in `probeDevice`, the state merge (`updateState`), and `probeHost`, which only passes its port to `probeHostSocket`.

## Fallback validation

- Why tests are not feasible: N/A, automated tests exist.
- Commands, from `apps/phone`:
  - `node node_modules/vitest/vitest.mjs run src/release-loop.test.ts`: the guard, Gradle, gate, socket-probe and counterexample tests (82).
  - `node tools/release-loop.mjs --no-install`: builds and verifies the APK, touches no device.
  - `node tools/release-loop.mjs`: the full run. Needs both devices connected and the host answering an upgrade within 1 s; without that it stops at the install gate.
- Commands, from `packages/host`:
  - `node node_modules/vitest/vitest.mjs run src/thread-handoff.test.ts src/chat-view-cache.test.ts src/unified-chat.test.ts`: 32 tests, including the New-chat guard (2), the cache tests (4) and the unified chat tests (6).
  - From the repository root, `npx tsc --noEmit -p packages/host/tsconfig.json`. Do not use `pnpm typecheck`: it writes into the host's bundled dist.
- Commands, from the repo root:
  - `scripts/verify.sh` — full gate (env schema, bootstrap gates, feature-gate).
  - `scripts/watch-agent-gates.sh --once --autofix --scope auto` — watch and autofix agent gates.

## Stage timings (measured on this machine)

| Run | guards | tests | sync | build | verify | install | probe | total |
|-----|--------|-------|------|-------|--------|---------|-------|-------|
| 1. Build-only, first run (no green record, full suite) | 5.5 s | 15.5 s | 0.3 s | 20.9 s | 0.7 s | skipped | skipped | 43.1 s |
| 2. Build-only, warm (before the speed-up) | 5.5 s | 0.0 s (skipped) | 0.3 s | 4.9 s | 0.8 s | skipped | skipped | 11.6 s |
| 3. Build-only, after a tool change (before the speed-up) | 5.5 s | 4.7 s (npx) | 0.2 s | 4.7 s | 0.7 s | skipped | skipped | 16.0 s |
| 4. Build-only, cold Gradle daemon (before the speed-up) | 5.6 s | 0.0 s | 0.2 s | 21.3 s | 0.8 s | skipped | skipped | 28.2 s |
| 5. Build-only, warm (before the speed-up) | 5.6 s | 0.0 s | 0.3 s | 2.3 s | 0.8 s | skipped | skipped | 9.2 s |
| 6. Build-only, after a tool change (speed-up in place) | 0.2 s | 3.8 s (direct vitest) | 0.3 s | 4.8 s | 0.7 s | skipped | skipped | 10.1 s |
| 7. Build-only, warm (speed-up in place) | 0.2 s | 0.0 s | 0.2 s | 1.9 s | 0.7 s | skipped | skipped | 3.3 s |
| 8. Build-only, after the configuration cache was added (cache stored) | 0.2 s | 3.5 s | 0.3 s | 5.0 s | 0.7 s | skipped | skipped | 9.9 s |
| 9. Build-only, warm (configuration cache reused) | 0.2 s | 0.0 s | 0.2 s | 1.2 s | 0.8 s | skipped | skipped | 2.6 s |
| 10. Build-only, first build with Gradle 8.14.9 (new distribution) | 0.2 s | 3.6 s | 0.3 s | 66.1 s | 0.7 s | skipped | skipped | 71.1 s |
| 11. Full run, stopped at the install gate (old `/health` check, which read every host as hung) | 0.4 s | 3.5 s | 0.3 s | 4.3 s | 0.8 s | refused | not reached | 9.3 s |
| Full run (install and phone check) | pending | | | | | | | pending |

Runs 1–3 come from the earlier round. Runs 4–5 were taken at the start of this round, before any change. Runs 6–9 are after the changes. Run 4 hit a cold Gradle daemon, which explains its 21.3 s build. Runs 10 and 11 come after the Gradle 8.14.9 change. Run 10 is the first build with that distribution, so its build time includes a cold start and is not comparable with run 9.

**Not measured:** the manual sequence this replaces. It was never timed end to end, so there is no measured baseline and no multiplier is claimed.

### Guard steps, before and after

| Step | Before | After |
|------|--------|-------|
| `git diff --name-only` (www) | 0.08 s | unchanged |
| One `git show` per changed www file (39 files) | 2.41 s | one `git cat-file --batch` call, 0.10 s |
| Host probe (`/health`, 3 s timeout) | 3.01 s, every run, and it reported every host as hung | socket probe (upgrade), skipped on build-only runs; an install run starts it in the guards and waits for it at the install gate |
| Guards total, build-only | 5.6 s | 0.2 s |

The host probe waits up to 8 s, the phone's pairing window. An upgrade answered in under 1 s reads `up`. A slower answer reads `slow`, and the install gate refuses it, because a device could then miss its pairing window. Install runs start the probe in the guards, so it overlaps the tests and the build. Measured against the live host on 2026-12-13: 968 ms, 3386 ms and 3160 ms in one set, and 1386 ms, 3016 ms and 3119 ms in another. The loop's classifier read `slow` three times in a row.

### Test runner: direct vitest instead of npx

Same test file, measured twice: `npx vitest run` through cmd.exe took 4.8 s and 6.7 s; `node node_modules/vitest/vitest.mjs run` took 3.5 s and 3.6 s. The loop now calls vitest directly. A test pins the call.

### Gradle options, measured on a www-only build

Method: a marker file in the git-ignored bundle copy changed on every run, so Gradle merged, packaged and signed the APK each time. Each option had one warm-up round and six measured rounds, interleaved, so drift hit every option alike. Times are wall-clock for `assembleRelease --profile`.

| Option | Mean of rounds 1–6 | Range | Gain in the fast rounds | Adopted |
|--------|--------------------|-------|-------------------------|---------|
| None (baseline) | 4.08 s | 2.55–5.53 s | — | — |
| `-Dorg.gradle.caching=true` | 2.70 s | 2.58–2.87 s | none (−0.08 to +0.09 s) | no |
| `-Dorg.gradle.parallel=true` | 2.61 s | 2.44–2.88 s | 0 to 0.13 s, not consistent | no |
| `-Dorg.gradle.configuration-cache=true` | 2.33 s | 2.19–2.63 s | 0.24 to 0.40 s in all 3 fast rounds | yes |

The baseline ran bimodally: about 2.6 s in three rounds and about 5.4 s in the other three. The configuration cache was not slow in any measured round. Its warm-up round stored the cache in 4.3 s.

**Output check:** all 28 APKs (four options, seven rounds) were compared entry by entry, by CRC-32, with baseline round 1. All 603 bundle entries match. The marker file was excluded, and META-INF matched too.

**Logs:** the first configuration-cache run reported `Configuration cache entry stored`, and later runs reported `reused`. No configuration-cache problem was reported.

**Where the time goes**, from Gradle's `--profile` report:

| Run | Total | Gradle startup | Configuring | Task execution |
|-----|-------|----------------|-------------|----------------|
| Baseline, fast | 2.77 s | 0.81 s | 0.18 s | 1.69 s |
| Baseline, slow | 5.32 s | 3.55 s | 0.16 s | 1.53 s |
| Configuration cache | 2.13 s | 0 s | skipped | 1.43 s |

The slow baseline runs spent their extra time in Gradle startup, not in the build. The cause is not identified. The largest build tasks are `:app:lintVitalAnalyzeRelease` (0.73 s) and `:app:packageRelease` (0.51 s).

`lintVitalAnalyzeRelease` stays on. It runs inside `assembleRelease` as a release gate. Skipping it would save about 0.7 s per build and remove that gate, which is the owner's decision, not the loop's.

The configuration-cache flag is set on the loop's own Gradle command. `android/gradle.properties` is unchanged, so Android Studio builds are not affected.

## Gradle version: decision

**Facts.** The wrapper declares Gradle 8.14.9 and pins its SHA-256 (`distributionSha256Sum`), so Gradle checks the download against that hash. On 2026-12-13 the owner approved the download, and it completed: `gradle-8.14.9-bin.zip`, 136,909,403 bytes (about 137 MB), from `services.gradle.org`, the wrapper's own distribution URL. Gradle 8.14.8 remains cached beside it.

**Rules the loop follows:**
- When 8.14.9 is not cached, the loop builds with 8.14.8 from the same release line, as before.
- The loop records the Gradle version it used and the one the wrapper declares, in the install record. The verify stage prints both: `built with Gradle 8.14.8, not the wrapper's 8.14.9`.
- The Gradle version is part of the rebuild check. When 8.14.9 appears in the cache, the next run rebuilds with it, even if nothing else changed.

**Done (2026-12-13):**
- The owner approved the download, and it is cached. Release builds use 8.14.9, the wrapper's version: the build-only run and the full run both report it in the verify stage.
- Compared with an APK built from the same inputs with 8.14.8, before this change: the zip entries, local headers, central directory and end record are byte-identical, and all 603 entries have the same CRC-32. Only the APK signing block differs (both are 8,192 bytes). Why the signing blocks differ was not checked.
- Reverting is reversible: delete the 8.14.9 folder under the Gradle distributions cache. The loop then builds with 8.14.8 again, as before.
- Not recommended, and not done: change the wrapper to 8.14.8. That lowers a version the project declares, which is the owner's decision, not the loop's.

## Serving www without a reinstall (note, not implemented)

Today a www change reaches the phone only through a signed APK: build, verify, install, and the app restarts. The install step is not timed yet, so the saving from skipping it is not measured. Three options:

1. **Load the phone's shell from the Iris host inside the WebView.** Fast to iterate. Trade-offs: the UI code is no longer covered by the APK signature; anyone who can reach the host can change what the phone runs; the app depends on the host for its shell; Android blocks cleartext HTTP to addresses other than localhost unless the network policy allows it; and the Cordova bridge would reach whatever the host serves, unless its allowlist is narrowed. Not for the release build.
2. **Signed overlay.** The APK downloads www bundles at run time and checks each against a public key compiled into the APK, with a version number that cannot go backwards. The code stays under the owner's signing key. Trade-offs: a signing step and key handling in the loop; a rollback rule; more code in the WebView path. Google Play's device-and-network-abuse policy restricts apps from downloading executable code, so check it before any Play release.
3. **A dev-only build for the two test phones.** A separate debug build whose WebView loads www from the host, with its own application ID so it cannot replace the release app. The release APK stays fully bundled and signed. Trade-offs: a second variant to maintain; the dev build is not what ships, so each release still needs the full path; the build must refuse to use the release key. This keeps the release trust model and removes most of the wait for phone iteration. Recommended if the goal is faster phone changes.

**Release trust model (unchanged today).** The APK is signed with the release certificate (SHA-256 `026082f4…`). The loop checks the signer and that the bundled files match www. Android accepts an update only when it is signed with the same key. The device's own files are not hashed, so a matching versionCode is taken on trust. That last point is the open gap in the list below.

## Assumption register

Each row names the check that tests it. "Live" means the check ran on this machine.

| # | Assumption | Check | Status |
|---|------------|-------|--------|
| 1 | Gradle "up to date" means the APK is current, so file times are not trusted | `checkApkBundle` compares the APK's bundled hashes with www | Tested with a stale-APK counterexample; live: passes on the built APK |
| 2 | A change to any Gradle input must rebuild, even when www did not change | `isBuildInput` and `listBuildInputs`: every file under `android/` except Gradle's outputs, the bundle copy and the caches | Tested red then green (row 34); not exercised live |
| 3 | An edited test file reruns | `changedInputs` | Tested |
| 4 | An edited loop reruns its own tests | `toolHash` in `changedInputs` | Tested; live: the tool change reran its test |
| 5 | A module's tests run when it is imported only through another module | `affectedModules` over the import graph | Tested red then green; see history |
| 6 | A file written as `join(www, "css", "images-tab.css")` is matched | Basename match in `pickTargetedTests` | Tested red then green; found live (see history) |
| 7 | A cached Gradle from a newer major version is never picked | `chooseGradle` stays on the wrapper's release line | Tested; open item below |
| 8 | Old copies left in the bundle after a www file is removed are caught | `staleBundleFiles` and the APK extra-entry check | Tested; live: no stale files |
| 9 | A change to shipped files needs a higher `UI_VERSION` | `checkVersionBump` | Tested; live: the batch bumped 236 to 237 |
| 10 | Cordova files are assets-only and never copied | `shippedFiles` | Tested |
| 11 | The only drift between www and the bundle is the known `venice-models.json` | `driftReport` | Tested; live: that file alone |
| 12 | CRLF line endings are kept relative to HEAD | `checkLineEndings`, fed by `parseCatFileBatch` | Tested; live: all 39 changed www files pass, read in one git call |
| 13 | Devices matter only when the run installs | `guardSteps` and `planRun` | Tested; live: a build-only run passed with the phone missing |
| 14 | A build-only run touches no device and does not read the host | `guardSteps` and `planRun` | Tested; live: the build-only run reported the host as not checked |
| 15 | Every adb call names one exact serial and never uses an `/sdcard` path | `adbArgs` | Tested |
| 16 | An unauthorized device is not treated as connected | `requireDevices` | Tested |
| 17 | The devtools socket belongs to the app's current pid | `pickDevtoolsSocket` | Tested; live: pending the phone |
| 18 | Host state comes from the WebSocket upgrade: an answer within 1 s is `up`, a slower answer `slow`, silence `hung`, a refused port `down` | `classifyHostSocket`, `probeHostSocket` | Tested red then green (5 tests, local servers); live: `slow` three runs in a row on 2026-12-13 |
| 19 | A green connection dot means connected | `classifyDeviceState` and a source check on `index.html` and `shell.js` | Tested against source; live: pending the phone |
| 20 | A blank Images tab while the host is down is not a layout bug | `classifyDeviceState` reports blocked | Tested |
| 21 | A matching versionCode means the device runs our build | `checkInstalledVersion` | Tested; live: pending. The device's content is not hashed, so this is open |
| 22 | The loop never runs `sync:apps`, `typecheck`, `tsc -b`, `taskkill`, or the host start | `assertAllowedCommand`, applied to every command in `runFile` (the one `git cat-file` call is checked too) | Tested |
| 23 | Taps go only to navigation controls, never to remote access, restart, pairing, or install | `shouldTapControl` (allowlist with a deny-list) | Tested. The loop taps nothing |
| 24 | Transient `EINVAL`, `EBUSY`, `EPERM` are retried and `ENOENT` is not | `withRetry` | Tested |
| 25 | `UI_VERSION` and `versionCode` fail loudly when their format changes | `readUiVersion`, `readVersionCode` | Tested |
| 26 | The Gradle version comes from the wrapper's distribution URL | `parseWrapperVersion` | Tested |
| 27 | A ladder whose snapshot and live export both fail says so, not "Loading" forever | Counterexample test in `release-loop.test.ts` | Passed first time; no bug |
| 28 | A ladder with corrupt saved preferences still opens | Counterexample test | Passed first time; no bug |
| 29 | A ladder opened before any routing plan arrives does not throw | Counterexample test | Passed first time; no bug |
| 30 | The legend starts hidden at phone width and shown on a wide screen | Counterexample test with `matchMedia` | Passed first time; no bug |
| 31 | A dot popup stays inside the chart at the corners and edges | `dotPopupPlacement` counterexample test | Passed first time; no bug |
| 32 | An empty routing chart does not throw | Counterexample test | Passed first time; no bug |
| 33 | A change to the Gradle version rebuilds, so an APK built with another patch version is replaced | `isUpToDate` with the `gradle` key | Tested red then green; live: the verify stage reports 8.14.8 against the declared 8.14.9 |
| 34 | A Gradle file the build applies, such as `variables.gradle`, is part of the fingerprint | `isBuildInput`, `listBuildInputs` | Tested red then green (57 keys, none for `variables.gradle`); not exercised live |
| 35 | The host probe does not change any build result, and an install run's probe overlaps the tests and the build | `guardSteps` and the background `hostCheck` | Tested for the guard; the install path is not run live, since the phone is disconnected |
| 36 | One `git cat-file --batch` call gives the same HEAD text as one call per file | `parseCatFileBatch` on synthetic output: missing file, empty file, NUL byte, header-like content, truncated output | Tested red then green; live: 39 files, one call, no CRLF loss |
| 37 | The configuration cache gives the same APK entries | Profile runs: 28 APKs, every entry's CRC-32 compared with baseline | Live: all 603 entries identical |
| 38 | The configuration cache makes a www-only build faster | Profile runs: four options, seven rounds | Live: 0.24 to 0.40 s faster in each of 3 matched fast rounds; not adopted: build cache and parallel mode |
| 39 | The direct vitest call runs the same tests as the npx call | `vitestCommand`; the loop's test stage | Tested red then green; live: the test stage ran the targeted file and passed |
| 40 | An install is refused while the host is not fast enough to pair | `installGate`, fed by `probeHost` | Tested red then green; live: the first refusal (2026-12-13) came from the `/health` check, which could not pass. The socket check reads `slow` three runs in a row |
| 41 | An install run checks the host, even with `--no-probe` | `guardSteps`: `hostProbe` is `plan.probe \|\| plan.install` | Tested red then green (the `--no-probe` expectation changed); live: the install stage ran its gate |
| 42 | A device that is not connected to the host fails the run, and an empty device check never passes | `pairingProblems` | Tested red then green; live: pending, since the probe runs only after the host answers |
| 43 | Each device probe reads only its own WebView | `forwardProblem`, and the forward is removed in a `finally` | Tested red then green; live: pending |
| 44 | A cached chat view is rebuilt at most once per four builds, so it costs about a quarter of one core | `cachedChatView`, with TTL = max(4 s, 4 × build time), in `packages/host/src/chat-view-cache.ts` | Host tests red then green (4 tests); live: pending the host restart. The cache was not the main cause (row 46) |
| 45 | A plain request to the host gets an answer | Refuted live: `curl` to `/`, `/health` and a missing path each timed out at 6 s on 2026-12-13. The relay's HTTP server has no request listener (`packages/relay-core/src/relay.ts`) | Refuted; the probe uses the upgrade (row 18) |
| 46 | A phone poll does not rebuild the unified chat view | `clearNewChat` returns early when there is no cut file, in `packages/host/src/thread-handoff.ts` | Host test red then green ("keeps the cached unified view…": `expected vi.fn() to be called 1 times, but got 2 times`); live: pending the host restart |

## History: found and fixed by counterexample (red, then green)

Tests were written before the code they check, and each one was run and seen to fail for the stated reason before the fix.

1. **Freshness by file time.** The first design compared the APK's modification time with the build's start. Gradle can correctly leave an up-to-date APK untouched, so this would fail good builds. Replaced with the bundle hash check, in the design, before any code.
2. **Tap deny-list let "Turn off" through.** The test expected `false`, the deny-list returned `true`. Replaced with an allowlist that also keeps the deny-list.
3. **An edited test file skipped the tests.** Only shipped files were compared. Added `changedInputs`, which also compares test hashes and the loop's own hash.
4. **A native-only change skipped Gradle.** Only `www` was fingerprinted. Added `nativeHash` over the Android sources and build files.
5. **Stale copies in the bundle passed.** Added `staleBundleFiles` for the bundle copy, and an extra-entry check for the APK.
6. **A module reached only through another module missed its test.** Red result: `expected ['routing.test.ts'] to deeply equal ['plan.test.ts', 'routing.test.ts']`. Added the import graph (`buildImporters`, `affectedModules`).
7. **A CSS file written as a path join was not matched.** Red result: `expected [] to deeply equal ['x.test.ts']`. Matched by basename as well as path. The unmapped list found this live: `css/images-tab.css` was reported as untested, but `images-top-layout.test.ts` reads it.
8. **A "newest cached Gradle" rule would pick Gradle 9.9.2** for an Android project on Gradle 8. The rule was written as a test first, then `chooseGradle` keeps to the wrapper's release line.
9. **Output in the home folder.** The state file first went under the home folder, outside the repository. Moved into the git-ignored Android build folder, and a test checks the location.
10. **Devices required for a build-only run.** The first run stopped on the missing phone before building. `planRun` limits the device check to runs that install, and the build-only runs passed without the phone.
11. **A build-only run waited 3 s for a host it never uses.** The host probe ran in the guards on every run. Tests first (`guardSteps`), then the probe was skipped for build-only runs, and started early for install runs.
12. **One git process per changed file.** Thirty-nine `git show` calls took 2.4 s. A test for a batch parser was written first (`parseCatFileBatch`), then one `git cat-file --batch` call replaced the loop (0.10 s). The parser counts bytes, so file text that looks like a header is read as text.
13. **A new Gradle patch version did not rebuild.** `isUpToDate` ignored the Gradle version, so an APK built with 8.14.8 would have stayed current after 8.14.9 was cached. Red result: `expected true to be false`. Fixed with a `gradle` key in the rebuild check.
14. **Gradle inputs outside the fingerprint could skip an install.** `variables.gradle`, `capacitor.settings.gradle`, `app/capacitor.build.gradle` and the Capacitor plugin folder were not hashed. A change to one of them left the build skipped and the device reported current. Red result: `expected [ …(57) ] to include 'variables.gradle'`. Fixed by fingerprinting every file under `android/` except Gradle's outputs, the bundle copy and the caches.
15. **Tests through npx and cmd.exe.** Measured 4.8–6.7 s per run, against 3.5–3.6 s for a direct call of the local vitest. A test pins the direct call. Adopted.
16. **Gradle options.** Tests for the option set were written before `gradleBuildArgs` existed (red: `gradleBuildArgs is not a function`). The configuration cache is the only option that measured a gain with identical output.
17. **A device that was not connected still passed the probe.** The probe checked only the phone and returned a string, so an unpaired phone passed. Tests first: the probe now checks every device in `DEVICES`, and the stage throws unless each one is connected (`pairingProblems`). The first red run failed with `pairingProblems is not a function`. That shows a missing function, not a wrong result.
18. **An install ran against a hung host.** The install stage had no host check. Tests first: `installGate` refuses unless the host answers, and an install run always checks the host (`guardSteps` now sets `hostProbe` for install runs). Red: `installGate is not a function`, and the `--no-probe` guard test failed on its value (`expected { hostProbe: false, devices: true } to deeply equal { hostProbe: true, devices: true }`). Live on 2026-12-13, the run stopped at the install gate. Read again in history 21: that gate's host reading came from a probe that could not pass.
19. **A probe could read another device's WebView.** Each device probe reads through local port 9444. If a forward did not take, the read would have reached the other device's app. Found by reading the code, not by a failing run. Tests first: `forwardProblem` (red: `forwardProblem is not a function`), and the probe throws when a forward fails.
20. **The host's chat view blocked pairing (host code, not the loop).** A cold unified chat view took 3.4 s on the host's main thread, and its cache lasted 4 s while the phone polled every 2 s. Tests first in `packages/host/src/chat-view-cache.test.ts`: a slow view was rebuilt after 5 s (red: `expected 2 to be 1`), and three clients polling for 60 s caused 15 builds (red: `expected 15 to be less than or equal to 5`). Fixed with TTL = max(4 s, 4 × build time). The cache was not the main cause; see history 22. Not yet live: the running host still has the old code.
21. **The loop's host probe could never pass (wrong route).** It checked `GET /health`, but the host has no HTTP route: its port 7842 is a relay server with no request listener. `curl` to `/`, `/health` and a missing path each timed out at 6 s on 2026-12-13, so every host read as hung, and the earlier live refusal did not show the host's state. Tests first: `classifyHostSocket is not a function` and `probeHostSocket is not a function` (red: 5 failed, 77 passed). The fix opens the socket and times the host's answer to a WebSocket upgrade. The test server answers only upgrade requests, as the host does, so the "plain request" counterexample is real.
22. **A chat poll rebuilt the host's unified view every two seconds (the host's CPU load).** The host pushes the unified view with `id: "unified"`, and the phone stores that id as its chat id (`apps/phone/www/boot.js:1981`). The phone's two-second poll sends `"unified"` back, and the host's `chat` handler called `clearNewChat()` for that id (`packages/host/src/control.ts:1782`). `clearNewChat` always invalidated the view cache, so every poll rebuilt the view, which takes 1.35 to 3.39 s on the main thread (`buildUnifiedChat`, measured on the live data). Measured on 2026-12-13: the host ran at 100% of one core for 10 s, and a WebSocket upgrade took 1.0 to 3.4 s. The other per-poll parts took under 10 ms each: `antigravityBrainBusy` 4 ms, `readClaudeSessions` 0.2 ms, `splitTurns` 0.1 ms, and serializing the 1.4 MB chat 3 to 4 ms. Tests first: the New-chat guard test failed with `expected vi.fn() to be called 1 times, but got 2 times`. Fixed in source: `clearNewChat` returns early when no cut file exists. Not yet live. After the fix, the view should be rebuilt about once per four builds, roughly a quarter of one core, in blocks of 1.4 to 3.4 s. Meeting the 1 s rule needs the build off the main thread (open item).

Also corrected in the design, without a dedicated test (the end-to-end runs cover them):

- The state file was rewritten whole at each stage. It is now merged, so the green-test record and the install record cannot erase each other (`updateState`).
- A fixed 6-second wait for the app to start was replaced with polling for the devtools socket, up to 20 s.
- The phone check waits for the connection indicator only when the host answers. A host that does not answer never connects, so waiting would only add time.

## Open items

- **Phone `<phone-serial>` is not connected to the host.** It shows the pairing form. Someone must enter a new 6-digit code from the host and tap Pair; the loop does not type codes or tap Pair. The tablet `<tablet-serial>` is connected. The install and the phone check cannot run until it is back.
- **The full run is not timed.** It stops at the install gate while the host is slow, and at the pairing gate while a device is not connected. It was not run on 2026-12-13: a run that reads the host as `up` would install on both devices where their versionCode differs, and no fresh install was approved.
- **The host fix is in source only.** The guard (history 22) and the adaptive cache (history 20) need the host's dist rebuilt (`pnpm run build` in `packages/host`) and the host restarted. The running host, pid 45596, was started by the watchdog at 20:49:25 and still runs the earlier build at one full core. Both steps need the owner's approval.
- **The phone-side cause is not fixed.** `apps/phone/www/boot.js:1981` stores the host's `"unified"` id as the poll id. Ignoring that id (`msg.id === "unified" ? null : msg.id`) would also stop a New chat cut from being cleared by polls. The change is outside this feature's folder, and it needs a phone build and install, so it needs the owner's approval.
- **The unified view still takes 1.4 to 3.4 s on the main thread.** With the guard, one rebuild runs about every 5 to 14 s, so a pairing can still wait behind one. The next step is to build the view off the main thread, or to cache each source's read. This is a separate task.
- **Cache lifetime trade-off.** The cache holds a view for four builds, so changes made outside Iris can take up to about 14 s to appear. The owner can choose a shorter multiple (more CPU) or a longer one (slower updates).
- **A cold Gradle daemon costs about 20 s.** One run took 21.3 s when the daemon had stopped. The loop cannot keep a daemon alive. At the end of this round a daemon was idle (pid 2316).
- **Unchanged build-only reruns still run Gradle**, which takes about 1.2 s with the configuration cache. Skipping it needs a record of the last verified build. That adds a second record to keep correct, so it is not done.
- **Lint vital stays in the release build.** It costs about 0.7 s per build and is a release gate.
- **Untested files.** 15 of the 160 shipped `www` files have no test that can reach them. A change to any one of them runs the full suite. The list is in the loop's test-stage output on a first run.
- **Versions, not content, on the device.** A matching versionCode is taken as proof that a device runs this build. The device's files are not hashed. This is an accepted gap for now.
- **Not fixed from the earlier UI batch:** chart tick labels are clipped at the top and bottom, and the dot popup has no scroll cue for its last row.
- **Host test suite, not investigated.** On 2026-12-13, five `control-*` tests in `packages/host` time out at 5 s, and they fail the same way with the original cache code. A sixth test, `p1-1-3`, failed once under load and passed when run alone. The cause was not found.
- **Host change outside this feature.** `packages/host/src/chat-view-cache.ts` and its test, and `packages/host/src/thread-handoff.ts` and its test, sit in the host, not in this feature's container. They are listed here so they are reviewed with the loop change; split them out if the owner prefers.
- **Watch gates not run.** `python3 scripts/agent-run.py watch-agent-gates` was not run for this round, because the changes were not a BUILD_PLAN agent step and it can autofix files.
- **Nothing is committed.** The changes are in the working tree on `fix/phone-sw-cache-ci`.

## Notes

- The loop never taps the UI, never starts or stops the Iris host, and never runs `pnpm sync:apps`, `pnpm typecheck`, or `tsc -b`. Its probe launches the app on each device, one at a time, and reads the WebView through a forward that is removed afterwards.
- Edits are inside the Iris repository only. The loop writes into `apps/phone/android/app/src/main/assets/public/` (git-ignored copies of `www`) and `apps/phone/android/app/build/` (git-ignored).
- The Gradle profile runs used a marker file in the bundle copy and removed it. The next loop run rebuilt the APK without it, and its verify stage confirmed no extra entries.
- The configuration cache is set on the loop's Gradle command only. `android/gradle.properties` is unchanged.
