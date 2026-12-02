# Feature: app-updates

> Iris checks GitHub for a newer release at launch and every 24 hours. It asks before it downloads and installs one, keeps the user's data, and shows a one-time donate note after an update. Settings → About shows the version, the UI number, the changelog and Venmo. This is the Iris version of [donations-updates](donations-updates.md), which describes the template `examples/` apps.

## Acceptance criteria

- ✅ Launch check, then a check every 24 hours while the app runs. An hourly tick catches the 24-hour mark, and a return to the app does too, because a paused Android WebView does not run timers
- ✅ Source: `https://api.github.com/repos/edwardlthompson/iris/releases/latest`, with a 10 s timeout. Drafts, pre-releases, same or older versions, errors and offline all stay silent
- ✅ Newer release: **Install** (or **View release** when no installer fits this device) | **Later** | **What's new**. Nothing downloads before Install
- ✅ Later silences that version for 24 hours. A newer version still prompts
- ✅ Windows desktop: the Tauri `install_update` command downloads the `*-setup.exe` asset with `curl.exe` and runs it with `/P /UPDATE /R`, the same switches as Tauri's updater: passive, in place, reopen Iris. The app then exits
- ✅ Android: the `IrisLink.installUpdate` plugin method downloads the `*.apk` asset to the cache and opens the system installer through the FileProvider. If Iris may not install apps yet, it opens "Install unknown apps" first
- ✅ Linux desktop and browser: the asset or release page opens in the browser
- ✅ Downloads only from `https://github.com/edwardlthompson/iris/releases/download/…` with a plain file name. This is checked in JS, Rust and Java
- ✅ Data kept: the desktop installer updates in place and leaves the WebView2 data folder alone. Android keeps app data for a same-signature APK. The updater only writes `iris.update.*` keys
- ✅ One-time donate note (**No Thanks** | **Donate** → Venmo) on the first launch of a newer version. It does not show on a fresh install or after a downgrade. It also shows on an already-paired device coming from a build without the updater
- ✅ Donate never appears on the update prompt
- ✅ Settings → About: version (`APP_VERSION`), UI number (`UI_VERSION` = the `sw.js` shell cache number), GitHub releases changelog, Check for updates, and Donate (Venmo)

## Smoke scenario

1. _Given_ the app is at 0.5.0 and the latest release is v0.6.0 with `Iris_0.6.0_x64-setup.exe` / `iris-0.6.0.apk`
2. _When_ the app launches
3. _Then_ the update prompt shows. Install downloads and installs in place, and the next launch shows the donate note once

## Container map

| Layer  | Path |
|--------|------|
| Logic  | `apps/phone/www/update-model.js`, `apps/phone/www/app-version.js` |
| Fetch / prefs | `apps/phone/www/update-check.js` |
| View   | `apps/phone/www/update-ui.js`, About row in `settings-sheet.js` |
| Native | `apps/desktop/src-tauri/src/main.rs` (`install_update`, `open_external`); `apps/phone/android/.../IrisLinkPlugin.java` (`installUpdate`, `openUrl`), `UpdateSource.java` |
| Tests  | `apps/phone/src/update-{model,check,ui}.test.ts`; Rust `cargo test` in `apps/desktop/src-tauri`; `UpdateSourceTest.java` |
| Wiring | `boot.js` (`startUpdates()`, `onAbout`) |

## Tests

- Automated: yes. Run `pnpm test` (vitest), `cargo test` in `apps/desktop/src-tauri`, and `./gradlew testDebugUnitTest` in `apps/phone/android`

## Fallback validation

- Live install on a device or PC needs a release with real installer assets (see Notes). Command: `python3 scripts/agent-run.py watch-agent-gates --once --autofix --scope auto`

## Notes

- **Releases need installers attached.** v0.5.0 has only SBOM/VEX assets, so for now the prompt offers View release. Attach `Iris_X.Y.Z_x64-setup.exe` (Tauri NSIS) and `iris-X.Y.Z.apk` (signed, not `unsigned`/`debug`/`stub`) to each release to enable Install.
- **Android signature.** Android installs an APK over the existing app, keeping its data, only when both are signed with the same key. Sign every release APK with the same upload key ([android-signing](android-signing.md)).
- `APP_VERSION` is bumped by release-please (`extra-files`). Bump `UI_VERSION` with the `sw.js` cache name; a test keeps them equal.
