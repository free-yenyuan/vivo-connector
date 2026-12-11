use std::env;
use std::fs;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::Win32::Storage::FileSystem::GetLogicalDrives;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const POLL_INTERVAL: Duration = Duration::from_millis(350);

static NEXT_TRANSFER: AtomicU64 = AtomicU64::new(1);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LocalFile {
    name: String,
    path: String,
    is_dir: bool,
    size: u64,
    modified: i64,
}

#[derive(Serialize)]
pub struct LocalListing {
    path: String,
    parent: Option<String>,
    entries: Vec<LocalFile>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TransferStart {
    id: String,
    direction: String,
    name: String,
    bytes: u64,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TransferEvent {
    id: String,
    direction: String,
    name: String,
    bytes: u64,
    progress: u8,
    state: String,
    error: Option<String>,
}

#[tauri::command]
pub fn list_local_files(path: String) -> Result<LocalListing, String> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Ok(LocalListing {
            path: String::new(),
            parent: None,
            entries: list_drives(),
        });
    }

    let dir = PathBuf::from(trimmed);
    if !dir.is_dir() {
        return Err(format!("not a directory: {}", dir.display()));
    }

    let mut entries = Vec::new();
    let read = fs::read_dir(&dir).map_err(|error| format!("{}: {error}", dir.display()))?;

    for entry in read.flatten() {
        let file_path = entry.path();
        let metadata = match entry.metadata() {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };
        let name = entry.file_name().to_string_lossy().to_string();
        if name.is_empty() {
            continue;
        }

        entries.push(LocalFile {
            name,
            path: file_path.to_string_lossy().to_string(),
            is_dir: metadata.is_dir(),
            size: if metadata.is_file() { metadata.len() } else { 0 },
            modified: metadata
                .modified()
                .ok()
                .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
                .map(|duration| duration.as_millis() as i64)
                .unwrap_or(0),
        });
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let parent = if dir.parent().is_none() {
        Some(String::new())
    } else {
        dir.parent()
            .map(|value| value.to_string_lossy().to_string())
    };

    Ok(LocalListing {
        path: dir.to_string_lossy().to_string(),
        parent,
        entries,
    })
}

#[tauri::command]
pub fn default_local_dir() -> String {
    if let Ok(profile) = env::var("USERPROFILE") {
        let downloads = PathBuf::from(&profile).join("Downloads");
        if downloads.is_dir() {
            return downloads.to_string_lossy().to_string();
        }
        if Path::new(&profile).is_dir() {
            return profile;
        }
    }
    "C:\\".to_string()
}

#[tauri::command]
pub fn create_remote_dir(serial: String, parent: String, name: String) -> Result<(), String> {
    if !parent.starts_with("/sdcard") {
        return Err("only /sdcard paths are allowed".to_string());
    }

    let name = name.trim();
    if name.is_empty()
        || name == "."
        || name == ".."
        || name.contains('/')
        || name.contains('\\')
    {
        return Err("invalid folder name".to_string());
    }

    let path = format!("{}/{}", parent.trim_end_matches('/'), name);
    crate::adb_shell(&serial, &format!("mkdir -p {}", shell_quote(&path)))?;
    Ok(())
}

#[tauri::command]
pub fn start_push(
    app: AppHandle,
    serial: String,
    local_path: String,
    remote_dir: String,
) -> Result<TransferStart, String> {
    let local = PathBuf::from(&local_path);
    if !local.is_file() {
        return Err("local file not found".to_string());
    }
    if !remote_dir.starts_with("/sdcard") {
        return Err("only /sdcard paths are allowed".to_string());
    }

    let name = local
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| "invalid local file name".to_string())?
        .to_string();
    let remote = format!("{}/{}", remote_dir.trim_end_matches('/'), name);
    let bytes = fs::metadata(&local).map(|meta| meta.len()).unwrap_or(0);
    let id = next_transfer_id();
    let start = TransferStart {
        id: id.clone(),
        direction: "up".to_string(),
        name: name.clone(),
        bytes,
    };

    thread::spawn(move || {
        push_thread(app, id, serial, local, remote, name, bytes);
    });

    Ok(start)
}

#[tauri::command]
pub fn start_pull(
    app: AppHandle,
    serial: String,
    remote_path: String,
    local_dir: String,
) -> Result<TransferStart, String> {
    if !remote_path.starts_with("/sdcard") {
        return Err("only /sdcard paths are allowed".to_string());
    }

    let name = remote_path
        .trim_end_matches('/')
        .rsplit('/')
        .next()
        .filter(|value| !value.is_empty())
        .ok_or_else(|| "invalid remote file name".to_string())?
        .to_string();

    let local_dir = if local_dir.trim().is_empty() {
        PathBuf::from(default_local_dir())
    } else {
        PathBuf::from(local_dir)
    };
    fs::create_dir_all(&local_dir).map_err(|error| format!("{}: {error}", local_dir.display()))?;
    let target = local_dir.join(&name);
    let _ = fs::remove_file(&target);

    let bytes = crate::adb_shell(
        &serial,
        &format!("stat -c %s {}", shell_quote(&remote_path)),
    )
    .ok()
    .and_then(|value| value.trim().parse::<u64>().ok())
    .unwrap_or(0);

    let id = next_transfer_id();
    let start = TransferStart {
        id: id.clone(),
        direction: "down".to_string(),
        name: name.clone(),
        bytes,
    };

    thread::spawn(move || {
        pull_thread(
            app,
            id,
            serial,
            remote_path,
            target,
            name,
            bytes,
        );
    });

    Ok(start)
}

fn push_thread(
    app: AppHandle,
    id: String,
    serial: String,
    local: PathBuf,
    remote: String,
    name: String,
    bytes: u64,
) {
    emit_transfer(&app, &id, "up", &name, bytes, 0, "active", None);

    let adb = match crate::find_adb() {
        Ok(adb) => adb,
        Err(error) => {
            emit_transfer(&app, &id, "up", &name, bytes, 0, "error", Some(error));
            return;
        }
    };

    let mut child = match Command::new(adb)
        .args(["-s", &serial, "push"])
        .arg(&local)
        .arg(&remote)
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(error) => {
            emit_transfer(
                &app,
                &id,
                "up",
                &name,
                bytes,
                0,
                "error",
                Some(format!("failed to run adb: {error}")),
            );
            return;
        }
    };

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let message = read_child_error(&mut child);
                if status.success() {
                    emit_transfer(&app, &id, "up", &name, bytes, 100, "done", None);
                } else {
                    emit_transfer(
                        &app,
                        &id,
                        "up",
                        &name,
                        bytes,
                        99,
                        "error",
                        Some(message.unwrap_or_else(|| "adb push failed".to_string())),
                    );
                }
                return;
            }
            Ok(None) => {}
            Err(error) => {
                emit_transfer(
                    &app,
                    &id,
                    "up",
                    &name,
                    bytes,
                    0,
                    "error",
                    Some(error.to_string()),
                );
                return;
            }
        }

        thread::sleep(POLL_INTERVAL);

        if bytes > 0 {
            if let Ok(value) = crate::adb_shell(
                &serial,
                &format!("stat -c %s {}", shell_quote(&remote)),
            ) {
                if let Ok(remote_bytes) = value.trim().parse::<u64>() {
                    let progress =
                        ((remote_bytes.min(bytes) * 100) / bytes).min(99) as u8;
                    emit_transfer(&app, &id, "up", &name, bytes, progress, "active", None);
                }
            }
        }
    }
}

fn pull_thread(
    app: AppHandle,
    id: String,
    serial: String,
    remote: String,
    target: PathBuf,
    name: String,
    bytes: u64,
) {
    emit_transfer(&app, &id, "down", &name, bytes, 0, "active", None);

    let adb = match crate::find_adb() {
        Ok(adb) => adb,
        Err(error) => {
            emit_transfer(&app, &id, "down", &name, bytes, 0, "error", Some(error));
            return;
        }
    };

    let mut child = match Command::new(adb)
        .args(["-s", &serial, "pull"])
        .arg(&remote)
        .arg(&target)
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
    {
        Ok(child) => child,
        Err(error) => {
            emit_transfer(
                &app,
                &id,
                "down",
                &name,
                bytes,
                0,
                "error",
                Some(format!("failed to run adb: {error}")),
            );
            return;
        }
    };

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let message = read_child_error(&mut child);
                if status.success() {
                    emit_transfer(&app, &id, "down", &name, bytes, 100, "done", None);
                } else {
                    emit_transfer(
                        &app,
                        &id,
                        "down",
                        &name,
                        bytes,
                        99,
                        "error",
                        Some(message.unwrap_or_else(|| "adb pull failed".to_string())),
                    );
                }
                return;
            }
            Ok(None) => {}
            Err(error) => {
                emit_transfer(
                    &app,
                    &id,
                    "down",
                    &name,
                    bytes,
                    0,
                    "error",
                    Some(error.to_string()),
                );
                return;
            }
        }

        thread::sleep(POLL_INTERVAL);

        if bytes > 0 {
            if let Ok(meta) = fs::metadata(&target) {
                let local_bytes = meta.len();
                let progress = ((local_bytes.min(bytes) * 100) / bytes).min(99) as u8;
                emit_transfer(&app, &id, "down", &name, bytes, progress, "active", None);
            }
        }
    }
}

fn read_child_error(child: &mut std::process::Child) -> Option<String> {
    let mut stderr = String::new();
    if let Some(mut pipe) = child.stderr.take() {
        let _ = pipe.read_to_string(&mut stderr);
    }
    let text = stderr.trim();
    if text.is_empty() {
        None
    } else {
        Some(text.lines().last().unwrap_or(text).to_string())
    }
}

#[allow(clippy::too_many_arguments)]
fn emit_transfer(
    app: &AppHandle,
    id: &str,
    direction: &str,
    name: &str,
    bytes: u64,
    progress: u8,
    state: &str,
    error: Option<String>,
) {
    let _ = app.emit(
        "file-transfer",
        TransferEvent {
            id: id.to_string(),
            direction: direction.to_string(),
            name: name.to_string(),
            bytes,
            progress,
            state: state.to_string(),
            error,
        },
    );
}

fn next_transfer_id() -> String {
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0);
    let counter = NEXT_TRANSFER.fetch_add(1, Ordering::Relaxed);
    format!("{millis}-{counter}")
}

fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}

fn list_drives() -> Vec<LocalFile> {
    let mask = unsafe { GetLogicalDrives() };
    let mut entries = Vec::new();
    for index in 0..26u32 {
        if mask & (1 << index) == 0 {
            continue;
        }
        let letter = (b'A' + index as u8) as char;
        let path = format!("{letter}:\\");
        entries.push(LocalFile {
            name: path.clone(),
            path,
            is_dir: true,
            size: 0,
            modified: 0,
        });
    }
    entries
}
