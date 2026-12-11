fn main() {
    // Declaring the app's commands makes Tauri generate an `allow-<command>` permission for each one.
    // Capabilities/default.json grants the ones the Iris web UI calls. Without this declaration the
    // remote Iris page is rejected with "Command <name> not allowed by ACL".
    let manifest = tauri_build::AppManifest::new().commands(&[
        "capture_active_window",
        "launch_script",
        "dictate_start",
        "dictate_push",
        "dictate_stop",
        "open_external",
        "open_chat_url",
        "open_local_file",
        "install_update",
        "save_file_dialog",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("failed to run tauri-build");
}
