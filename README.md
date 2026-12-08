# vivo-connector

A lightweight Windows desktop bridge for an iQOO 12 Pro (and other Android devices): live screen, mouse and keyboard control, system audio, read-only SMS, file management, and clipboard sharing.

Built with Tauri 2, Rust, React 19 and scrcpy.

> Status: USB device discovery, device facts, read-only SMS and phone file listing are wired. Screen mirroring, file transfers and clipboard sync are the next milestone.

## What is here

- **Overview** — device stage, connection facts, battery/storage, start mirror, and a verification-code prompt when an SMS code arrives. When no phone is connected it shows a short USB setup flow and disables device-only navigation.
- **Mirror** — screen stage, stream settings, input toggles, live stats, drag-to-send hint.
- **Files** — phone/local dual pane, storage, transfer queue, drop target.
- **Messages** — read-only inbox, thread view, search, verification-code copy.
- **Settings** — connection, appearance, mirror, audio, clipboard, tray, about.
- **Shell** — top navigation bar, custom window controls, tray menu, close-to-tray, light/dark/system theme, zh/en.

## Requirements

- Windows 10/11 (WebView2 runtime)
- Node.js 22+
- Rust 1.80+
- Android SDK Platform-Tools (`adb`) for the live device work
- Phone with USB debugging enabled

## Run

```powershell
npm install
npm run dev          # browser preview at http://localhost:1420
npm run tauri dev    # native desktop window
```

The browser preview uses mock data. The Tauri backend exposes `app_info`, `list_devices`, `get_device_info`, `query_sms` and `list_files`; paging, file transfer and mirroring commands come next. `adb` is resolved from `ADB_PATH`, `PATH`, WinGet or the Android SDK path.

## Build

```powershell
npm run tauri build
```

The Windows installer is written to `src-tauri/target/release/bundle/nsis/`.

## SMS permission

The read-only SMS view uses the existing `shell` package; no APK is installed.

```powershell
adb shell pm grant com.android.shell android.permission.READ_SMS
adb shell "content query --uri content://sms/inbox --projection address:body:date"
```

If the query returns `SecurityException`, the device does not allow granting `READ_SMS` to the shell package and the SMS feature must fall back to notification-only capture.

## Design

UI rules live in [`docs/ui-standard.md`](docs/ui-standard.md): one job per page, compact `PageBar`, no duplicated navigation, no decorative labels, one primary action per page, and device-only tabs disabled when no phone is connected.

- Dark and light themes, system-following by default.
- Chinese and English copy, including tray labels.
- Cobalt signal accent on warm paper/graphite; no violet, no stock imagery.
- Floating pill navigation; no permanent sidebar and no global search chrome.
- Close button hides to tray; quit from the tray menu.

## Roadmap

1. [x] USB device discovery and device facts.
2. [x] Read-only SMS page backed by `content query`.
3. Phone file listing is wired; file push/pull and a local file browser are next.
4. scrcpy 5.0.1 server integration with WebCodecs video, input and system audio.
5. Clipboard sync, background control-only session.
6. Wi-Fi pairing and same-LAN auto-connect.
7. Public GitHub release, unsigned installer + SHA-256, later code signing.

## Security

No account, no telemetry, no cloud. SMS and file data stay between the phone and this computer over ADB. See `LICENSE` (MIT).
