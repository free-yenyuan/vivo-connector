# vivo-connector

English | [简体中文](README.zh-CN.md)

A lightweight Windows desktop bridge for an iQOO 12 Pro (and other Android devices): live screen, mouse and keyboard control, system audio, read-only SMS, file management, and clipboard sharing.

Built with Tauri 2, Rust, React 19 and scrcpy.

> Status: USB and Wi-Fi connections, device facts, read-only SMS with new-message notifications, two-way file browsing and transfers, live screen mirroring with audio and input, and text clipboard sync are wired.

## What is here

- **Overview** — device stage, connection facts, battery/storage, start mirror, and a verification-code prompt when an SMS code arrives. When no phone is connected it shows a short USB setup flow and disables device-only navigation.
- **Mirror** — live screen embedded in the mirror canvas, system audio, mouse/keyboard control, stream settings, input toggles, and automatic portrait/landscape fit.
- **Files** — live phone and computer browsing, upload/download, new folders, copy/cut/paste, rename, delete, drag and drop, progress and transfer queue.
- **Messages** — read-only inbox, thread view, search, verification-code copy, and in-app plus Windows notifications for new SMS.
- **Settings** — Wi-Fi pairing and wireless debugging, auto-connect and reconnect switches, ADB detection, appearance, mirror, audio, clipboard, SMS notifications, close-to-tray, Windows startup, about.
- **Shell** — top navigation bar, custom window controls, tray menu, close-to-tray, light/dark/system theme, zh/en.

## Requirements

- Windows 10/11 (WebView2 runtime)
- Node.js 22+
- Rust 1.80+
- For development only: Android SDK Platform-Tools (`adb`) and scrcpy 5.x
  (`winget install Google.PlatformTools`, `winget install Genymobile.scrcpy`).
  Release installers bundle both.
- Phone with USB debugging enabled (or wireless debugging for a cable-free connection)

## Run

```powershell
npm install
npm run dev          # browser preview at http://localhost:1420
npm run tauri dev    # native desktop window
```

The browser preview uses mock data. The Tauri backend exposes `app_info`, `list_devices`, `get_device_info`, `query_sms`, `list_files`, `start_mirror`, `update_mirror_rect` and `stop_mirror`; paging and file transfer come next.

`adb` and `scrcpy` are resolved from `ADB_PATH`/`SCRCPY_PATH` first, then from the installer's bundled `resources\scrcpy` folder, then from `PATH`, WinGet or the Android SDK path. The mirror embeds the scrcpy window as a native child of the app window, so it follows resizes and window moves. Mirror and stream choices are remembered; changing them on the Mirror page reconnects the mirror automatically, while changes made in Settings apply the next time the mirror starts.

## Build

```powershell
npm run prepare:runtime   # copies scrcpy + adb into src-tauri/resources/scrcpy
npm run tauri build
```

`prepare:runtime` finds WinGet installs automatically, or set `SCRCPY_SOURCE` and `ADB_SOURCE` to existing folders. The Windows installer is written to `src-tauri/target/release/bundle/nsis/` and includes both runtimes, so the installed app needs no separate scrcpy or platform-tools installation.

## SMS permission

The read-only SMS view uses the existing `shell` package; no APK is installed.

```powershell
adb shell pm grant com.android.shell android.permission.READ_SMS
adb shell "content query --uri content://sms/inbox --projection address:body:date"
```

If the query returns `SecurityException`, the device does not allow granting `READ_SMS` to the shell package and the SMS feature must fall back to notification-only capture.

## Wi-Fi

Settings → Connection → Wi-Fi connects without a cable. On Android 11+ open **Wireless debugging** on the phone, use **Pair device with pairing code**, and enter the pairing port and six-digit code; then connect to the main wireless-debugging address. On older devices keep USB attached and press **Enable wireless debugging over USB** — the app runs `adb tcpip 5555`, reads the phone's Wi-Fi address, and connects.

The Wi-Fi panel also lists endpoints advertised over mDNS and remembers the last address. When auto-connect or reconnect is enabled, the app retries that address after a disconnect. Pressing **Disconnect Wi-Fi** forgets it so the app does not immediately reconnect.

## Clipboard

While mirroring, scrcpy shares text between the Windows and Android clipboards (disable it under Settings → Clipboard → Share clipboard while mirroring). **Background two-way sync** in Settings → Clipboard is on by default and works without a mirror. The app polls both clipboards, pushes desktop copies to the phone and pulls phone copies back, and shows the last direction, time and a short preview. **Send to phone** and **Read from phone** force a single direction.

Background sync uses `cmd clipboard get-text` / `set-text` (Android 10+). Some ROMs block background clipboard access or fail while the phone is locked; the panel reports the error and the manual buttons still work. Clipboard text is never stored by the app.

## File management

Files has live panes for the phone (`/sdcard`) and the computer (starting in Downloads). Click a row to select it, Ctrl+click to add or remove rows, Shift+click to extend a range, and Ctrl+A to select everything in the active pane. A selection reveals a contextual toolbar with transfer, copy, cut, paste and delete actions, plus rename when exactly one item is selected; right-click opens the same actions, and the keyboard shortcuts are Ctrl+C, Ctrl+X, Ctrl+V, F2 and Delete. Drag one or several selected rows from one pane to the other to upload or download them, drop on a folder row to target that folder, and hold Ctrl while dragging inside one pane to copy instead of move. Files dragged from Windows Explorer onto the phone pane are uploaded to the current phone folder.

New folders, rename and delete work on both sides; deleting a folder removes its contents after confirmation. Uploads and downloads run through the transfer queue with progress, folders are transferred recursively, active transfers can be cancelled, and the queue keeps running while you visit other pages.

## SMS notifications

While a phone is connected, the app polls the SMS provider in the background (every 6 seconds) for incoming messages newer than the last seen one. New messages show up as a rich in-app card and a Windows notification. Verification codes also surface in the Overview banner, can be copied from either place, and link straight to the conversation. The first run only looks back a few minutes, so historical messages are not replayed.

In Settings → Notifications you can turn notifications off or hide message content and codes. The nav badge counts messages received during the current app session and clears when the Messages page is opened.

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
3. [x] New SMS notifications: Windows toast, in-app card, verification-code copy.
4. [x] Live mirror via scrcpy: video, system audio, mouse/keyboard, embedded window.
5. [x] Phone and computer file browsing, upload/download, new folders, transfer queue.
6. [x] Bundled scrcpy and adb runtime.
7. [x] Two-way text clipboard sync (scrcpy plus a background ADB bridge).
8. Background control-only mirror session.
9. [x] Wi-Fi pairing and same-LAN auto-connect.
10. Public GitHub release, unsigned installer + SHA-256, later code signing.

## Security

No account, no telemetry, no cloud. SMS and file data stay between the phone and this computer over ADB. See `LICENSE` (MIT).
