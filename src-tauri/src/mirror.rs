use std::collections::VecDeque;
use std::env;
use std::ffi::c_void;
use std::fs;
use std::io::{BufRead, BufReader, Read};
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State, Window};

use windows::core::BOOL;
use windows::Win32::Foundation::{HWND, LPARAM};
use windows::Win32::Graphics::Gdi::{CreateRoundRectRgn, SetWindowRgn};
use windows::Win32::UI::WindowsAndMessaging::{
    EnumWindows, GetWindowLongPtrW, GetWindowThreadProcessId, IsWindowVisible, SetParent,
    SetWindowLongPtrW, SetWindowPos, ShowWindow, GWL_STYLE, SWP_FRAMECHANGED, SWP_NOACTIVATE,
    SWP_SHOWWINDOW, SW_HIDE, WS_CAPTION, WS_CHILD, WS_POPUP, WS_THICKFRAME, WS_VISIBLE,
};

const WINDOW_TITLE: &str = "vivo-connector-mirror";
const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const CORNER_RADIUS: f64 = 16.0;
const FALLBACK_MAX_SIZE: u32 = 1600;

#[derive(Clone, Copy, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MirrorRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Clone, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MirrorOptions {
    pub max_size: u32,
    pub fps: u32,
    pub bitrate: u32,
    pub codec: String,
    pub audio: bool,
    pub mute: bool,
    pub mouse: bool,
    pub keyboard: bool,
    pub clipboard: bool,
}

impl Default for MirrorOptions {
    fn default() -> Self {
        Self {
            max_size: FALLBACK_MAX_SIZE,
            fps: 60,
            bitrate: 12,
            codec: "h264".to_string(),
            audio: true,
            mute: false,
            mouse: true,
            keyboard: true,
            clipboard: true,
        }
    }
}

#[derive(Clone, Serialize)]
struct MirrorStatus {
    state: &'static str,
    message: Option<String>,
}

#[derive(Clone, Copy, Serialize)]
struct MirrorSize {
    width: u32,
    height: u32,
}

#[derive(Default)]
pub struct MirrorState {
    inner: Arc<Mutex<MirrorInner>>,
}

#[derive(Default)]
struct MirrorInner {
    pid: Option<u32>,
    hwnd: Option<isize>,
    rect: Option<MirrorRect>,
}

#[tauri::command]
pub fn start_mirror(
    app: AppHandle,
    window: Window,
    state: State<'_, MirrorState>,
    serial: String,
    rect: MirrorRect,
    options: MirrorOptions,
) -> Result<(), String> {
    let parent = window
        .hwnd()
        .map(|handle| handle.0 as isize)
        .map_err(|error| format!("window handle unavailable: {error}"))?;

    stop_running(&state);

    let scrcpy = find_scrcpy()?;
    let adb = crate::find_adb().ok();

    let mut child = spawn_scrcpy(&scrcpy, adb.as_deref(), &serial, &options)?;
    let pid = child.id();

    {
        let mut inner = state.inner.lock().unwrap();
        inner.pid = Some(pid);
        inner.hwnd = None;
        inner.rect = Some(rect);
    }

    emit_status(&app, "starting", None);

    let shared = Arc::clone(&state.inner);
    let app_handle = app.clone();
    let window_handle = window.clone();
    thread::spawn(move || {
        embed_when_ready(pid, parent, rect, shared, window_handle, app_handle);
    });

    let shared = Arc::clone(&state.inner);
    let app_handle = app.clone();
    thread::spawn(move || {
        monitor_process(&mut child, pid, shared, app_handle);
    });

    Ok(())
}

#[tauri::command]
pub fn update_mirror_rect(
    window: Window,
    state: State<'_, MirrorState>,
    rect: MirrorRect,
) -> Result<(), String> {
    let hwnd = {
        let mut inner = state.inner.lock().unwrap();
        inner.rect = Some(rect);
        inner.hwnd
    };

    if let Some(hwnd) = hwnd {
        apply_rect(hwnd, &window, rect);
    }

    Ok(())
}

#[tauri::command]
pub fn stop_mirror(app: AppHandle, state: State<'_, MirrorState>) -> Result<(), String> {
    if stop_running(&state) {
        emit_status(&app, "stopped", None);
    }
    Ok(())
}

#[tauri::command]
pub fn hide_mirror(state: State<'_, MirrorState>) {
    let hwnd = state.inner.lock().unwrap().hwnd;
    if let Some(hwnd) = hwnd {
        hide_window(hwnd);
    }
}

pub fn shutdown(app: &AppHandle) {
    let Some(state) = app.try_state::<MirrorState>() else {
        return;
    };
    stop_running(&state);
}

fn stop_running(state: &State<'_, MirrorState>) -> bool {
    let (pid, hwnd) = {
        let mut inner = state.inner.lock().unwrap();
        let pid = inner.pid.take();
        let hwnd = inner.hwnd.take();
        (pid, hwnd)
    };

    if let Some(hwnd) = hwnd {
        hide_window(hwnd);
    }

    if let Some(pid) = pid {
        kill_process(pid);
        true
    } else {
        false
    }
}

fn hide_window(hwnd: isize) {
    unsafe {
        let _ = ShowWindow(HWND(hwnd as *mut c_void), SW_HIDE);
    }
}

fn kill_process(pid: u32) {
    let _ = Command::new("taskkill")
        .args(["/PID", &pid.to_string(), "/T", "/F"])
        .creation_flags(CREATE_NO_WINDOW)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
}

fn spawn_scrcpy(
    scrcpy: &PathBuf,
    adb: Option<&std::path::Path>,
    serial: &str,
    options: &MirrorOptions,
) -> Result<Child, String> {
    let mut command = Command::new(scrcpy);
    command
        .arg("--serial")
        .arg(serial)
        .arg("--window-title")
        .arg(WINDOW_TITLE)
        .arg("--window-borderless")
        .arg("--window-x")
        .arg("-30000")
        .arg("--window-y")
        .arg("-30000")
        .arg("--stay-awake")
        .arg("--max-fps")
        .arg(options.fps.to_string())
        .arg("--video-bit-rate")
        .arg(format!("{}M", options.bitrate))
        .arg("--video-codec")
        .arg(&options.codec)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .creation_flags(CREATE_NO_WINDOW);

    if options.max_size > 0 {
        command.arg("--max-size").arg(options.max_size.to_string());
    }
    if !options.audio {
        command.arg("--no-audio");
    } else if options.mute {
        command.arg("--no-audio-playback");
    }
    if !options.mouse {
        command.arg("--mouse=disabled");
    }
    if !options.keyboard {
        command.arg("--keyboard=disabled");
    }
    if !options.clipboard {
        command.arg("--no-clipboard-autosync");
    }
    if let Some(adb) = adb {
        if adb.is_absolute() {
            command.env("ADB", adb);
        }
    }

    command
        .spawn()
        .map_err(|error| format!("failed to launch scrcpy: {error}"))
}

fn embed_when_ready(
    pid: u32,
    parent: isize,
    initial_rect: MirrorRect,
    shared: Arc<Mutex<MirrorInner>>,
    window: Window,
    app: AppHandle,
) {
    let deadline = Instant::now() + Duration::from_secs(20);
    let mut found = None;

    while Instant::now() < deadline {
        {
            let inner = shared.lock().unwrap();
            if inner.pid != Some(pid) {
                return;
            }
        }

        if let Some(hwnd) = find_window_for_pid(pid) {
            found = Some(hwnd);
            break;
        }

        thread::sleep(Duration::from_millis(120));
    }

    let Some(hwnd) = found else {
        let cancelled = {
            let mut inner = shared.lock().unwrap();
            if inner.pid == Some(pid) {
                inner.pid = None;
                inner.hwnd = None;
                false
            } else {
                true
            }
        };

        if !cancelled {
            kill_process(pid);
            emit_status(
                &app,
                "error",
                Some("scrcpy window did not appear".to_string()),
            );
        }
        return;
    };

    embed_window(hwnd, parent);

    let rect = {
        let mut inner = shared.lock().unwrap();
        if inner.pid != Some(pid) {
            return;
        }
        inner.hwnd = Some(hwnd);
        inner.rect.unwrap_or(initial_rect)
    };

    apply_rect(hwnd, &window, rect);
    emit_status(&app, "live", None);
}

fn monitor_process(
    child: &mut Child,
    pid: u32,
    shared: Arc<Mutex<MirrorInner>>,
    app: AppHandle,
) {
    let tail = Arc::new(Mutex::new(VecDeque::<String>::new()));
    let mut readers = Vec::new();

    if let Some(stdout) = child.stdout.take() {
        let tail = Arc::clone(&tail);
        let shared = Arc::clone(&shared);
        let app = app.clone();
        readers.push(thread::spawn(move || pump(stdout, tail, pid, shared, app)));
    }
    if let Some(stderr) = child.stderr.take() {
        let tail = Arc::clone(&tail);
        let shared = Arc::clone(&shared);
        let app = app.clone();
        readers.push(thread::spawn(move || pump(stderr, tail, pid, shared, app)));
    }

    let status = child.wait();
    for reader in readers {
        let _ = reader.join();
    }

    let still_active = {
        let mut inner = shared.lock().unwrap();
        if inner.pid == Some(pid) {
            inner.pid = None;
            inner.hwnd = None;
            true
        } else {
            false
        }
    };

    if !still_active {
        return;
    }

    let lines: Vec<String> = tail.lock().unwrap().iter().cloned().collect();
    let failed = status.map(|code| !code.success()).unwrap_or(true);
    let message = lines
        .iter()
        .rev()
        .find(|line| line.contains("ERROR") || line.contains("error"))
        .cloned()
        .or_else(|| lines.last().cloned());

    if failed {
        emit_status(&app, "error", Some(message.unwrap_or_else(|| {
            "scrcpy exited unexpectedly".to_string()
        })));
    } else {
        emit_status(&app, "stopped", None);
    }
}

fn pump<R: Read>(
    reader: R,
    tail: Arc<Mutex<VecDeque<String>>>,
    pid: u32,
    shared: Arc<Mutex<MirrorInner>>,
    app: AppHandle,
) {
    let reader = BufReader::new(reader);
    for line in reader.lines().map_while(Result::ok) {
        let line = line.trim().to_string();
        if line.is_empty() {
            continue;
        }

        if let Some((width, height)) = parse_texture_size(&line) {
            let active = shared
                .lock()
                .map(|inner| inner.pid == Some(pid))
                .unwrap_or(false);
            if active {
                let _ = app.emit("mirror-size", MirrorSize { width, height });
            }
        }

        let mut tail = tail.lock().unwrap();
        if tail.len() >= 40 {
            tail.pop_front();
        }
        tail.push_back(line);
    }
}

fn parse_texture_size(line: &str) -> Option<(u32, u32)> {
    let index = line.find("Texture")?;
    let value = &line[index + "Texture".len()..];

    for token in value.split_whitespace() {
        let token = token.trim_matches(|ch: char| !ch.is_ascii_digit() && ch != 'x');
        let Some((width, height)) = token.split_once('x') else {
            continue;
        };
        let Ok(width) = width.parse::<u32>() else {
            continue;
        };
        let Ok(height) = height.parse::<u32>() else {
            continue;
        };
        if width > 0 && height > 0 {
            return Some((width, height));
        }
    }

    None
}

fn emit_status(app: &AppHandle, state: &'static str, message: Option<String>) {
    let _ = app.emit(
        "mirror-status",
        MirrorStatus {
            state,
            message,
        },
    );
}

fn find_window_for_pid(pid: u32) -> Option<isize> {
    struct Context {
        pid: u32,
        found: Option<isize>,
    }

    unsafe extern "system" fn callback(hwnd: HWND, lparam: LPARAM) -> BOOL {
        let context = &mut *(lparam.0 as *mut Context);
        let mut window_pid = 0u32;
        unsafe {
            GetWindowThreadProcessId(hwnd, Some(&mut window_pid));
        }
        if window_pid == context.pid && unsafe { IsWindowVisible(hwnd).as_bool() } {
            context.found = Some(hwnd.0 as isize);
            return BOOL(0);
        }
        BOOL(1)
    }

    let mut context = Context { pid, found: None };
    unsafe {
        let _ = EnumWindows(Some(callback), LPARAM(&mut context as *mut _ as isize));
    }
    context.found
}

fn embed_window(hwnd: isize, parent: isize) {
    unsafe {
        let child = HWND(hwnd as *mut c_void);
        let parent = HWND(parent as *mut c_void);

        let _ = SetParent(child, Some(parent));

        let style = GetWindowLongPtrW(child, GWL_STYLE);
        let remove = (WS_POPUP.0 | WS_CAPTION.0 | WS_THICKFRAME.0) as isize;
        let add = (WS_CHILD.0 | WS_VISIBLE.0) as isize;
        SetWindowLongPtrW(child, GWL_STYLE, (style & !remove) | add);
    }
}

fn apply_rect(hwnd: isize, window: &Window, rect: MirrorRect) {
    let scale = window.scale_factor().unwrap_or(1.0);
    if !scale.is_finite() || scale <= 0.0 {
        return;
    }

    let x = (rect.x * scale).round() as i32;
    let y = (rect.y * scale).round() as i32;
    let width = ((rect.width * scale).round() as i32).max(8);
    let height = ((rect.height * scale).round() as i32).max(8);
    let radius = (CORNER_RADIUS * scale).round().max(0.0) as i32;

    unsafe {
        let child = HWND(hwnd as *mut c_void);
        let _ = SetWindowPos(
            child,
            None,
            x,
            y,
            width,
            height,
            SWP_NOACTIVATE | SWP_SHOWWINDOW | SWP_FRAMECHANGED,
        );

        let region = CreateRoundRectRgn(0, 0, width + 1, height + 1, radius * 2, radius * 2);
        SetWindowRgn(child, Some(region), true);
    }
}

pub fn find_scrcpy() -> Result<PathBuf, String> {
    if let Ok(value) = env::var("SCRCPY_PATH") {
        let path = PathBuf::from(value);
        if path.exists() {
            return Ok(path);
        }
    }

    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            for relative in [
                "scrcpy.exe",
                "scrcpy\\scrcpy.exe",
                "resources\\scrcpy\\scrcpy.exe",
                "resources\\scrcpy.exe",
            ] {
                let candidate = dir.join(relative);
                if candidate.exists() {
                    return Ok(candidate);
                }
            }
        }
    }

    if let Ok(path) = env::var("PATH") {
        for dir in env::split_paths(&path) {
            let candidate = dir.join("scrcpy.exe");
            if candidate.exists() {
                return Ok(candidate);
            }
        }
    }

    if let Ok(local) = env::var("LOCALAPPDATA") {
        let packages = PathBuf::from(local).join("Microsoft\\WinGet\\Packages");
        if let Ok(entries) = fs::read_dir(packages) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if !name.starts_with("Genymobile.scrcpy_") {
                    continue;
                }
                if let Ok(children) = fs::read_dir(entry.path()) {
                    for child in children.flatten() {
                        let candidate = child.path().join("scrcpy.exe");
                        if candidate.exists() {
                            return Ok(candidate);
                        }
                    }
                }
            }
        }
    }

    Err("scrcpy-not-found".to_string())
}
