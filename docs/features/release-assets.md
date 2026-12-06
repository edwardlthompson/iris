# Feature: release assets

> Built from `docs/features/_template.md`. Checklist markers: 🔲 open · ✅ done · ❌ blocked.
> The owner uploads the files. The script never uploads unless `--upload` is given.

## Acceptance criteria

- ✅ A release tag (`vMAJOR.MINOR.PATCH`) becomes two installers named for the in-app updater, `Iris-<version>-android.apk` and `Iris-<version>-windows-x64-setup.exe`, plus `SHA256SUMS.txt`. Any other tag is refused.
- ✅ The build runs from a clean checkout of the tag. The working tree is not built, and the repo is not changed. The version fields are set in the checkout only.
- ✅ The APK is signed with the release key. `apksigner verify` must pass before the build finishes.
- ✅ Only installers written by this build are used. Installers from earlier builds in the bundle folder are ignored.
- ✅ Nothing is uploaded unless `--upload` is given. Without it, the script prints the `gh release upload` command for the owner.
- ✅ The checkout is removed afterwards, also when the build fails. `--keep` keeps it for debugging.
- 🔲 The Windows installer is not code-signed, because no signing is configured in `apps/desktop/src-tauri/tauri.conf.json`. Windows may warn on first run.
- N/A: the primary CTA, empty and loading states, and i18n. This is a command-line tool.

## Smoke scenario

1. _Given_ tag `v0.7.0` exists locally, and this PC has JDK 21, the Android SDK with build-tools 36.1.0, the release key, and the Tauri NSIS cache
2. _When_ the owner runs `node scripts/release-assets.mjs --tag v0.7.0`
3. _Then_ `dist/release-assets` holds the APK, the installer and `SHA256SUMS.txt`, the checksums match the files, and the checkout is gone

## Container map

| Layer | Path |
|-------|------|
| Logic (pure, no I/O) | `scripts/release-assets-lib.mjs` |
| Orchestration | `scripts/release-assets.mjs` |
| Tests | `scripts/release-assets.test.mjs` |
| Wiring | root `package.json` `test` script (`node --test`) |

## Tests

- Automated: yes, `scripts/release-assets.test.mjs` (10 tests). The asset names are checked against `pickAsset` in `apps/phone/www/update-model.js`, so the build and the updater cannot drift apart.
- Coverage: the pure helpers. The build itself is run by hand on the build PC, because it needs the release key, the Android SDK and the Windows toolchain.

## Fallback validation

- Why the build is not in CI: the release key and the SDK exist only on the owner's PC.
- Command: `node --test scripts/release-assets.test.mjs`
- Full build, no upload: `node scripts/release-assets.mjs --tag v0.7.0`

## Build PC requirements

- JDK 21 at `C:/Program Files/Eclipse Adoptium/jdk-21.0.12.101-hotspot`, or pass `--java-home`.
- An Android SDK with build-tools, for `apksigner.bat`. The script looks in `ANDROID_HOME`, then `%LOCALAPPDATA%\Android\Sdk`.
- The release key at `~/.iris-release/iris-release.jks` with `keystore-password.txt`, or the `IRIS_UPLOAD_*` variables that `apps/phone/android/app/build.gradle` reads.
- `apps/phone/android/local.properties` for the SDK path. It is git-ignored, so the script copies it into the checkout.
- Rust, and the Tauri NSIS cache at `%LOCALAPPDATA%\tauri\NSIS`. With the cache in place, nothing is downloaded.
- Free commit memory. The Gradle daemon and Cargo both need it. On the v0.7.0 run, a small page file stopped the apksigner JVM from starting until the Gradle daemon stopped.

## Known limits

- The checkout is removed with the extended-length path prefix when git cannot delete it, because of the Windows path limit on `node_modules`.
- The build uses the code at the tag. Fixes that are not in the tag are not in the release.
- The work folder is `~/iris-rel` by default (`--work` changes it). A short path keeps `node_modules` under the Windows path limit.

## Definition of Done

- The tests pass, the build completes, the APK verifies, the checksums match, and the output names pass `pickAsset`.
- The owner runs the printed upload command.

## Notes

- Android versionCode is MAJOR × 10000 + MINOR × 100 + PATCH, so 0.7.0 is 700. The previous phone build was 504.
- The upload never replaces an asset that already exists, because `--clobber` is not used.
- Result for v0.7.0 (this pass): `Iris-0.7.0-android.apk` (4,205,828 bytes) and `Iris-0.7.0-windows-x64-setup.exe` (2,419,870 bytes), with `SHA256SUMS.txt`, in `dist/release-assets`. Nothing was uploaded.
- Decisions: `docs/DECISIONS.md`, S86-42 and S86-43.
