# Capacitor 8.6 → 9 Migration Plan (`apps/phone`)

Reference: https://capacitorjs.com/docs/updating/9-0

## Target Versions
- **Capacitor:** `9.x` (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`)
- **Android Gradle Plugin (AGP):** `9.4.1`
- **Gradle Wrapper:** `9.8.2`
- **SDK Levels:** `compileSdk 37`, `targetSdk 37`, `minSdk 26`
- **Release Optimization:** Enable R8 minification (`minifyEnabled true`) with keep rules for `IrisLinkPlugin`, `IrisLinkService`, and `ControlCrypto`.
- **Edge-to-Edge Insets:** Verify System Bars safe-area insets (`env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`) in `apps/phone/www/css/remote-a.css` under Android 15+/API 37 edge-to-edge defaults.

## Migration Steps
1. Run `pnpm --filter ./apps/phone exec cap migrate` on a feature branch.
2. Update `apps/phone/android/variables.gradle` (`minSdkVersion = 26`, `compileSdkVersion = 37`, `targetSdkVersion = 37`).
3. Update `apps/phone/android/build.gradle` AGP to `9.4.1` and `gradle-wrapper.properties` to `9.8.2`.
4. Add ProGuard/R8 keep rules for `com.edwardlthompson.iris.**` in `apps/phone/android/app/proguard-rules.pro`.
5. Run `./gradlew assembleDebug assembleRelease` and smoke on connected Android devices (`<phone-serial>`, `<tablet-serial>`, `b5214fc6`) verifying notifications, background link, `ACTION_CREATE_DOCUMENT` Save PNG, and safe-area insets.

## Acceptance criteria

- 🔲 `@capacitor/core`, `@capacitor/cli`, and `@capacitor/android` resolve to `9.x` in `apps/phone/package.json` and `pnpm-lock.yaml`
- 🔲 `apps/phone/android` builds with AGP `9.4.1`, Gradle Wrapper `9.8.2`, `compileSdk 37`, `targetSdk 37`, `minSdk 26`
- 🔲 Release build has R8 enabled with keep rules for `IrisLinkPlugin`, `IrisLinkService`, and `ControlCrypto`
- 🔲 Background link, notifications, and `ACTION_CREATE_DOCUMENT` Save PNG work on the test devices
- 🔲 Safe-area insets (`env(safe-area-inset-top)` / `env(safe-area-inset-bottom)`) are correct under edge-to-edge in `apps/phone/www/css/remote-a.css`

## Smoke scenario

1. _Given_ the phone app is built against Capacitor 9 and installed on a test device
2. _When_ the user pairs with the host, sends a prompt, and saves a PNG via the system save dialog
3. _Then_ the prompt round-trips, the PNG is saved, and the logcat shows no Capacitor or plugin errors

## Container map

| Layer | Path |
|-------|------|
| Config | `apps/phone/package.json`, `apps/phone/android/variables.gradle`, `apps/phone/android/build.gradle` |
| Native | `apps/phone/android/app/proguard-rules.pro`, `apps/phone/android/app/src/main/` |
| Web | `apps/phone/www/css/remote-a.css` |
| Tests | Gradle builds plus manual device smoke (see Tests) |

## Tests

- Automated: no — the migration is verified by an Android build and a device smoke run, not by unit tests.
- Coverage: build (debug and release) and device behavior (notifications, background link, SAF save, insets).

## Fallback validation

- Why tests are not feasible: the Capacitor and AGP upgrade changes the native build and runtime on Android, which needs a Gradle toolchain and physical devices; no unit test exercises those paths.
- Command: `bash scripts/verify.sh` (repo gates), then `cd apps/phone/android && ./gradlew assembleDebug assembleRelease`, then the device smoke scenario above on `<phone-serial>`, `<tablet-serial>`, and `b5214fc6`.
