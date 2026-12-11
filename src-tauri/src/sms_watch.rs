use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_notification::NotificationExt;

use crate::{adb_shell, parse_sms_rows, SmsRow};

const POLL_INTERVAL: Duration = Duration::from_secs(6);
const MAX_EVENT_ROWS: usize = 5;
const BODY_PREVIEW_LIMIT: usize = 180;

#[derive(Default)]
pub struct SmsWatchState {
    inner: Arc<Mutex<WatchInner>>,
}

#[derive(Default)]
struct WatchInner {
    generation: u64,
    serial: Option<String>,
    since: i64,
    notify: bool,
    preview: bool,
    lang: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct SmsEvent {
    rows: Vec<SmsRow>,
    count: u32,
}

#[tauri::command]
pub fn start_sms_watch(
    app: AppHandle,
    state: State<'_, SmsWatchState>,
    serial: String,
    since: i64,
    notify: bool,
    preview: bool,
    lang: String,
) {
    let generation = {
        let mut inner = state.inner.lock().unwrap();
        inner.generation += 1;
        inner.serial = Some(serial.clone());
        inner.since = since;
        inner.notify = notify;
        inner.preview = preview;
        inner.lang = lang;
        inner.generation
    };

    let shared = Arc::clone(&state.inner);
    thread::spawn(move || watch_loop(app, shared, generation, serial));
}

#[tauri::command]
pub fn stop_sms_watch(state: State<'_, SmsWatchState>) {
    let mut inner = state.inner.lock().unwrap();
    inner.generation += 1;
    inner.serial = None;
}

#[tauri::command]
pub fn update_sms_watch(
    state: State<'_, SmsWatchState>,
    notify: bool,
    preview: bool,
    lang: String,
) {
    let mut inner = state.inner.lock().unwrap();
    inner.notify = notify;
    inner.preview = preview;
    inner.lang = lang;
}

#[tauri::command]
pub fn show_sms_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    match app.notification().builder().title(title).body(body).show() {
        Ok(()) => Ok(()),
        Err(error) => {
            eprintln!("[sms] notification failed: {error}");
            Err(error.to_string())
        }
    }
}

fn watch_loop(app: AppHandle, shared: Arc<Mutex<WatchInner>>, generation: u64, serial: String) {
    loop {
        let since = {
            let inner = shared.lock().unwrap();
            if inner.generation != generation {
                return;
            }
            inner.since
        };

        if let Ok((rows, count)) = poll_new_sms(&serial, since) {
            let latest = rows.first().map(|row| row.date).unwrap_or(since);
            let (notify, preview, lang) = {
                let mut inner = shared.lock().unwrap();
                if inner.generation != generation {
                    return;
                }
                if count > 0 {
                    inner.since = inner.since.max(latest);
                }
                (inner.notify, inner.preview, inner.lang.clone())
            };

            if count > 0 {
                if notify {
                    send_os_notification(&app, &rows, count, preview, &lang);
                }
                let _ = app.emit("sms-received", SmsEvent { rows, count });
            }
        }

        for _ in 0..POLL_INTERVAL.as_millis() as u64 / 250 {
            thread::sleep(Duration::from_millis(250));
            let inner = shared.lock().unwrap();
            if inner.generation != generation {
                return;
            }
        }
    }
}

fn poll_new_sms(serial: &str, since: i64) -> Result<(Vec<SmsRow>, u32), String> {
    let text = adb_shell(
        serial,
        &format!(
            "content query --uri content://sms --projection _id:address:body:date:read:type --where 'type = 1 AND date > {since}'"
        ),
    )?;

    if text.contains("SecurityException") || text.contains("Permission Denial") {
        return Err(text.trim().to_string());
    }

    let mut rows = parse_sms_rows(&text);
    let count = rows.len() as u32;
    rows.truncate(MAX_EVENT_ROWS);

    Ok((rows, count))
}

fn send_os_notification(
    app: &AppHandle,
    rows: &[SmsRow],
    count: u32,
    preview: bool,
    lang: &str,
) {
    let Some(newest) = rows.first() else {
        return;
    };

    let (title, body) = if preview {
        let mut body = condense(&newest.body, BODY_PREVIEW_LIMIT);
        if count > 1 {
            if lang == "en" {
                body.push_str(&format!(" (+{} more)", count - 1));
            } else {
                body.push_str(&format!("（另有 {} 条）", count - 1));
            }
        }
        (sender_label(&newest.address), body)
    } else if lang == "en" {
        (
            "New SMS".to_string(),
            "Open vivo-connector to view".to_string(),
        )
    } else {
        ("新短信".to_string(), "打开 vivo-connector 查看".to_string())
    };

    if let Err(error) = app.notification().builder().title(title).body(body).show() {
        eprintln!("[sms] notification failed: {error}");
    }
}

fn sender_label(address: &str) -> String {
    let name = match address {
        "10086" => Some("中国移动"),
        "10010" => Some("中国联通"),
        "10000" => Some("中国电信"),
        "95555" => Some("招商银行"),
        "95588" => Some("工商银行"),
        "95533" => Some("建设银行"),
        "95566" => Some("中国银行"),
        "95599" => Some("农业银行"),
        "95511" => Some("平安银行"),
        "95559" => Some("交通银行"),
        "95561" => Some("兴业银行"),
        "95568" => Some("民生银行"),
        _ => None,
    };

    name.unwrap_or(address).to_string()
}

fn condense(body: &str, limit: usize) -> String {
    let text = body.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() <= limit {
        return text;
    }
    let mut shortened: String = text.chars().take(limit.saturating_sub(1)).collect();
    shortened.push('…');
    shortened
}
