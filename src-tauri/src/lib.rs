mod clipboard_sync;
mod files;
mod mirror;
mod sms_watch;

use std::collections::{HashMap, HashSet};
use std::env;
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{Manager, State, WindowEvent};
use tauri_plugin_autostart::ManagerExt as AutostartManagerExt;

#[derive(Serialize)]
struct AppInfo {
    version: String,
    platform: String,
}

#[derive(Serialize)]
struct AdbInfo {
    found: bool,
    path: String,
    version: String,
}

#[derive(Clone)]
struct CloseToTrayState(Arc<AtomicBool>);

#[derive(Serialize)]
struct WifiService {
    name: String,
    service: String,
    address: String,
}

#[derive(Serialize)]
struct WifiConnectResult {
    address: String,
    message: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct AdbDevice {
    serial: String,
    state: String,
    model: Option<String>,
    product: Option<String>,
    transport: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DeviceInfo {
    serial: String,
    name: String,
    model: String,
    android: String,
    origin_os: String,
    battery: u8,
    charging: bool,
    storage_total: u32,
    storage_free: u32,
    resolution: String,
    refresh: u32,
    ip: String,
    transport: String,
    adb: String,
    usb_version: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct SmsRow {
    pub(crate) id: String,
    pub(crate) address: String,
    pub(crate) body: String,
    pub(crate) date: i64,
    pub(crate) read: bool,
    pub(crate) direction: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RemoteFile {
    name: String,
    is_dir: bool,
    size: u64,
    modified: String,
}

#[tauri::command]
fn app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        platform: env::consts::OS.to_string(),
    }
}

#[tauri::command]
async fn adb_status() -> AdbInfo {
    match find_adb() {
        Ok(path) => AdbInfo {
            found: true,
            path: path.display().to_string(),
            version: adb_version(),
        },
        Err(_) => AdbInfo {
            found: false,
            path: String::new(),
            version: String::new(),
        },
    }
}

fn normalize_wifi_endpoint(value: &str) -> Result<String, String> {
    let value = value.trim();
    let (host, port) = value
        .rsplit_once(':')
        .ok_or_else(|| "enter an address like 192.168.1.5:5555".to_string())?;
    let host: std::net::Ipv4Addr = host
        .parse()
        .map_err(|_| "enter a valid IPv4 address".to_string())?;
    let port: u16 = port
        .parse()
        .map_err(|_| "enter a valid port".to_string())?;
    if port == 0 {
        return Err("port must be between 1 and 65535".to_string());
    }
    Ok(format!("{host}:{port}"))
}

fn parse_inet_ip(text: &str) -> Option<String> {
    for line in text.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("inet ") {
            if let Some(value) = rest.split_whitespace().next() {
                let ip = value.split('/').next().unwrap_or_default();
                if ip.parse::<std::net::Ipv4Addr>().is_ok() {
                    return Some(ip.to_string());
                }
            }
        }
        if let Some((_, rest)) = line.split_once(" src ") {
            if let Some(value) = rest.split_whitespace().next() {
                if value.parse::<std::net::Ipv4Addr>().is_ok() {
                    return Some(value.to_string());
                }
            }
        }
    }
    None
}

fn phone_wifi_ip(serial: &str) -> Result<String, String> {
    if let Ok(output) = adb_shell(serial, "ip -f inet addr show wlan0") {
        if let Some(ip) = parse_inet_ip(&output) {
            return Ok(ip);
        }
    }
    if let Ok(output) = adb_shell(serial, "ip route") {
        if let Some(ip) = parse_inet_ip(&output) {
            return Ok(ip);
        }
    }
    if let Ok(output) = adb_shell(serial, "getprop dhcp.wlan0.ipaddress") {
        let value = output.trim();
        if value.parse::<std::net::Ipv4Addr>().is_ok() {
            return Ok(value.to_string());
        }
    }
    Err("the phone has no Wi-Fi address; connect it to a Wi-Fi network first".to_string())
}

fn parse_mdns_services(text: &str) -> Vec<WifiService> {
    let mut seen = HashSet::new();
    let mut services = Vec::new();

    for line in text.lines() {
        let line = line.trim();
        if line.is_empty() || line.to_lowercase().starts_with("list of") {
            continue;
        }
        let parts: Vec<&str> = line.split_whitespace().collect();
        let Some(name) = parts.first() else {
            continue;
        };
        let mut kind: Option<&str> = None;
        let mut address: Option<String> = None;

        for part in &parts {
            if part.contains("_adb-tls-connect") {
                kind = Some("connect");
            } else if part.contains("_adb-tls-pairing") {
                kind = Some("pairing");
            }
            if let Some((_, port)) = part.rsplit_once(':') {
                let port = port.trim_end_matches('.');
                if !port.is_empty() && port.chars().all(|ch| ch.is_ascii_digit()) {
                    address = Some(part.trim_end_matches('.').to_string());
                }
            }
        }

        if let (Some(kind), Some(address)) = (kind, address) {
            if seen.insert(format!("{kind}:{address}")) {
                services.push(WifiService {
                    name: name.to_string(),
                    service: kind.to_string(),
                    address,
                });
            }
        }
    }

    services
}

fn connect_wifi_endpoint(address: &str) -> Result<String, String> {
    let address = normalize_wifi_endpoint(address)?;
    let output = run_adb(&["connect", &address])?;
    let text = output.trim().to_string();
    let lower = text.to_lowercase();
    if lower.contains("failed") || lower.contains("cannot") || lower.contains("unable") {
        return Err(text);
    }
    thread::sleep(Duration::from_millis(400));
    Ok(text)
}

#[tauri::command]
async fn wifi_discover() -> Result<Vec<WifiService>, String> {
    let output = run_adb(&["mdns", "services"])?;
    Ok(parse_mdns_services(&output))
}

#[tauri::command]
async fn wifi_connect(address: String) -> Result<String, String> {
    connect_wifi_endpoint(&address)
}

#[tauri::command]
async fn wifi_pair(address: String, code: String) -> Result<String, String> {
    let address = normalize_wifi_endpoint(&address)?;
    let code = code.trim();
    if code.len() != 6 || !code.chars().all(|ch| ch.is_ascii_digit()) {
        return Err("the pairing code must be 6 digits".to_string());
    }
    let output = run_adb(&["pair", &address, code])?;
    let text = output.trim().to_string();
    let lower = text.to_lowercase();
    if lower.contains("successfully paired") || lower.contains("already paired") {
        thread::sleep(Duration::from_millis(500));
        Ok(text)
    } else {
        Err(text)
    }
}

#[tauri::command]
async fn wifi_disconnect(address: String) -> Result<(), String> {
    let address = normalize_wifi_endpoint(&address)?;
    let _ = run_adb(&["disconnect", &address])?;
    Ok(())
}

#[tauri::command]
async fn wifi_ip(serial: String) -> Result<String, String> {
    phone_wifi_ip(&serial)
}

#[tauri::command]
async fn wifi_enable(serial: String, port: Option<u16>) -> Result<WifiConnectResult, String> {
    let port = port.unwrap_or(5555);
    if port == 0 {
        return Err("port must be between 1 and 65535".to_string());
    }
    let ip = phone_wifi_ip(&serial)?;
    let port_text = port.to_string();
    run_adb(&["-s", &serial, "tcpip", &port_text])?;
    thread::sleep(Duration::from_millis(1200));
    let address = format!("{ip}:{port}");
    let message = connect_wifi_endpoint(&address)?;
    Ok(WifiConnectResult { address, message })
}

#[tauri::command]
fn set_close_to_tray(enabled: bool, state: State<'_, CloseToTrayState>) {
    state.0.store(enabled, Ordering::SeqCst);
}

#[tauri::command]
fn autostart_status(app: tauri::AppHandle) -> Result<bool, String> {
    app.autolaunch()
        .is_enabled()
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn set_autostart(app: tauri::AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable()
    } else {
        manager.disable()
    }
    .map_err(|error| error.to_string())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("only http(s) urls are allowed".to_string());
    }

    Command::new("cmd")
        .args(["/C", "start", "", &url])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub(crate) fn find_adb() -> Result<PathBuf, String> {
    if let Ok(value) = env::var("ADB_PATH") {
        let path = PathBuf::from(value);
        if path.exists() {
            return Ok(path);
        }
    }

    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            for relative in [
                "resources\\scrcpy\\adb.exe",
                "resources\\adb.exe",
                "resources\\platform-tools\\adb.exe",
                "adb.exe",
            ] {
                let candidate = dir.join(relative);
                if candidate.exists() {
                    return Ok(candidate);
                }
            }
        }
    }

    if Command::new("adb")
        .arg("version")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map(|output| output.status.success())
        .unwrap_or(false)
    {
        return Ok(PathBuf::from("adb"));
    }

    if let Ok(local) = env::var("LOCALAPPDATA") {
        let local = PathBuf::from(local);
        let candidates = [
            local.join("Microsoft\\WinGet\\Links\\adb.exe"),
            local.join("Android\\Sdk\\platform-tools\\adb.exe"),
        ];

        for candidate in candidates {
            if candidate.exists() {
                return Ok(candidate);
            }
        }

        let packages = local.join("Microsoft\\WinGet\\Packages");
        if let Ok(entries) = fs::read_dir(packages) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("Google.PlatformTools_") {
                    let candidate = entry.path().join("platform-tools\\adb.exe");
                    if candidate.exists() {
                        return Ok(candidate);
                    }
                }
            }
        }
    }

    for candidate in ["C:\\platform-tools\\adb.exe", "C:\\adb\\adb.exe"] {
        let path = PathBuf::from(candidate);
        if path.exists() {
            return Ok(path);
        }
    }

    Err("adb not found. Install Android SDK Platform-Tools or set ADB_PATH.".to_string())
}

fn run_adb(args: &[&str]) -> Result<String, String> {
    let adb = find_adb()?;
    let output = Command::new(adb)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|error| format!("failed to run adb: {error}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "adb command failed".to_string()
        } else {
            stderr
        });
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

pub(crate) fn adb_shell(serial: &str, command: &str) -> Result<String, String> {
    run_adb(&["-s", serial, "shell", command])
}

fn getprop(serial: &str, key: &str) -> String {
    adb_shell(serial, &format!("getprop {key}"))
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn adb_version() -> String {
    run_adb(&["version"])
        .ok()
        .and_then(|text| {
            text.lines()
                .find(|line| line.contains("Version"))
                .and_then(|line| line.split_whitespace().last().map(str::to_string))
        })
        .filter(|value| !value.is_empty())
        .unwrap_or_else(|| "unknown".to_string())
}

#[tauri::command]
async fn list_devices() -> Result<Vec<AdbDevice>, String> {
    let text = run_adb(&["devices", "-l"])?;
    let mut devices = Vec::new();

    for line in text.lines().skip(1) {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }

        let mut parts = line.split_whitespace();
        let Some(serial) = parts.next() else {
            continue;
        };
        let Some(state) = parts.next() else {
            continue;
        };

        let mut device = AdbDevice {
            serial: serial.to_string(),
            state: state.to_string(),
            model: None,
            product: None,
            transport: None,
        };

        for part in parts {
            if let Some((key, value)) = part.split_once(':') {
                match key {
                    "model" => device.model = Some(value.to_string()),
                    "product" => device.product = Some(value.to_string()),
                    "transport_id" => device.transport = Some(value.to_string()),
                    _ => {}
                }
            }
        }

        devices.push(device);
    }

    Ok(devices)
}

#[tauri::command]
async fn get_device_info(serial: String) -> Result<DeviceInfo, String> {
    let model = {
        let value = getprop(&serial, "ro.product.model");
        if value.is_empty() {
            serial.clone()
        } else {
            value
        }
    };

    let market_name = {
        let value = getprop(&serial, "ro.vivo.market.name");
        if value.is_empty() {
            getprop(&serial, "ro.product.marketname")
        } else {
            value
        }
    };

    let name = if market_name.is_empty() {
        model.clone()
    } else {
        market_name
    };

    let android = getprop(&serial, "ro.build.version.release");
    let mut origin_os = getprop(&serial, "ro.vivo.os.version");
    if origin_os.is_empty() {
        origin_os = getprop(&serial, "ro.build.version.originos");
    }
    origin_os = origin_os
        .trim_start_matches("OriginOS")
        .trim_start_matches("originos")
        .trim()
        .to_string();

    let battery_output = adb_shell(&serial, "dumpsys battery").unwrap_or_default();
    let mut battery = 0u8;
    let mut charging = false;
    for line in battery_output.lines() {
        let line = line.trim();
        if let Some(value) = line.strip_prefix("level:") {
            battery = value.trim().parse().unwrap_or(0);
        }
        if let Some(value) = line.strip_prefix("status:") {
            charging = value.trim() == "2" || value.trim() == "5";
        }
    }

    let df_output = adb_shell(&serial, "df -k /sdcard").unwrap_or_default();
    let mut storage_total = 0u32;
    let mut storage_free = 0u32;
    if let Some(line) = df_output.lines().last() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() >= 4 {
            let total_kb = parts[1].parse::<u64>().unwrap_or(0);
            let free_kb = parts[3].parse::<u64>().unwrap_or(0);
            storage_total = (total_kb / 1024 / 1024) as u32;
            storage_free = (free_kb / 1024 / 1024) as u32;
        }
    }

    let ip_output = adb_shell(&serial, "ip -f inet addr show wlan0").unwrap_or_default();
    let ip = ip_output
        .lines()
        .find_map(|line| {
            let line = line.trim();
            line.strip_prefix("inet ")
                .and_then(|value| value.split_whitespace().next())
                .and_then(|value| value.split('/').next())
                .map(str::to_string)
        })
        .unwrap_or_default();

    let wm_output = adb_shell(&serial, "wm size").unwrap_or_default();
    let resolution = wm_output
        .lines()
        .find_map(|line| {
            line.trim()
                .strip_prefix("Physical size:")
                .map(|value| value.trim().replace('x', " × "))
        })
        .unwrap_or_else(|| "—".to_string());

    let transport = if serial.contains(':') {
        "Wi-Fi".to_string()
    } else {
        "USB".to_string()
    };
    let usb_version = if transport == "Wi-Fi" {
        "Wireless".to_string()
    } else {
        "USB 2.0".to_string()
    };

    Ok(DeviceInfo {
        serial: serial.clone(),
        name,
        model,
        android,
        origin_os,
        battery,
        charging,
        storage_total,
        storage_free,
        resolution,
        refresh: 144,
        ip,
        transport,
        adb: adb_version(),
        usb_version,
    })
}

pub(crate) fn parse_sms_rows(text: &str) -> Vec<SmsRow> {
    let mut records: Vec<String> = Vec::new();
    let mut current = String::new();

    for line in text.lines() {
        if line.starts_with("Row: ") {
            if !current.is_empty() {
                records.push(current);
            }
            current = line
                .splitn(3, ' ')
                .nth(2)
                .unwrap_or_default()
                .to_string();
        } else if !current.is_empty() {
            current.push('\n');
            current.push_str(line);
        }
    }

    if !current.is_empty() {
        records.push(current);
    }

    let keys = ["_id", "address", "body", "date", "read", "type"];
    let mut rows = Vec::new();

    for record in records {
        let mut fields: HashMap<String, String> = HashMap::new();
        let mut last_key = String::new();

        for part in record.split(", ") {
            if let Some((key, value)) = part.split_once('=') {
                if keys.contains(&key) {
                    fields.insert(key.to_string(), value.to_string());
                    last_key = key.to_string();
                } else if !last_key.is_empty() {
                    if let Some(existing) = fields.get_mut(&last_key) {
                        existing.push_str(", ");
                        existing.push_str(part);
                    }
                }
            } else if !last_key.is_empty() {
                if let Some(existing) = fields.get_mut(&last_key) {
                    existing.push_str(", ");
                    existing.push_str(part);
                }
            }
        }

        let id = fields.get("_id").cloned().unwrap_or_default();
        let address = fields.get("address").cloned().unwrap_or_default();
        let body = fields.get("body").cloned().unwrap_or_default();
        let date = fields
            .get("date")
            .and_then(|value| value.parse::<i64>().ok())
            .unwrap_or(0);
        let read = fields.get("read").map(|value| value == "1").unwrap_or(false);
        let direction = if fields.get("type").map(|value| value == "2").unwrap_or(false) {
            "out"
        } else {
            "in"
        };

        if !id.is_empty() && !body.is_empty() {
            rows.push(SmsRow {
                id,
                address,
                body,
                date,
                read,
                direction: direction.to_string(),
            });
        }
    }

    rows.sort_by(|a, b| b.date.cmp(&a.date));
    rows.truncate(300);
    rows
}

#[tauri::command]
async fn query_sms(serial: String) -> Result<Vec<SmsRow>, String> {
    let cutoff = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
        - 30 * 24 * 60 * 60 * 1000;

    let text = adb_shell(
        &serial,
        &format!(
            "content query --uri content://sms --projection _id:address:body:date:read:type --where 'date > {cutoff}'"
        ),
    )?;

    if text.contains("SecurityException") || text.contains("Permission Denial") {
        return Err(text.trim().to_string());
    }

    Ok(parse_sms_rows(&text))
}

#[tauri::command]
async fn list_files(serial: String, path: String) -> Result<Vec<RemoteFile>, String> {
    if !path.starts_with("/sdcard") {
        return Err("only /sdcard paths are allowed".to_string());
    }

    let normalized = path.trim_end_matches('/');
    let target = format!("{normalized}/");
    let escaped = target.replace('\'', "'\\''");
    let text = adb_shell(&serial, &format!("ls -laL '{escaped}'"))?;
    let mut files = Vec::new();

    for line in text.lines() {
        let line = line.trim_end();
        if line.is_empty() || line.starts_with("total ") {
            continue;
        }

        let parts: Vec<&str> = line.split_whitespace().collect();
        if parts.len() < 8 {
            continue;
        }

        let permissions = parts[0];
        if permissions.starts_with('l') {
            continue;
        }
        let is_dir = permissions.starts_with('d');
        let size = parts[4].parse::<u64>().unwrap_or(0);
        let modified = format!("{} {}", parts[5], parts[6]);
        let name = parts[7..].join(" ");

        if name == "." || name == ".." || name.contains(" -> ") {
            continue;
        }

        files.push(RemoteFile {
            name,
            is_dir,
            size,
            modified,
        });
    }

    files.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(files)
}

pub fn run() {
    let quitting = Arc::new(AtomicBool::new(false));
    let close_to_tray = Arc::new(AtomicBool::new(true));

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup({
            let quitting = Arc::clone(&quitting);
            move |app| {
                let show = MenuItem::with_id(app, "show", "显示 / Show", true, None::<&str>)?;
                let quit = MenuItem::with_id(app, "quit", "退出 / Quit", true, None::<&str>)?;
                let menu = Menu::with_items(app, &[&show, &quit])?;

                if let Some(icon) = app.default_window_icon().cloned() {
                    TrayIconBuilder::new()
                        .icon(icon)
                        .menu(&menu)
                        .tooltip("vivo-connector")
                        .on_menu_event({
                            let quitting = Arc::clone(&quitting);
                            move |app, event| match event.id.as_ref() {
                                "show" => {
                                    if let Some(window) = app.get_webview_window("main") {
                                        let _ = window.show();
                                        let _ = window.unminimize();
                                        let _ = window.set_focus();
                                    }
                                }
                                "quit" => {
                                    quitting.store(true, Ordering::SeqCst);
                                    app.exit(0);
                                }
                                _ => {}
                            }
                        })
                        .build(app)?;
                }

                Ok(())
            }
        })
        .on_window_event({
            let quitting = Arc::clone(&quitting);
            let close_to_tray = Arc::clone(&close_to_tray);
            move |window, event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    if !quitting.load(Ordering::SeqCst)
                        && close_to_tray.load(Ordering::SeqCst)
                    {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
            }
        })
        .manage(CloseToTrayState(Arc::clone(&close_to_tray)))
        .manage(clipboard_sync::ClipboardSyncState::default())
        .manage(mirror::MirrorState::default())
        .manage(sms_watch::SmsWatchState::default())
        .invoke_handler(tauri::generate_handler![
            app_info,
            adb_status,
            wifi_discover,
            wifi_connect,
            wifi_pair,
            wifi_disconnect,
            wifi_ip,
            wifi_enable,
            clipboard_sync::start_clipboard_sync,
            clipboard_sync::stop_clipboard_sync,
            clipboard_sync::clipboard_sync_now,
            set_close_to_tray,
            autostart_status,
            set_autostart,
            open_external,
            list_devices,
            get_device_info,
            query_sms,
            list_files,
            mirror::start_mirror,
            mirror::update_mirror_rect,
            mirror::stop_mirror,
            mirror::hide_mirror,
            sms_watch::start_sms_watch,
            sms_watch::stop_sms_watch,
            sms_watch::update_sms_watch,
            sms_watch::show_sms_notification,
            files::list_local_files,
            files::default_local_dir,
            files::create_local_dir,
            files::create_remote_dir,
            files::rename_local,
            files::rename_remote,
            files::delete_local,
            files::delete_remote,
            files::copy_local,
            files::copy_remote,
            files::start_push,
            files::start_pull,
            files::cancel_transfer
        ])
        .build(tauri::generate_context!())
        .expect("error while running vivo-connector")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                mirror::shutdown(app);
            }
        });
}

#[cfg(test)]
mod wifi_tests {
    use super::*;

    #[test]
    fn parses_mdns_services() {
        let text = "List of discovered mdns services\n\
                    adb-ABC123\t_adb-tls-connect._tcp\t192.168.1.42:37123\n\
                    adb-ABC123\t_adb-tls-pairing._tcp\t192.168.1.42:41234\n\
                    adb-DEF456\t_adb-tls-connect._tcp\t192.168.1.43:5555\n";
        let services = parse_mdns_services(text);
        assert_eq!(services.len(), 3);
        assert_eq!(services[0].service, "connect");
        assert_eq!(services[0].address, "192.168.1.42:37123");
        assert_eq!(services[1].service, "pairing");
        assert_eq!(services[2].name, "adb-DEF456");
    }

    #[test]
    fn parses_wifi_ip() {
        let addr = "2: wlan0: <BROADCAST> mtu 1500\n\
                    inet 192.168.1.42/24 brd 192.168.1.255 scope global wlan0\n";
        assert_eq!(parse_inet_ip(addr).as_deref(), Some("192.168.1.42"));

        let route = "default via 192.168.1.1 dev wlan0 proto dhcp src 192.168.1.42 metric 303";
        assert_eq!(parse_inet_ip(route).as_deref(), Some("192.168.1.42"));
    }

    #[test]
    fn validates_wifi_endpoints() {
        assert_eq!(
            normalize_wifi_endpoint(" 192.168.1.42:5555 ").unwrap(),
            "192.168.1.42:5555"
        );
        assert!(normalize_wifi_endpoint("192.168.1.42").is_err());
        assert!(normalize_wifi_endpoint("192.168.1.42:0").is_err());
        assert!(normalize_wifi_endpoint("not-an-ip:5555").is_err());
    }
}
