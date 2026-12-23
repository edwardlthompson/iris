# Tauri 2.14 bump plan (apps/desktop)

Status on 2026-12-23: the audit is done and the plan is written. The bump itself is blocked, because crates.io does not list a 2.14.x `tauri` crate yet.

## Audit (2026-12-23)

- Searched `apps/desktop/src-tauri` (Rust source, config and Cargo files) for the types the Tauri runtime release page lists as removed in `tauri-runtime-wry` 2.14.0 (12 Dec 2026): `WebviewMessage`, `ApplicationMessage`, `EventLoopWindowTargetMessage`, `Message::Webview`, `Message::Application`, `Message::EventLoopWindowTarget`, plus `Message::CreateWebview`, `Message::CreateWindow`, `Message::CreateRawWindow`, the macOS-only `Message::SetActivationPolicy` and `Message::SetDockVisibility`, and the new `Message::TaskWithEventLoop`.
- Result: no source or config file names any of them. The only hits are dependency lines in `Cargo.toml` and `Cargo.lock`.
- `Cargo.lock` already resolves `tauri-runtime-wry` 2.14.0 through `tauri` 2.13.1. So the runtime change is in the dependency graph already, and Iris's own code does not depend on the removed items.

## Version check (2026-12-23)

- `cargo info tauri@2` reports the newest 2.x on crates.io as 2.13.1. The newest overall is 3.0.0-alpha.7, which this plan does not target.
- Current pins: `tauri = "2.13.1"` (with the `tray-icon` feature), `tauri-build = "2.8.1"`, `tauri-plugin-notification = "2.8.1"`, `tauri-plugin-single-instance = "2"` (locked at 2.5.5).
- The release page does not name the `tauri` crate version that ships with 2.14.0. It names only `tauri-runtime` 2.13.0 and `tauri-utils` 2.11.0 as upgrades.

## Plan (run once crates.io lists a 2.14.x `tauri` crate)

1. Re-check with `cargo info tauri@2`. If the newest 2.x is still 2.13.1, stop and leave the row open.
2. Read the release notes for the `tauri` 2.14.x crate itself. The runtime page does not cover it.
3. Bump `tauri` and `tauri-build` in `apps/desktop/src-tauri/Cargo.toml`, plus any plugin whose version requirement excludes the new release. Run `cargo update -p tauri -p tauri-build` and review the `Cargo.lock` diff.
4. Run `cargo check` and `cargo test` with `--manifest-path apps/desktop/src-tauri/Cargo.toml`.
5. Build the installer into a scratch folder. Do not replace the installed desktop app, and do not stop the running desktop app, without the owner's yes.
6. Smoke check the features in use: the tray icon, single-instance handling, and notifications.

## Rollback

`apps/desktop/src-tauri/Cargo.toml` and `Cargo.lock` are both tracked. Restoring them from git returns the pins to 2.13.1.
