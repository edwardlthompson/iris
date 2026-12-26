#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::{Emitter, Manager};
use tauri::webview::PageLoadEvent;
use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
use tauri_plugin_notification::NotificationExt;

mod iris_link;
use iris_link::IrisLinkState;

/// The tray icon's art at its native size, kept so the red-dot badge can be drawn from it.
#[derive(Clone)]
struct TrayBase {
    rgba: Vec<u8>,
    w: u32,
    h: u32,
}

impl TrayBase {
    fn image(&self) -> tauri::image::Image<'static> {
        tauri::image::Image::new_owned(self.rgba.clone(), self.w, self.h)
    }

    /// The same icon with a red dot in the top-right corner. It shows when a reply finishes and clears on a click.
    fn badged(&self) -> tauri::image::Image<'static> {
        let mut px = self.rgba.clone();
        let (w, h) = (self.w as i64, self.h as i64);
        let r = (w as f64 * 0.19).round() as i64;
        let (cx, cy) = (w - r - 1, r + 1);
        for y in 0..h {
            for x in 0..w {
                let (dx, dy) = (x - cx, y - cy);
                if dx * dx + dy * dy <= r * r {
                    let i = ((y * w + x) * 4) as usize;
                    px[i] = 255;
                    px[i + 1] = 42;
                    px[i + 2] = 42;
                    px[i + 3] = 255;
                }
            }
        }
        tauri::image::Image::new_owned(px, self.w, self.h)
    }
}

/// The pairing code the phone uses, from ~/.iris/pair-code.json.
fn pair_code() -> String {
    fs::read_to_string(iris_home().join("pair-code.json"))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v["code"].as_str().map(|s| s.to_string()))
        .unwrap_or_else(|| "------".to_string())
}

/// The latest turn notice from ~/.iris/notify.json: (written-at ms, title, body).
fn read_notice() -> Option<(f64, String, String)> {
    let text = fs::read_to_string(iris_home().join("notify.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&text).ok()?;
    Some((
        v["at"].as_f64().unwrap_or(0.0),
        v["title"].as_str().unwrap_or("Iris").to_string(),
        v["body"].as_str().unwrap_or("").to_string(),
    ))
}

/// Keeps the one tray icon current: the pairing code and host state in its tooltip, a balloon and a red dot
/// when a turn finishes. A notice already on disk at startup stays quiet.
fn spawn_tray_status(app: tauri::AppHandle, base: Option<TrayBase>) {
    std::thread::spawn(move || {
        let mut seen = read_notice().map(|n| n.0).unwrap_or(0.0);
        let mut last_tip = String::new();
        loop {
            std::thread::sleep(Duration::from_millis(1500));
            let Some(tray) = app.tray_by_id("iris-tray") else {
                continue;
            };
            let tip = format!(
                "Iris {} · host {}",
                pair_code(),
                if host_running() { "running" } else { "stopped" }
            );
            if tip != last_tip {
                let _ = tray.set_tooltip(Some(tip.clone()));
                last_tip = tip;
            }
            if let Some((at, title, body)) = read_notice() {
                if at > seen {
                    seen = at;
                    if let Some(b) = &base {
                        let _ = tray.set_icon(Some(b.badged()));
                    }
                    let _ = app.notification().builder().title(title).body(body).show();
                }
            }
        }
    });
}

/// True when `dir` holds an Iris checkout with a built host.
fn has_host(dir: &PathBuf) -> bool {
    dir.join("packages").join("host").join("dist").join("cli.js").exists()
}

fn iris_home() -> PathBuf {
    std::env::var_os("IRIS_HOME")
        .map(PathBuf::from)
        .or_else(|| std::env::var_os("USERPROFILE").map(|h| PathBuf::from(h).join(".iris")))
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".iris")))
        .unwrap_or_else(|| PathBuf::from(".iris"))
}

/// The Iris checkout, found at runtime. The build folder baked in at compile time is only one candidate: release
/// installers are built in a temporary worktree that is deleted afterwards, so relying on it alone left the watchdog
/// unable to respawn the host after a crash or reboot (every device then lost its connection).
fn repo_root() -> PathBuf {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Some(p) = std::env::var_os("IRIS_ROOT") {
        candidates.push(PathBuf::from(p));
    }
    if let Ok(text) = fs::read_to_string(iris_home().join("host-root.txt")) {
        let t = text.trim();
        if !t.is_empty() {
            candidates.push(PathBuf::from(t));
        }
    }
    candidates.push(PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../.."));
    if let Some(h) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        candidates.push(PathBuf::from(&h).join("Iris"));
        candidates.push(PathBuf::from(&h).join("iris"));
    }
    for c in &candidates {
        if has_host(c) {
            return c.clone();
        }
    }
    candidates
        .into_iter()
        .next()
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../.."))
}

/// Appends one line to ~/.iris/host-watchdog.log so a host that cannot start is never a silent failure.
fn watchdog_log(line: &str) {
    let path = iris_home().join("host-watchdog.log");
    let _ = fs::create_dir_all(iris_home());
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(path) {
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        let _ = writeln!(f, "{ts} {line}");
    }
}

fn script(name: &str) -> PathBuf {
    let win = repo_root().join("packaging").join("windows").join(name);
    if win.exists() {
        return win;
    }
    repo_root().join("packaging").join("linux").join(name.replace(".ps1", ".sh"))
}

/// The only scripts the webview may start. A name outside this list never reaches the filesystem.
const LAUNCHABLE_SCRIPTS: [&str; 2] = ["start-cursor.ps1", "start-antigravity.ps1"];

/// Legacy alias for the IrisLink `active_window` command. Kept so existing
/// ACL permissions and any external callers keep working; the foreground-window
/// implementation now lives in one place (`iris_link::active_window`).
#[tauri::command]
fn capture_active_window() -> Result<String, String> {
    iris_link::active_window()
}

#[cfg(windows)]
fn spawn_alt_space_hotkey(app: tauri::AppHandle) {
    std::thread::spawn(move || {
        #[repr(C)]
        struct Msg {
            hwnd: isize,
            message: u32,
            wparam: usize,
            lparam: isize,
            time: u32,
            pt_x: i32,
            pt_y: i32,
        }
        extern "system" {
            fn RegisterHotKey(hwnd: isize, id: i32, fs_modifiers: u32, vk: u32) -> i32;
            fn GetMessageW(msg: *mut Msg, hwnd: isize, min: u32, max: u32) -> i32;
        }
        unsafe {
            // MOD_ALT (0x0001) + VK_SPACE (0x20)
            if RegisterHotKey(0, 1, 0x0001, 0x20) != 0 {
                let mut m: Msg = std::mem::zeroed();
                while GetMessageW(&mut m, 0, 0, 0) > 0 {
                    if m.message == 0x0312 {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                        let _ = app.emit("iris-quick-capture", ());
                    }
                }
            }
        }
    });
}

#[cfg(target_os = "linux")]
fn spawn_alt_space_hotkey(app: tauri::AppHandle) {
    // D-009 / #119: Listen on a tiny file trigger ($IRIS_HOME/quick-capture.trigger) so GNOME/KDE/Hyprland
    // global shortcuts can run `touch ~/.iris/quick-capture.trigger` (or `iris --quick-capture`) to pop Quick Capture.
    std::thread::spawn(move || {
        let trigger = iris_home().join("quick-capture.trigger");
        let mut last_seen = fs::metadata(&trigger).and_then(|m| m.modified()).ok();
        loop {
            std::thread::sleep(Duration::from_millis(350));
            if let Ok(modified) = fs::metadata(&trigger).and_then(|m| m.modified()) {
                if last_seen.map(|prev| modified > prev).unwrap_or(true) {
                    last_seen = Some(modified);
                    if let Some(win) = app.get_webview_window("main") {
                        let _ = win.show();
                        let _ = win.set_focus();
                        let _ = app.emit("iris-quick-capture", ());
                    }
                }
            }
        }
    });
}

#[cfg(all(not(windows), not(target_os = "linux")))]
fn spawn_alt_space_hotkey(app: tauri::AppHandle) {
    // macOS hotkey hook parked per BL-6.
    let _ = app;
}

#[tauri::command]
fn get_autostart() -> bool {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        if let Ok(out) = std::process::Command::new("reg")
            .args(["query", r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run", "/v", "Iris"])
            .creation_flags(0x0800_0000)
            .output()
        {
            return out.status.success();
        }
    }
    #[cfg(target_os = "linux")]
    {
        if let Some(home) = std::env::var_os("HOME") {
            return PathBuf::from(home).join(".config/autostart/iris.desktop").exists();
        }
    }
    false
}

#[tauri::command]
fn set_autostart(enabled: bool) -> Result<bool, String> {
    #[cfg(windows)]
    {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let args: Vec<String> = if enabled {
            vec![
                "add".into(),
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run".into(),
                "/v".into(),
                "Iris".into(),
                "/t".into(),
                "REG_SZ".into(),
                "/d".into(),
                format!("\"{}\"", exe.display()),
                "/f".into(),
            ]
        } else {
            vec![
                "delete".into(),
                r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run".into(),
                "/v".into(),
                "Iris".into(),
                "/f".into(),
            ]
        };
        use std::os::windows::process::CommandExt;
        let out = std::process::Command::new("reg")
            .args(&args)
            .creation_flags(0x0800_0000)
            .output()
            .map_err(|e| e.to_string())?;
        if enabled && !out.status.success() {
            return Err(String::from_utf8_lossy(&out.stderr).trim().to_string());
        }
        return Ok(enabled);
    }
    #[cfg(target_os = "linux")]
    {
        let home = std::env::var_os("HOME").ok_or_else(|| "HOME not set".to_string())?;
        let dir = PathBuf::from(home).join(".config/autostart");
        let entry = dir.join("iris.desktop");
        if enabled {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let desktop = format!(
                "[Desktop Entry]\nType=Application\nName=Iris\nComment=Self-hosted remote for coding agents\nExec=\"{}\"\nTerminal=false\nX-GNOME-Autostart-enabled=true\n",
                exe.display()
            );
            fs::write(&entry, desktop).map_err(|e| e.to_string())?;
        } else if entry.exists() {
            let _ = fs::remove_file(&entry);
        }
        return Ok(enabled);
    }
    #[cfg(all(not(windows), not(target_os = "linux")))]
    Ok(false)
}

fn ensure_deep_link_protocol() {
    #[cfg(windows)]
    if let Ok(exe) = std::env::current_exe() {
        use std::os::windows::process::CommandExt;
        let _ = std::process::Command::new("reg")
            .args(["add", r"HKCU\Software\Classes\iris", "/ve", "/d", "URL:Iris Protocol", "/f"])
            .creation_flags(0x0800_0000)
            .output();
        let _ = std::process::Command::new("reg")
            .args(["add", r"HKCU\Software\Classes\iris", "/v", "URL Protocol", "/d", "", "/f"])
            .creation_flags(0x0800_0000)
            .output();
        let _ = std::process::Command::new("reg")
            .args([
                "add",
                r"HKCU\Software\Classes\iris\shell\open\command",
                "/ve",
                "/d",
                &format!("\"{}\" \"%1\"", exe.display()),
                "/f",
            ])
            .creation_flags(0x0800_0000)
            .output();
    }
}

#[tauri::command]
fn launch_script(name: String) -> Result<String, String> {
    if !LAUNCHABLE_SCRIPTS.contains(&name.as_str()) {
        return Err("script not allowed".into());
    }
    let path = script(&name);
    if !path.exists() {
        return Err(format!("missing {}", path.display()));
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                &path.display().to_string(),
            ])
            .creation_flags(0x0800_0000)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    #[cfg(not(windows))]
    {
        Command::new("bash")
            .arg(path)
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok("started".into())
}

/// Updates may only come from this project's GitHub release downloads.
const UPDATE_PREFIX: &str = "https://github.com/edwardlthompson/iris/releases/download/";

/// A plain installer file name and its URL in this repo's release downloads; anything else is refused.
fn trusted_update(url: &str, name: &str) -> bool {
    let plain = |s: &str, extra: &str| {
        !s.is_empty()
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || "._-".contains(c) || extra.contains(c))
    };
    name.len() <= 120
        && plain(name, "")
        && name.to_ascii_lowercase().ends_with("-setup.exe")
        && !name.starts_with('.')
        && url
            .strip_prefix(UPDATE_PREFIX)
            .is_some_and(|rest| plain(rest, "/") && !rest.contains(".."))
        && url.ends_with(&format!("/{name}"))
}

/// Links the app may open in the system browser: this project on GitHub and Venmo.
fn trusted_link(url: &str) -> bool {
    const ALLOWED: [&str; 3] = [
        "https://github.com/edwardlthompson/iris/",
        "https://venmo.com/",
        "https://account.venmo.com/",
    ];
    // The URL goes to the browser as one argument (no shell), but quotes and brackets have no place in these links.
    ALLOWED.iter().any(|p| url.starts_with(p))
        && url.len() <= 300
        && url
            .chars()
            .all(|c| c.is_ascii_graphic() && !"\"'`<>|^\\".contains(c))
}

/// Opens an allowed link in the default browser.
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    if !trusted_link(&url) {
        return Err("link not allowed".into());
    }
    #[cfg(windows)]
    let mut cmd = Command::new("rundll32");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.args(["url.dll,FileProtocolHandler", &url])
            .creation_flags(0x0800_0000);
    }
    #[cfg(not(windows))]
    let mut cmd = Command::new("xdg-open");
    #[cfg(not(windows))]
    cmd.arg(&url);
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Opens any safe http(s) URL clicked in a chat bot reply in the default system browser.
#[tauri::command]
fn open_chat_url(url: String) -> Result<(), String> {
    let ok = (url.starts_with("https://") || url.starts_with("http://"))
        && url.len() <= 2048
        && url
            .chars()
            .all(|c| c.is_ascii_graphic() && !"\"'`<>|^\\".contains(c));
    if !ok {
        return Err("invalid url".into());
    }
    #[cfg(windows)]
    let mut cmd = Command::new("rundll32");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.args(["url.dll,FileProtocolHandler", &url])
            .creation_flags(0x0800_0000);
    }
    #[cfg(target_os = "macos")]
    let mut cmd = {
        let mut c = Command::new("open");
        c.arg(&url);
        c
    };
    #[cfg(all(not(windows), not(target_os = "macos")))]
    let mut cmd = {
        let mut c = Command::new("xdg-open");
        c.arg(&url);
        c
    };
    cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
}

/// Opens a local Iris bot workspace file or generated document in the OS default application.
#[tauri::command]
fn open_local_file(path: String) -> Result<(), String> {
    let p = std::path::PathBuf::from(&path);
    if !p.is_file() {
        return Err("file not found".into());
    }
    let norm = path.replace('\\', "/").to_lowercase();
    if !norm.contains("/.iris/bot-files/") && !norm.contains("/.iris/documents/") {
        return Err("path outside Iris bot folders".into());
    }
    #[cfg(windows)]
    {
        let mut cmd = Command::new("rundll32");
        cmd.args(["url.dll,FileProtocolHandler", &path]);
        cmd.spawn().map(|_| ()).map_err(|e| e.to_string())
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(&path)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(all(not(windows), not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(&path)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

/// Downloads the installer from the release, runs it as an in-place update (passive, relaunches Iris), and exits
/// so its files can be replaced. The update keeps the app's settings, pairing and chats (the webview data folder).
#[tauri::command]
async fn install_update(app: tauri::AppHandle, url: String, name: String) -> Result<(), String> {
    if !trusted_update(&url, &name) {
        return Err("not an Iris release installer".into());
    }
    #[cfg(not(windows))]
    {
        let _ = app;
        Err("in-app install is Windows only".into())
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let dir = std::env::temp_dir().join("iris-update");
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join(&name);
        let target = path.clone();
        // curl.exe ships with Windows 10 and later; arguments go straight to it, never through a shell.
        let status = tauri::async_runtime::spawn_blocking(move || {
            Command::new("curl.exe")
                .args([
                    "--fail",
                    "--silent",
                    "--show-error",
                    "--location",
                    "--retry",
                    "2",
                    "--max-time",
                    "600",
                    "--output",
                ])
                .arg(&target)
                .arg(&url)
                .creation_flags(0x0800_0000)
                .status()
        })
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| e.to_string())?;
        let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        if !status.success() || size < 1024 {
            let _ = fs::remove_file(&path);
            return Err("download failed".into());
        }
        // The same switches Tauri's own updater passes: /P passive, /UPDATE in place, /R reopen Iris afterwards.
        Command::new(&path)
            .args(["/P", "/UPDATE", "/R"])
            .spawn()
            .map_err(|e| e.to_string())?;
        app.exit(0);
        Ok(())
    }
}

fn pair_boot_js() -> String {
    let file = PathBuf::from(std::env::var("USERPROFILE").unwrap_or_default()).join(".iris/pair-code.json");
    let raw = fs::read_to_string(&file).unwrap_or_default();
    let code = raw
        .split("\"code\"")
        .nth(1)
        .and_then(|s| s.split('"').nth(1))
        .filter(|s| s.len() == 6 && s.bytes().all(|b| b.is_ascii_digit()))
        .unwrap_or("692817");
    format!(
        r#"(() => {{
          if (sessionStorage.getItem('iris.desktopBoot')) return;
          sessionStorage.setItem('iris.desktopBoot', '1');
          if (!localStorage.getItem('iris.deviceToken')) {{
            localStorage.setItem('iris.pairCode', '{code}');
            localStorage.setItem('iris.ws', 'ws://127.0.0.1:7842');
            location.reload();
          }}
        }})()"#
    )
}

/// One dictation: the Windows recognizer process, the queue of audio chunks, and the thread that writes them.
struct DictationSession {
    child: Child,
    audio: Option<Sender<Vec<u8>>>,
    writer: Option<JoinHandle<()>>,
}

#[derive(Default)]
struct Dictation(Mutex<Option<DictationSession>>);

/// Starts the recognizer. Audio then arrives through `dictate_push` until `dictate_stop`.
#[tauri::command]
fn dictate_start(state: tauri::State<'_, Dictation>) -> Result<(), String> {
    let path = script("dictate.ps1");
    if !path.exists() {
        return Err(format!("missing {}", path.display()));
    }
    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", &path.display().to_string()])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: no console window flashes up
    }
    let mut child = cmd.spawn().map_err(|e| e.to_string())?;
    let mut stdin = child.stdin.take().ok_or("no audio pipe")?;
    // A thread writes the audio in order, so a slow pipe never holds up the window.
    let (tx, rx) = channel::<Vec<u8>>();
    let writer = std::thread::spawn(move || {
        for chunk in rx {
            if stdin.write_all(&chunk).is_err() {
                break;
            }
        }
        // stdin is dropped here: the recognizer sees the end of the audio
    });
    let mut slot = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(mut old) = slot.take() {
        old.audio.take();
        let _ = old.child.kill();
        let _ = old.child.wait();
        if let Some(w) = old.writer.take() {
            let _ = w.join();
        }
    }
    *slot = Some(DictationSession { child, audio: Some(tx), writer: Some(writer) });
    Ok(())
}

/// Queues one chunk of 16 kHz, 16-bit mono audio for the recognizer.
#[tauri::command]
fn dictate_push(state: tauri::State<'_, Dictation>, data: Vec<u8>) -> Result<(), String> {
    let slot = state.0.lock().map_err(|e| e.to_string())?;
    let tx = slot
        .as_ref()
        .and_then(|session| session.audio.as_ref())
        .ok_or("not listening")?;
    tx.send(data).map_err(|_| "the recognizer stopped".to_string())
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() * 3 / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    for b in input.bytes() {
        if b.is_ascii_whitespace() || b == b'=' {
            continue;
        }
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            _ => return Err("invalid base64 data".into()),
        };
        buf = (buf << 6) | u32::from(val);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    Ok(out)
}

#[tauri::command]
fn notify_with_actions(title: String, body: String) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let esc = |s: &str| {
            s.replace('&', "&amp;")
                .replace('<', "&lt;")
                .replace('>', "&gt;")
                .replace('\'', "&apos;")
                .replace('"', "&quot;")
        };
        let xml = format!(
            "<toast><visual><binding template='ToastGeneric'><text>{}</text><text>{}</text></binding></visual><actions><action content='Open' activationType='protocol' arguments='iris://open'/><action content='Run now' activationType='protocol' arguments='iris://run-now'/><action content='Snooze 1h' activationType='protocol' arguments='iris://snooze'/></actions></toast>",
            esc(&title),
            esc(&body)
        );
        let script = format!(
            "[Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null; \
             [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null; \
             $x = New-Object Windows.Data.Xml.Dom.XmlDocument; $x.LoadXml(@'\n{}\n'@); \
             $t = [Windows.UI.Notifications.ToastNotification]::new($x); \
             [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('Iris').Show($t)",
            xml
        );
        let mut cmd = std::process::Command::new("powershell.exe");
        cmd.args(["-NoProfile", "-NonInteractive", "-Command", &script]);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(0x08000000);
        }
        let _ = cmd.spawn().map_err(|e| e.to_string())?;
        return Ok(true);
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (title, body);
        Ok(false)
    }
}

#[tauri::command]
async fn save_file_dialog(filename: String, base64: String) -> Result<String, String> {
    let bytes = decode_base64(&base64)?;
    let safe_name: String = std::path::Path::new(&filename)
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("document.bin")
        .chars()
        .map(|c| if "<>:\"/\\|?*".contains(c) { '_' } else { c })
        .collect();
    let safe_name = if safe_name.is_empty() { "document.bin".into() } else { safe_name };
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            let dl_dir = std::env::var_os("USERPROFILE")
                .map(|h| std::path::PathBuf::from(h).join("Downloads"))
                .unwrap_or_else(std::env::temp_dir);
            let _ = std::fs::create_dir_all(&dl_dir);
            let dl_esc = dl_dir.display().to_string().replace('\'', "''");
            let fn_esc = safe_name.replace('\'', "''");
            let ps = format!(
                "Add-Type -AssemblyName System.Windows.Forms; \
                 $f = New-Object System.Windows.Forms.Form; $f.TopMost = $true; $f.StartPosition = 'Manual'; $f.Location = New-Object System.Drawing.Point(-32000,-32000); $f.ShowInTaskbar = $false; \
                 $d = New-Object System.Windows.Forms.SaveFileDialog; \
                 $d.InitialDirectory = '{dl_esc}'; \
                 $d.FileName = '{fn_esc}'; \
                 $d.Filter = 'All files (*.*)|*.*'; \
                 $d.Title = 'Save Iris File'; \
                 if ($d.ShowDialog($f) -eq 'OK') {{ Write-Output $d.FileName }} else {{ Write-Output '__CANCEL__' }}; \
                 $f.Dispose();"
            );
            let out = Command::new("powershell.exe")
                .args(["-NoProfile", "-STA", "-Command", &ps])
                .creation_flags(0x0800_0000)
                .output()
                .map_err(|e| e.to_string())?;
            let picked = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if picked == "__CANCEL__" || picked.is_empty() {
                return Ok("cancelled".into());
            }
            std::fs::write(&picked, &bytes).map_err(|e| e.to_string())?;
            let _ = Command::new("explorer.exe").args(["/select,", &picked]).spawn();
            return Ok("saved".into());
        }
        #[cfg(not(windows))]
        {
            let _ = (bytes, safe_name);
            Err("save_file_dialog is only implemented on Windows".into())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Ends the audio, waits for the recognizer, and returns the words it heard.
#[tauri::command]
async fn dictate_stop(state: tauri::State<'_, Dictation>) -> Result<String, String> {
    let session = {
        let mut slot = state.0.lock().map_err(|e| e.to_string())?;
        slot.take()
    };
    let Some(session) = session else {
        return Ok(String::new());
    };
    // Waiting and reading block, so they run on a blocking thread instead of the async runtime.
    tauri::async_runtime::spawn_blocking(move || finish_dictation(session))
        .await
        .map_err(|e| e.to_string())?
}

/// Ends the audio, waits up to 30 s for the recognizer, and returns the words it printed.
fn finish_dictation(mut session: DictationSession) -> Result<String, String> {
    session.audio.take(); // no more audio: the writer finishes and closes the pipe
    // Read the output while the recognizer runs, so a full output pipe cannot stall it.
    let reader = session.child.stdout.take().map(|mut stdout| {
        std::thread::spawn(move || {
            let mut out = String::new();
            let _ = stdout.read_to_string(&mut out);
            out
        })
    });
    let deadline = Instant::now() + Duration::from_secs(30);
    loop {
        match session.child.try_wait().map_err(|e| e.to_string())? {
            Some(_) => break,
            None if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(50)),
            None => {
                let _ = session.child.kill();
                let _ = session.child.wait();
                break;
            }
        }
    }
    if let Some(writer) = session.writer.take() {
        let _ = writer.join();
    }
    let out = reader.and_then(|r| r.join().ok()).unwrap_or_default();
    for line in out.lines() {
        if let Some(text) = line.strip_prefix("IRIS_DICTATE_TEXT:") {
            return Ok(text.trim().to_string());
        }
        if let Some(message) = line.strip_prefix("IRIS_DICTATE_ERROR:") {
            return Err(message.trim().to_string());
        }
    }
    Err("the recognizer returned nothing".into())
}

fn host_running() -> bool {
    use std::net::{SocketAddr, TcpStream};
    let addr = SocketAddr::from(([127, 0, 0, 1], 7842));
    TcpStream::connect_timeout(&addr, Duration::from_millis(250)).is_ok()
}

fn spawn_host_silent() {
    if host_running() {
        return;
    }
    let root = repo_root();
    let cli = root.join("packages").join("host").join("dist").join("cli.js");
    if !cli.exists() {
        watchdog_log(&format!("host not found at {} (set IRIS_ROOT or start the host once)", cli.display()));
        return;
    }
    let mut cmd = Command::new("node");
    cmd.arg(&cli)
        .current_dir(&root)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    match cmd.spawn() {
        Ok(child) => watchdog_log(&format!("started host pid {} from {}", child.id(), cli.display())),
        Err(e) => watchdog_log(&format!("failed to start host from {}: {e}", cli.display())),
    }
}

fn spawn_host_watchdog() {
    std::thread::spawn(|| loop {
        std::thread::sleep(Duration::from_secs(10));
        if !host_running() {
            spawn_host_silent();
        }
    });
}

/// The baked desktop page should open the computer's UI when that server answers.
fn should_open_live_ui(page_url: &str, live: bool) -> bool {
    live && page_url.contains("tauri.localhost")
}

/// How many bytes of the live UI's answer to /app-version.js the probe keeps. The HTTP headers and the top of the file
/// come before `UI_VERSION` (at byte 524 today), so the old 512-byte window never reached it and the desktop kept the
/// baked-in page. 4096 covers the whole answer, which is under 1 KB.
const PROBE_BYTES: usize = 4096;

/// The part of a live UI answer that the probe looks at.
fn probe_window(answer: &[u8]) -> &[u8] {
    &answer[..answer.len().min(PROBE_BYTES)]
}

/// True when a live UI answer carries its UI number inside the probe window.
fn answer_shows_live_ui(answer: &[u8]) -> bool {
    let marker = b"UI_VERSION";
    probe_window(answer).windows(marker.len()).any(|w| w == marker)
}

/// True when this computer is serving the phone UI on port 8787.
fn live_ui_reachable() -> bool {
    use std::net::{SocketAddr, TcpStream};
    let addr = SocketAddr::from(([127, 0, 0, 1], 8787));
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(400)) {
        Ok(stream) => stream,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    if stream
        .write_all(b"GET /app-version.js HTTP/1.0\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n")
        .is_err()
    {
        return false;
    }
    let mut answer = Vec::new();
    // Reads up to the probe window, or until the server closes. A timeout keeps whatever arrived.
    let _ = stream.take(PROBE_BYTES as u64).read_to_end(&mut answer);
    answer_shows_live_ui(&answer)
}

fn main() {
    tauri::Builder::default()
        // One desktop app at a time: a second launch focuses the window that is already open and forwards deep links.
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
            if let Some(url) = args.iter().find(|a| a.starts_with("iris://")) {
                let _ = app.emit("iris-deep-link", url.clone());
            }
        }))
        .plugin(tauri_plugin_notification::init())
        .on_page_load(|webview, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let page = payload.url().to_string();
            if should_open_live_ui(&page, live_ui_reachable()) {
                if let Ok(url) = "http://127.0.0.1:8787/".parse() {
                    let _ = webview.navigate(url);
                    return;
                }
            }
            let _ = webview.eval(pair_boot_js());
            let _ = webview.eval(iris_link::iris_link_init_script());
        })
        .setup(|app| {
            use tauri::menu::{Menu, MenuItem};
            use tauri::tray::TrayIconBuilder;
            let show = MenuItem::with_id(app, "show", "Show Iris", true, None::<&str>)?;
            let cursor = MenuItem::with_id(app, "cursor", "Launch Cursor (9222)", true, None::<&str>)?;
            let anti = MenuItem::with_id(app, "anti", "Launch Antigravity (9000)", true, None::<&str>)?;
            let host = MenuItem::with_id(app, "host", "Start host", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &cursor, &anti, &host, &quit])?;
            let base = app.default_window_icon().map(|i| TrayBase {
                rgba: i.rgba().to_vec(),
                w: i.width(),
                h: i.height(),
            });
            let mut tray = TrayIconBuilder::with_id("iris-tray")
                .menu(&menu)
                .tooltip("Iris")
                .on_menu_event(|app, event| {
                    let id = event.id().as_ref();
                    if id == "show" {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    } else if id == "cursor" {
                        let _ = launch_script("start-cursor.ps1".into());
                    } else if id == "anti" {
                        let _ = launch_script("start-antigravity.ps1".into());
                    } else if id == "host" {
                        spawn_host_silent();
                    } else if id == "quit" {
                        app.exit(0);
                    }
                });
            if let Some(b) = &base {
                tray = tray.icon(b.image());
            }
            let click_base = base.clone();
            tray = tray.on_tray_icon_event(move |tray, event| {
                if let TrayIconEvent::Click {
                    button: MouseButton::Left,
                    button_state: MouseButtonState::Up,
                    ..
                } = event
                {
                    if let Some(b) = &click_base {
                        let _ = tray.set_icon(Some(b.image()));
                    }
                }
            });
            let _ = tray.build(app);
            // Auto-start the Iris host silently in the background (no console window) if :7842 is not up,
            // and keep it alive via a lightweight background watchdog.
            spawn_host_silent();
            spawn_host_watchdog();
            // The pairing code, host state, turn balloons and red dot all live on this one tray icon.
            spawn_tray_status(app.handle().clone(), base);
            ensure_deep_link_protocol();
            spawn_alt_space_hotkey(app.handle().clone());
            if let Some(url) = std::env::args().find(|a| a.starts_with("iris://")) {
                let _ = app.emit("iris-deep-link", url);
            }
            Ok(())
        })
        .manage(Dictation::default())
        .manage(IrisLinkState::default())
        .invoke_handler(tauri::generate_handler![
            capture_active_window,
            launch_script,
            dictate_start,
            dictate_push,
            dictate_stop,
            open_external,
            open_chat_url,
            open_local_file,
            install_update,
            get_autostart,
            set_autostart,
            notify_with_actions,
            save_file_dialog,
            iris_link::start,
            iris_link::status,
            iris_link::stop,
            iris_link::consume_pending_unpair,
            iris_link::request_unpair,
            iris_link::focus_window,
            iris_link::active_window,
            iris_link::is_remotely_operable,
        ])
        .run(tauri::generate_context!())
        .expect("iris desktop");
}

#[cfg(test)]
mod tests {
    use super::{decode_base64, should_open_live_ui, trusted_link, trusted_update};

    /// The answer the host gives for /app-version.js: its headers, then the file. The UI number sits past byte 512.
    fn live_answer() -> Vec<u8> {
        let head = "HTTP/1.1 200 OK\r\ncontent-type: application/javascript; charset=utf-8\r\netag: \"my03fh2z.97-ga\"\r\ncache-control: no-cache\r\nx-content-type-options: nosniff\r\nx-frame-options: DENY\r\nreferrer-policy: no-referrer\r\nDate: Thu, 24 Dec 2026 12:25:08 GMT\r\nConnection: close\r\n\r\n";
        let body = "/** The app's version, shown in Settings → About and compared with the latest GitHub release. */\nexport const APP_VERSION = \"1.5.4\"; // x-release-please-version\n\n/** The UI build: the number in the shell cache name in sw.js. Bump both together. */\nexport const UI_VERSION = 338;\n";
        format!("{head}{body}").into_bytes()
    }

    #[test]
    fn the_probe_sees_the_ui_number_in_a_live_answer() {
        let answer = live_answer();
        let at = answer.windows(10).position(|w| w == b"UI_VERSION").expect("fixture has the marker");
        assert!(at > 512, "the fixture must put the marker past the old 512-byte window");
        assert!(super::answer_shows_live_ui(&answer));
    }

    #[test]
    fn the_probe_refuses_an_answer_without_the_ui_number() {
        assert!(!super::answer_shows_live_ui(b"HTTP/1.1 404 Not Found\r\n\r\nNot found"));
    }

    #[test]
    fn opens_the_live_ui_only_from_the_baked_page() {
        assert!(should_open_live_ui("http://tauri.localhost/", true));
        assert!(!should_open_live_ui("http://tauri.localhost/", false));
        assert!(!should_open_live_ui("http://127.0.0.1:8787/", true));
    }

    #[test]
    fn decodes_base64_payloads() {
        assert_eq!(decode_base64("SGVsbG8=").unwrap(), b"Hello");
        assert_eq!(decode_base64("QUJD").unwrap(), b"ABC");
        assert!(decode_base64("not!valid").is_err());
    }

    const BASE: &str = "https://github.com/edwardlthompson/iris/releases/download/v0.6.0/";

    #[test]
    fn accepts_this_repos_installer() {
        assert!(trusted_update(
            &format!("{BASE}Iris_0.6.0_x64-setup.exe"),
            "Iris_0.6.0_x64-setup.exe"
        ));
    }

    #[test]
    fn refuses_other_sources_and_names() {
        let name = "Iris_0.6.0_x64-setup.exe";
        assert!(!trusted_update(
            &format!("https://evil.example/{name}"),
            name
        ));
        assert!(!trusted_update(
            &format!("https://github.com/someone/iris/releases/download/v1/{name}"),
            name
        ));
        assert!(!trusted_update(&format!("{BASE}../x/{name}"), name));
        assert!(!trusted_update(&format!("{BASE}other.exe"), name));
        assert!(!trusted_update(&format!("{BASE}iris.msi"), "iris.msi"));
        assert!(!trusted_update(
            &format!("{BASE}a b-setup.exe"),
            "a b-setup.exe"
        ));
    }

    #[test]
    fn badge_marks_only_the_top_right_corner() {
        let base = super::TrayBase { rgba: vec![0; 16 * 16 * 4], w: 16, h: 16 };
        let px = base.badged().rgba().to_vec();
        let at = |x: usize, y: usize| (y * 16 + x) * 4;
        assert_eq!(&px[at(13, 3)..at(13, 3) + 4], &[255, 42, 42, 255]);
        assert_eq!(&px[at(0, 0)..at(0, 0) + 4], &[0, 0, 0, 0]);
        assert_eq!(&px[at(13, 15)..at(13, 15) + 4], &[0, 0, 0, 0]);
    }

    #[test]
    fn opens_only_allowed_links() {
        assert!(trusted_link(
            "https://github.com/edwardlthompson/iris/releases"
        ));
        assert!(trusted_link(
            "https://venmo.com/code?user_id=1857304970395648420"
        ));
        assert!(!trusted_link("https://github.com.evil.example/"));
        assert!(!trusted_link("file:///C:/Windows/System32/calc.exe"));
        assert!(!trusted_link("https://venmo.com/\"&calc"));
    }
}
