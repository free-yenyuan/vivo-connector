use std::collections::{HashMap, HashSet};
use std::env;
use std::fs;
use std::io::Read;
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter};
use windows::Win32::Storage::FileSystem::GetLogicalDrives;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const POLL_INTERVAL: Duration = Duration::from_millis(350);

static NEXT_TRANSFER: AtomicU64 = AtomicU64::new(1);

#[derive(Default)]
struct TransferRegistry {
    pids: HashMap<String, u32>,
    cancelled: HashSet<String>,
}

static TRANSFERS: OnceLock<Mutex<TransferRegistry>> = OnceLock::new();

fn transfers() -> &'static Mutex<TransferRegistry> {
    TRANSFERS.get_or_init(|| Mutex::new(TransferRegistry::default()))
}

fn register_transfer(id: &str, pid: u32) {
    let cancelled = if let Ok(mut registry) = transfers().lock() {
        registry.pids.insert(id.to_string(), pid);
        registry.cancelled.contains(id)
    } else {
        false
    };
    if cancelled {
        kill_pid(pid);
    }
}

fn unregister_transfer(id: &str) {
    if let Ok(mut registry) = transfers().lock() {
        registry.pids.remove(id);
        registry.cancelled.remove(id);
    }
}

fn was_cancelled(id: &str) -> bool {
    transfers()
        .lock()
        .map(|registry| registry.cancelled.contains(id))
        .unwrap_or(false)
}

fn mark_cancelled(id: &str) -> Option<u32> {
    if let Ok(mut registry) = transfers().lock() {
        registry.cancelled.insert(id.to_string());
        return registry.pids.get(id).copied();
    }
    None
}

fn kill_pid(pid: u32) {
    let _ = Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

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
pub async fn list_local_files(path: String) -> Result<LocalListing, String> {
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
pub async fn create_remote_dir(
    serial: String,
    parent: String,
    name: String,
) -> Result<(), String> {
    if !parent.starts_with("/sdcard") {
        return Err("only /sdcard paths are allowed".to_string());
    }

    let name = name.trim();
    if !valid_name(name) {
        return Err("invalid folder name".to_string());
    }

    let path = format!("{}/{}", parent.trim_end_matches('/'), name);
    if remote_exists(&serial, &path)? {
        return Err("target already exists".to_string());
    }
    crate::adb_shell(&serial, &format!("mkdir -p {}", shell_quote(&path)))?;
    Ok(())
}

#[tauri::command]
pub async fn create_local_dir(parent: String, name: String) -> Result<(), String> {
    let name = name.trim();
    if !valid_name(name) {
        return Err("invalid folder name".to_string());
    }

    let parent = PathBuf::from(&parent);
    if !parent.is_dir() {
        return Err("not a directory".to_string());
    }

    let target = parent.join(name);
    if target.exists() {
        return Err("target already exists".to_string());
    }

    fs::create_dir(&target).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn rename_local(path: String, name: String) -> Result<(), String> {
    let name = name.trim();
    if !valid_name(name) {
        return Err("invalid file name".to_string());
    }

    let source = PathBuf::from(&path);
    if !source.exists() {
        return Err("source not found".to_string());
    }
    let parent = source.parent().ok_or_else(|| "invalid path".to_string())?;
    let target = parent.join(name);

    if target == source {
        return Ok(());
    }
    if target.exists()
        && !target
            .to_string_lossy()
            .eq_ignore_ascii_case(&source.to_string_lossy())
    {
        return Err("target already exists".to_string());
    }

    fs::rename(&source, &target).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn delete_local(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    let metadata = fs::metadata(&target).map_err(|error| error.to_string())?;
    if metadata.is_dir() {
        fs::remove_dir_all(&target).map_err(|error| error.to_string())
    } else {
        fs::remove_file(&target).map_err(|error| error.to_string())
    }
}

#[tauri::command]
pub async fn copy_local(
    sources: Vec<String>,
    dest_dir: String,
    move_items: bool,
) -> Result<(), String> {
    let dest = PathBuf::from(&dest_dir);
    if !dest.is_dir() {
        return Err("destination is not a directory".to_string());
    }

    for source in sources {
        let src = PathBuf::from(&source);
        if !src.exists() {
            return Err(format!("source not found: {}", src.display()));
        }
        let name = src
            .file_name()
            .ok_or_else(|| "invalid source path".to_string())?;
        let target = dest.join(name);

        if target == src {
            if move_items {
                continue;
            }
            return Err("target already exists".to_string());
        }
        if target.exists() && !move_items {
            return Err(format!("target already exists: {}", target.display()));
        }
        if target.exists() && move_items {
            return Err(format!("target already exists: {}", target.display()));
        }

        if move_items {
            match fs::rename(&src, &target) {
                Ok(()) => {}
                Err(_) => {
                    copy_recursive(&src, &target).map_err(|error| error.to_string())?;
                    remove_path(&src).map_err(|error| error.to_string())?;
                }
            }
        } else {
            copy_recursive(&src, &target).map_err(|error| error.to_string())?;
        }
    }

    Ok(())
}

#[tauri::command]
pub async fn rename_remote(
    serial: String,
    path: String,
    name: String,
) -> Result<(), String> {
    let name = name.trim();
    if !valid_name(name) {
        return Err("invalid file name".to_string());
    }

    let (parent, current) = split_remote(&path)?;
    if current == name {
        return Ok(());
    }

    let target = format!("{parent}/{name}");
    if remote_exists(&serial, &target)? {
        return Err("target already exists".to_string());
    }

    crate::adb_shell(
        &serial,
        &format!("mv {} {}", shell_quote(&path), shell_quote(&target)),
    )?;
    Ok(())
}

#[tauri::command]
pub async fn delete_remote(serial: String, path: String) -> Result<(), String> {
    split_remote(&path)?;
    crate::adb_shell(&serial, &format!("rm -rf {}", shell_quote(&path)))?;
    Ok(())
}

#[tauri::command]
pub async fn copy_remote(
    serial: String,
    sources: Vec<String>,
    dest_dir: String,
    move_items: bool,
) -> Result<(), String> {
    if !dest_dir.starts_with("/sdcard") {
        return Err("only /sdcard paths are allowed".to_string());
    }

    for source in &sources {
        let (_, name) = split_remote(source)?;
        let target = format!("{}/{}", dest_dir.trim_end_matches('/'), name);
        if target == *source {
            if move_items {
                continue;
            }
            return Err("target already exists".to_string());
        }
        if remote_exists(&serial, &target)? {
            return Err("target already exists".to_string());
        }
    }

    let quoted: Vec<String> = sources.iter().map(|source| shell_quote(source)).collect();
    let command = format!(
        "{} {} {}/",
        if move_items { "mv" } else { "cp -r" },
        quoted.join(" "),
        shell_quote(dest_dir.trim_end_matches('/'))
    );
    crate::adb_shell(&serial, &command)?;
    Ok(())
}

#[tauri::command]
pub fn cancel_transfer(id: String) -> Result<(), String> {
    if let Some(pid) = mark_cancelled(&id) {
        kill_pid(pid);
    }
    Ok(())
}

#[tauri::command]
pub async fn start_push(
    app: AppHandle,
    serial: String,
    local_path: String,
    remote_dir: String,
    delete_source: Option<bool>,
) -> Result<TransferStart, String> {
    let local = PathBuf::from(&local_path);
    if !local.exists() {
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
    let bytes = if local.is_file() {
        fs::metadata(&local).map(|meta| meta.len()).unwrap_or(0)
    } else {
        0
    };
    let delete_source = delete_source.unwrap_or(false);
    let id = next_transfer_id();
    let start = TransferStart {
        id: id.clone(),
        direction: "up".to_string(),
        name: name.clone(),
        bytes,
    };

    thread::spawn(move || {
        push_thread(
            app,
            id,
            serial,
            local,
            remote,
            name,
            bytes,
            delete_source,
        );
    });

    Ok(start)
}

#[tauri::command]
pub async fn start_pull(
    app: AppHandle,
    serial: String,
    remote_path: String,
    local_dir: String,
    delete_source: Option<bool>,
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

    let delete_source = delete_source.unwrap_or(false);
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
            delete_source,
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
    delete_source: bool,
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
    register_transfer(&id, child.id());

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let cancelled = was_cancelled(&id);
                unregister_transfer(&id);
                if cancelled {
                    emit_transfer(&app, &id, "up", &name, bytes, 0, "cancelled", None);
                    return;
                }
                let message = read_child_error(&mut child);
                if status.success() {
                    if delete_source {
                        let _ = remove_path(&local);
                    }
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
                let cancelled = was_cancelled(&id);
                unregister_transfer(&id);
                emit_transfer(
                    &app,
                    &id,
                    "up",
                    &name,
                    bytes,
                    0,
                    if cancelled { "cancelled" } else { "error" },
                    if cancelled { None } else { Some(error.to_string()) },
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
    delete_source: bool,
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
    register_transfer(&id, child.id());

    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                let cancelled = was_cancelled(&id);
                unregister_transfer(&id);
                if cancelled {
                    emit_transfer(&app, &id, "down", &name, bytes, 0, "cancelled", None);
                    return;
                }
                let message = read_child_error(&mut child);
                if status.success() {
                    if delete_source {
                        let _ = crate::adb_shell(
                            &serial,
                            &format!("rm -rf {}", shell_quote(&remote)),
                        );
                    }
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
                let cancelled = was_cancelled(&id);
                unregister_transfer(&id);
                emit_transfer(
                    &app,
                    &id,
                    "down",
                    &name,
                    bytes,
                    0,
                    if cancelled { "cancelled" } else { "error" },
                    if cancelled { None } else { Some(error.to_string()) },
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

fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && name != "."
        && name != ".."
        && !name.contains('/')
        && !name.contains('\\')
}

fn split_remote(path: &str) -> Result<(&str, &str), String> {
    if !path.starts_with("/sdcard") || path == "/sdcard" {
        return Err("only /sdcard paths are allowed".to_string());
    }
    let trimmed = path.trim_end_matches('/');
    let (parent, name) = trimmed
        .rsplit_once('/')
        .ok_or_else(|| "invalid path".to_string())?;
    if parent.is_empty() || name.is_empty() {
        return Err("invalid path".to_string());
    }
    Ok((parent, name))
}

fn remote_exists(serial: &str, path: &str) -> Result<bool, String> {
    let value = crate::adb_shell(
        serial,
        &format!("test -e {} && echo 1 || echo 0", shell_quote(path)),
    )?;
    Ok(value.trim() == "1")
}

fn copy_recursive(src: &Path, dst: &Path) -> std::io::Result<()> {
    if src.is_dir() {
        fs::create_dir_all(dst)?;
        for entry in fs::read_dir(src)? {
            let entry = entry?;
            copy_recursive(&entry.path(), &dst.join(entry.file_name()))?;
        }
        Ok(())
    } else {
        if let Some(parent) = dst.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::copy(src, dst).map(|_| ())
    }
}

fn remove_path(path: &Path) -> std::io::Result<()> {
    if fs::metadata(path)?.is_dir() {
        fs::remove_dir_all(path)
    } else {
        fs::remove_file(path)
    }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_file_operations() {
        tauri::async_runtime::block_on(async {
        let base = env::temp_dir().join(format!(
            "vivo-connector-files-test-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();

        let source = base.join("source.txt");
        fs::write(&source, b"hello").unwrap();
        let source_path = source.to_string_lossy().to_string();
        let base_path = base.to_string_lossy().to_string();

        let listing = list_local_files(base_path.clone()).await.unwrap();
        assert!(listing.entries.iter().any(|entry| entry.name == "source.txt"));

        create_local_dir(base_path.clone(), "sub".to_string())
            .await
            .unwrap();
        let sub = base.join("sub");
        assert!(sub.is_dir());

        copy_local(
            vec![source_path.clone()],
            sub.to_string_lossy().to_string(),
            false,
        )
        .await
        .unwrap();
        let copied = sub.join("source.txt");
        assert!(copied.is_file());

        rename_local(
            copied.to_string_lossy().to_string(),
            "renamed.txt".to_string(),
        )
        .await
        .unwrap();
        let renamed = sub.join("renamed.txt");
        assert!(renamed.is_file());

        delete_local(renamed.to_string_lossy().to_string())
            .await
            .unwrap();
        assert!(!renamed.exists());

        copy_local(
            vec![source_path],
            sub.to_string_lossy().to_string(),
            true,
        )
        .await
        .unwrap();
        assert!(!source.exists());
        assert!(sub.join("source.txt").is_file());

        let folder = base.join("folder");
        fs::create_dir(&folder).unwrap();
        fs::write(folder.join("inner.txt"), b"inner").unwrap();
        copy_local(
            vec![folder.to_string_lossy().to_string()],
            sub.to_string_lossy().to_string(),
            false,
        )
        .await
        .unwrap();
        assert!(sub.join("folder").join("inner.txt").is_file());

        delete_local(base_path).await.unwrap();
        assert!(!base.exists());
        });
    }
}
