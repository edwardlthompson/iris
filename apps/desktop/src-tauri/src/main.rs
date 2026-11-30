#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{channel, Sender};
use std::sync::Mutex;
use std::thread::JoinHandle;
use std::time::{Duration, Instant};
use tauri::Manager;
use tauri::webview::PageLoadEvent;

fn repo_root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..")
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
        Command::new("powershell")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                &path.display().to_string(),
            ])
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

fn main() {
    tauri::Builder::default()
        // One desktop app at a time: a second launch focuses the window that is already open and exits.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .on_page_load(|webview, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let _ = webview.eval(pair_boot_js());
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
            let mut tray = TrayIconBuilder::new()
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
                        let root = repo_root();
                        let _ = Command::new("pnpm")
                            .args(["--filter", "@iris/host", "start"])
                            .current_dir(root)
                            .spawn();
                    } else if id == "quit" {
                        app.exit(0);
                    }
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            let _ = tray.build(app);
            // Turn-finished balloons come from the Windows tray notifier. It exits at once if one is already running.
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                let notifier = script("iris-tray.ps1");
                if notifier.exists() {
                    let _ = Command::new("powershell")
                        .args(["-NoProfile", "-WindowStyle", "Hidden", "-ExecutionPolicy", "Bypass", "-File"])
                        .arg(notifier.display().to_string())
                        .creation_flags(0x0800_0000)
                        .spawn();
                }
            }
            Ok(())
        })
        .manage(Dictation::default())
        .invoke_handler(tauri::generate_handler![launch_script, dictate_start, dictate_push, dictate_stop])
        .run(tauri::generate_context!())
        .expect("iris desktop");
}
