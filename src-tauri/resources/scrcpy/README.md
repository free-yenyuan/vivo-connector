# Bundled runtime

`npm run prepare:runtime` copies a scrcpy 5.x build and a current
`adb` into this folder so the installer works on a machine that has
never installed Android SDK Platform-Tools or scrcpy.

The binaries are intentionally not committed. Run the script once
before `npm run tauri build`, or point it at your own copies:

```powershell
npm run prepare:runtime
$env:SCRCPY_SOURCE = "D:\tools\scrcpy-win64-v5.0.1"
$env:ADB_SOURCE = "D:\tools\platform-tools"
npm run prepare:runtime
```

The installer places this folder at `resources\scrcpy` next to the
application executable. `find_scrcpy` and `find_adb` look there first.
