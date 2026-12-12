param(
    [string]$ScrcpySource = $env:SCRCPY_SOURCE,
    [string]$AdbSource = $env:ADB_SOURCE
)

$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$destination = Join-Path $root "src-tauri\resources\scrcpy"

function Find-ScrcpyDirectory {
    param([string]$Explicit)

    if ($Explicit) {
        if (Test-Path (Join-Path $Explicit "scrcpy.exe")) {
            return (Resolve-Path $Explicit).Path
        }
        throw "SCRCPY_SOURCE does not contain scrcpy.exe: $Explicit"
    }

    $packages = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
    if (Test-Path $packages) {
        $candidates = @(Get-ChildItem $packages -Directory -Filter "Genymobile.scrcpy_*" |
            ForEach-Object {
                Get-ChildItem $_.FullName -Recurse -Filter "scrcpy.exe" -File |
                    Select-Object -ExpandProperty DirectoryName
            } |
            Sort-Object -Descending)

        if ($candidates) {
            return $candidates[0]
        }
    }

    $onPath = Get-Command scrcpy.exe -ErrorAction SilentlyContinue
    if ($onPath) {
        return (Split-Path -Parent $onPath.Source)
    }

    throw "scrcpy was not found. Install it with 'winget install Genymobile.scrcpy' or set SCRCPY_SOURCE."
}

function Find-AdbDirectory {
    param([string]$Explicit, [string]$ScrcpyDirectory)

    if ($Explicit) {
        if (Test-Path (Join-Path $Explicit "adb.exe")) {
            return (Resolve-Path $Explicit).Path
        }
        throw "ADB_SOURCE does not contain adb.exe: $Explicit"
    }

    $packages = Join-Path $env:LOCALAPPDATA "Microsoft\WinGet\Packages"
    if (Test-Path $packages) {
        $candidates = @(Get-ChildItem $packages -Directory -Filter "Google.PlatformTools_*" |
            ForEach-Object {
                $candidate = Join-Path $_.FullName "platform-tools"
                if (Test-Path (Join-Path $candidate "adb.exe")) {
                    $candidate
                }
            } |
            Sort-Object -Descending)

        if ($candidates) {
            return $candidates[0]
        }
    }

    if (Test-Path (Join-Path $ScrcpyDirectory "adb.exe")) {
        return $ScrcpyDirectory
    }

    $onPath = Get-Command adb.exe -ErrorAction SilentlyContinue
    if ($onPath) {
        return (Split-Path -Parent $onPath.Source)
    }

    throw "adb was not found. Install Android SDK Platform-Tools or set ADB_SOURCE."
}

$scrcpyDirectory = Find-ScrcpyDirectory $ScrcpySource
$adbDirectory = Find-AdbDirectory $AdbSource $scrcpyDirectory

New-Item -ItemType Directory -Force -Path $destination | Out-Null
Get-ChildItem $destination -Force |
    Where-Object { $_.Name -ne "README.md" } |
    Remove-Item -Recurse -Force

Copy-Item (Join-Path $scrcpyDirectory "*") $destination -Recurse -Force

foreach ($file in @("adb.exe", "AdbWinApi.dll", "AdbWinUsbApi.dll")) {
    $source = Join-Path $adbDirectory $file
    if (Test-Path $source) {
        Copy-Item $source (Join-Path $destination $file) -Force
    }
}

$notice = Join-Path $adbDirectory "NOTICE.txt"
if (Test-Path $notice) {
    Copy-Item $notice (Join-Path $destination "NOTICE-adb.txt") -Force
}

$total = (Get-ChildItem $destination -Recurse -File | Measure-Object Length -Sum).Sum
$scrcpyVersion = & (Join-Path $destination "scrcpy.exe") --version | Select-Object -First 1
$adbVersion = & (Join-Path $destination "adb.exe") version | Select-Object -First 1

Write-Output "Runtime prepared in $destination"
Write-Output "$scrcpyVersion"
Write-Output "$adbVersion"
Write-Output ("Total size: {0:N1} MB" -f ($total / 1MB))
