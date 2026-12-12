use std::fs;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use clipboard_win::{formats, get_clipboard, set_clipboard};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const POLL_INTERVAL: Duration = Duration::from_millis(1500);
const MAX_SYNC_CHARS: usize = 200_000;

#[derive(Default)]
pub struct ClipboardSyncState {
    running: Mutex<Option<Arc<AtomicBool>>>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ClipboardEvent {
    state: String,
    direction: Option<String>,
    preview: Option<String>,
    message: Option<String>,
    at: i64,
}

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as i64)
        .unwrap_or(0)
}

fn preview(text: &str) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut value: String = compact.chars().take(120).collect();
    if compact.chars().count() > 120 {
        value.push('…');
    }
    value
}

fn emit(
    app: &AppHandle,
    state: &str,
    direction: Option<&str>,
    text: Option<&str>,
    message: Option<String>,
) {
    let _ = app.emit(
        "clipboard-sync",
        ClipboardEvent {
            state: state.to_string(),
            direction: direction.map(str::to_string),
            preview: text.map(preview),
            message,
            at: now_ms(),
        },
    );
}

fn adb_push(serial: &str, local: &std::path::Path, remote: &str) -> Result<(), String> {
    let adb = crate::find_adb()?;
    let output = Command::new(adb)
        .args(["-s", serial, "push"])
        .arg(local)
        .arg(remote)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|error| format!("failed to run adb: {error}"))?;
    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

fn phone_clipboard_get(serial: &str) -> Result<String, String> {
    let mut text = crate::adb_shell(serial, "cmd clipboard get-text")?;
    let mut lower = text.to_lowercase();
    if lower.contains("can't find service")
        || lower.contains("unknown command")
        || lower.starts_with("error:")
    {
        text = crate::adb_shell(serial, "cmd clipboard get")?;
        lower = text.to_lowercase();
    }
    if lower.contains("can't find service") || lower.contains("unknown command") {
        return Err("this Android version does not expose the clipboard command".to_string());
    }
    if lower.contains("denying clipboard")
        || lower.contains("securityexception")
        || lower.contains("not in focus")
    {
        return Err(
            "the phone denied clipboard access; unlock it or keep the mirror open".to_string(),
        );
    }
    Ok(text.trim_end_matches(['\r', '\n']).to_string())
}

fn phone_clipboard_set(serial: &str, text: &str) -> Result<(), String> {
    if text.chars().count() > MAX_SYNC_CHARS {
        return Err("clipboard text is too large to sync".to_string());
    }

    let stamp = now_ms();
    let remote = format!("/data/local/tmp/vivo-connector-clipboard-{stamp}.txt");
    let local = std::env::temp_dir().join(format!("vivo-connector-clipboard-{stamp}.txt"));
    fs::write(&local, text).map_err(|error| format!("failed to write clipboard: {error}"))?;

    let push = adb_push(serial, &local, &remote);
    let _ = fs::remove_file(&local);
    push?;

    let mut result = crate::adb_shell(
        serial,
        &format!("cmd clipboard set-text \"$(cat {remote})\""),
    );
    if result.is_err() {
        result = crate::adb_shell(
            serial,
            &format!("cmd clipboard set --text \"$(cat {remote})\""),
        );
    }
    let _ = crate::adb_shell(serial, &format!("rm -f {remote}"));
    result.map(|_| ())
}

fn desktop_get() -> Result<String, String> {
    let mut last_error = String::new();
    for attempt in 0..5 {
        match get_clipboard(formats::Unicode) {
            Ok(value) => return Ok(value),
            Err(error) => last_error = error.to_string(),
        }
        if attempt < 4 {
            thread::sleep(Duration::from_millis(60));
        }
    }
    Err(format!("failed to read desktop clipboard: {last_error}"))
}

fn desktop_set(text: &str) -> Result<(), String> {
    let mut last_error = String::new();
    for attempt in 0..5 {
        match set_clipboard(formats::Unicode, text) {
            Ok(()) => return Ok(()),
            Err(error) => last_error = error.to_string(),
        }
        if attempt < 4 {
            thread::sleep(Duration::from_millis(60));
        }
    }
    Err(format!("failed to write desktop clipboard: {last_error}"))
}

fn sync_loop(app: AppHandle, serial: String, running: Arc<AtomicBool>) {
    let mut last_desktop = desktop_get().unwrap_or_default();
    let mut last_error = String::new();
    let mut last_error_at = 0i64;
    let mut last_phone = match phone_clipboard_get(&serial) {
        Ok(text) => text,
        Err(error) => {
            emit(&app, "error", None, None, Some(error.clone()));
            last_error = error;
            last_error_at = now_ms();
            String::new()
        }
    };
    emit(&app, "synced", None, None, None);

    while running.load(Ordering::SeqCst) {
        thread::sleep(POLL_INTERVAL);
        if !running.load(Ordering::SeqCst) {
            break;
        }

        let desktop = desktop_get().unwrap_or_default();
        let phone = match phone_clipboard_get(&serial) {
            Ok(text) => {
                last_error.clear();
                text
            }
            Err(error) => {
                let now = now_ms();
                if error != last_error || now - last_error_at > 10_000 {
                    emit(&app, "error", None, None, Some(error.clone()));
                    last_error = error;
                    last_error_at = now;
                }
                continue;
            }
        };

        if desktop != last_desktop && !desktop.trim().is_empty() && desktop != phone {
            match phone_clipboard_set(&serial, &desktop) {
                Ok(()) => {
                    last_phone = desktop.clone();
                    last_desktop = desktop.clone();
                    emit(&app, "synced", Some("toPhone"), Some(&desktop), None);
                }
                Err(error) => {
                    last_desktop = desktop;
                    emit(&app, "error", None, None, Some(error));
                }
            }
        } else if phone != last_phone && !phone.trim().is_empty() && phone != desktop {
            match desktop_set(&phone) {
                Ok(()) => {
                    last_desktop = phone.clone();
                    last_phone = phone.clone();
                    emit(&app, "synced", Some("toDesktop"), Some(&phone), None);
                }
                Err(error) => {
                    last_phone = phone;
                    emit(&app, "error", None, None, Some(error));
                }
            }
        } else {
            last_desktop = desktop;
            last_phone = phone;
        }
    }

    emit(&app, "off", None, None, None);
}

#[tauri::command]
pub async fn start_clipboard_sync(
    app: AppHandle,
    state: State<'_, ClipboardSyncState>,
    serial: String,
) -> Result<(), String> {
    let running = Arc::new(AtomicBool::new(true));
    let mut slot = state
        .running
        .lock()
        .map_err(|_| "clipboard state is unavailable".to_string())?;
    if let Some(previous) = slot.take() {
        previous.store(false, Ordering::SeqCst);
    }
    *slot = Some(Arc::clone(&running));
    drop(slot);

    let app = app.clone();
    thread::spawn(move || sync_loop(app, serial, running));
    Ok(())
}

#[tauri::command]
pub fn stop_clipboard_sync(state: State<'_, ClipboardSyncState>) {
    if let Ok(mut slot) = state.running.lock() {
        if let Some(running) = slot.take() {
            running.store(false, Ordering::SeqCst);
        }
    }
}

#[tauri::command]
pub async fn clipboard_sync_now(
    app: AppHandle,
    serial: String,
    direction: String,
) -> Result<(), String> {
    if direction == "toPhone" {
        let text = desktop_get()?;
        if text.trim().is_empty() {
            return Err("the desktop clipboard has no text".to_string());
        }
        phone_clipboard_set(&serial, &text)?;
        emit(&app, "synced", Some("toPhone"), Some(&text), None);
        return Ok(());
    }

    let text = phone_clipboard_get(&serial)?;
    if text.trim().is_empty() {
        return Err("the phone clipboard has no text".to_string());
    }
    desktop_set(&text)?;
    emit(&app, "synced", Some("toDesktop"), Some(&text), None);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_compacts_text() {
        assert_eq!(preview(" hello\n world "), "hello world");
        let long = "a".repeat(200);
        let value = preview(&long);
        assert_eq!(value.chars().count(), 121);
        assert!(value.ends_with('…'));
    }

    #[test]
    #[ignore = "touches the desktop clipboard"]
    fn desktop_clipboard_roundtrip() {
        let original = desktop_get().ok();
        desktop_set("vivo-connector clipboard test").unwrap();
        assert_eq!(
            desktop_get().unwrap(),
            "vivo-connector clipboard test"
        );
        if let Some(original) = original {
            desktop_set(&original).unwrap();
        }
    }
}
