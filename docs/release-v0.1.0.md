# vivo-connector v0.1.0

First public Windows build.

## Highlights

- Live scrcpy mirror embedded in the app, with system audio, mouse and keyboard control, and automatic portrait/landscape fit.
- Read-only SMS with a verification-code banner, Windows notifications and an unread badge.
- Two-way file manager: multi-select, drag and drop, copy/cut/paste, rename, delete, new folders, transfer queue and cancellation.
- Device overview, live device facts, and persistent auto-connect, reconnect, close-to-tray and Windows startup settings.
- USB and Wi-Fi connections: Android 11+ pairing, mDNS discovery, USB one-click `adb tcpip`, and same-LAN auto-reconnect.
- Text clipboard sync: scrcpy while mirroring, plus an optional background two-way bridge with live status and manual send/receive.
- Bundled scrcpy 5.0.1 and adb 37.0.4 — the installer needs no separate scrcpy or platform-tools installation.

## Install

1. Download `vivo-connector_0.1.0_x64-setup.exe`.
2. Run the installer (Windows SmartScreen may warn because this build is unsigned).
3. Enable USB debugging on the phone and connect it over USB.
4. For SMS, grant the read-only shell permission once:

```powershell
adb shell pm grant com.android.shell android.permission.READ_SMS
```

## Notes

- Windows 10/11 with the WebView2 runtime.
- Installer size: 10.78 MB; installed footprint: 37.36 MB (bundled runtimes included).
- The app connects over USB or Wi-Fi on the same LAN.
- Text clipboard sync uses scrcpy while mirroring and an optional background ADB bridge; some ROMs restrict background clipboard access.
- SHA-256: `9CF108EA073170A1C6FCBC989BDB36BED71A0A2D57333D720EB00F272CB4E530`
