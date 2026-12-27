//! Tauri plugin that exposes a Capacitor-compatible `IrisLink` interface
//! to the webview, so the phone UI's native-link.js works unchanged in
//! the desktop app.  Agents can then pair, send rungs, and control the
//! desktop shell remotely — exactly like the Android background link.

use std::sync::Mutex;
use tauri::{Emitter, Manager, State};

// ── State ───────────────────────────────────────────────────────────────

#[derive(Default)]
pub struct IrisLinkState {
    /// True while a remote agent holds the link.
    pub running: Mutex<bool>,
    /// The URL the agent is connected on (LAN / tunnel / loopback).
    pub url: Mutex<String>,
    /// Pending unpair flag set by the agent.
    pub pending_unpair: Mutex<bool>,
}

// ── Commands ────────────────────────────────────────────────────────────

/// Starts the remote link.  The agent supplies the rung URLs it can reach,
/// a device token, and an optional gist ID for sealed-address exchange.
#[tauri::command]
pub fn start(
    state: State<'_, IrisLinkState>,
    urls: Vec<String>,
    token: String,
    gist: String,
    app: tauri::AppHandle,
) -> Result<(), String> {
    if token.is_empty() || urls.is_empty() {
        return Err("missing token or urls".into());
    }
    let mut running = state.running.lock().map_err(|e| e.to_string())?;
    *running = true;
    drop(running);

    let mut url = state.url.lock().map_err(|e| e.to_string())?;
    *url = urls.first().cloned().unwrap_or_default();
    drop(url);

    // Persist the token so the webview knows it is paired.
    let _ = app.emit("iris-link-started", serde_json::json!({
        "urls": urls,
        "token": token,
        "gist": gist,
    }));

    Ok(())
}

/// Returns the current link status.
#[tauri::command]
pub fn status(state: State<'_, IrisLinkState>) -> Result<serde_json::Value, String> {
    let running = state.running.lock().map_err(|e| e.to_string())?;
    let url = state.url.lock().map_err(|e| e.to_string())?;
    Ok(serde_json::json!({
        "running": *running,
        "url": *url,
        "connected": *running,
    }))
}

/// Stops the remote link.
#[tauri::command]
pub fn stop(state: State<'_, IrisLinkState>) -> Result<(), String> {
    let mut running = state.running.lock().map_err(|e| e.to_string())?;
    *running = false;
    drop(running);
    let mut url = state.url.lock().map_err(|e| e.to_string())?;
    *url = String::new();
    Ok(())
}

/// Sets a flag so the webview clears the device token on next poll.
#[tauri::command]
pub fn consume_pending_unpair(state: State<'_, IrisLinkState>) -> Result<serde_json::Value, String> {
    let mut flag = state.pending_unpair.lock().map_err(|e| e.to_string())?;
    let pending = *flag;
    *flag = false;
    Ok(serde_json::json!({ "pending": pending }))
}

/// Requests the agent to unpair (sets the pending flag).
#[tauri::command]
pub fn request_unpair(state: State<'_, IrisLinkState>, app: tauri::AppHandle) -> Result<(), String> {
    let mut flag = state.pending_unpair.lock().map_err(|e| e.to_string())?;
    *flag = true;
    let _ = app.emit("iris-link-unpair", ());
    Ok(())
}

/// Brings the desktop window to the front and focuses it.
#[tauri::command]
pub fn focus_window(app: tauri::AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
    Ok(())
}

/// Returns true when the desktop app is remotely operable (always true in the Iris desktop shell).
#[tauri::command]
pub fn is_remotely_operable() -> Result<serde_json::Value, String> {
    Ok(serde_json::json!({ "operable": true, "platform": "desktop" }))
}

/// Returns the current active window title (Windows only).
#[tauri::command]
pub fn active_window() -> Result<String, String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        use std::process::Command;
        let script = "$t=(Add-Type -MemberDefinition '[DllImport(\"user32.dll\")]public static extern IntPtr GetForegroundWindow();[DllImport(\"user32.dll\")]public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int c);' -Name W -PassThru); $h=$t::GetForegroundWindow(); $sb=New-Object System.Text.StringBuilder 256; [void]$t::GetWindowText($h,$sb,256); $sb.ToString()";
        let out = Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", script])
            .creation_flags(0x0800_0000)
            .output()
            .map_err(|e| e.to_string())?;
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    }
    #[cfg(not(windows))]
    {
        Ok(String::new())
    }
}

// ── Plugin init ─────────────────────────────────────────────────────────

/// Injects a `window.Capacitor` shim so `native-link.js` finds
/// `Capacitor.Plugins.IrisLink` and routes calls through `__TAURI_INTERNALS__.invoke`.
pub fn iris_link_init_script() -> String {
    r#"
(() => {
  if (window.Capacitor?.Plugins?.IrisLink) return;
  const invoke = window.__TAURI_INTERNALS__?.invoke
              || window.__TAURI__?.invoke;
  if (!invoke) return;

  const call = (cmd, args) => invoke(cmd, args || {});

  window.Capacitor = window.Capacitor || {};
  window.Capacitor.isNativePlatform = () => true;
  window.Capacitor.Plugins = window.Capacitor.Plugins || {};
  window.Capacitor.Plugins.IrisLink = {
    start:     (a) => call('start',     a),
    stop:      ()   => call('stop'),
    status:    ()   => call('status'),
    consumePendingUnpair: () => call('consume_pending_unpair'),
    requestUnpair:      () => call('request_unpair'),
    focusWindow:        () => call('focus_window'),
    activeWindow:       () => call('active_window'),
    isRemotelyOperable: () => call('is_remotely_operable'),
    // No-ops for Android-only features the desktop does not implement.
    permissions:        () => Promise.resolve({ notifications: true, unrestricted: true }),
    requestNotifications: () => Promise.resolve(null),
    requestUnrestricted:  () => Promise.resolve(null),
    openAppSettings:      () => Promise.resolve(),
    vpn:                  () => Promise.resolve({ active: false }),
    speak:                () => Promise.reject('no native speech on desktop'),
    stopSpeaking:         () => Promise.resolve(),
    voices:               () => Promise.resolve({ voices: [] }),
    saveDocument:         (opts) => invoke('save_file_dialog', { filename: opts?.filename || 'document.bin', base64: opts?.base64 || '' }).then((r) => ({ saved: r !== 'cancelled', cancelled: r === 'cancelled', path: r })),
    saveImage:            (opts) => invoke('save_file_dialog', { filename: opts?.filename || 'image.png', base64: opts?.base64 || '' }).then((r) => ({ saved: r !== 'cancelled', cancelled: r === 'cancelled', path: r })),
    applyOtaUi:           () => Promise.reject('not supported'),
    installUpdate:        () => Promise.reject('use Tauri updater'),
  };
})();
"#
    .to_string()
}
