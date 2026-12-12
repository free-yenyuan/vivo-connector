# vivo-connector v0.1.0

First public Windows build.

## Highlights

- Live scrcpy mirror embedded in the app, with system audio, mouse and keyboard control, and automatic portrait/landscape fit.
- Read-only SMS with a verification-code banner, Windows notifications and an unread badge.
- Two-way file manager: multi-select, drag and drop, copy/cut/paste, rename, delete, new folders, transfer queue and cancellation.
- Device overview, live device facts, and persistent auto-connect, reconnect, close-to-tray and Windows startup settings.
- USB and Wi-Fi connections: Android 11+ pairing, mDNS discovery, USB one-click `adb tcpip`, and same-LAN auto-reconnect.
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
- Installer size: 10.76 MB; installed footprint: 37.30 MB (bundled runtimes included).
- The app connects over USB or Wi-Fi on the same LAN.
- Clipboard sync is currently handled by scrcpy while the mirror is running.
- SHA-256: `57EE29D2C2B6A8C958D9C263FE985B1A9AE9D360725F8A006DF23E4AD5577D2B`
