# vivo-connector

[English](README.md) | 简体中文

面向 iQOO 12 Pro（以及其他 Android 手机）的轻量 Windows 桌面桥接工具：实时投屏、鼠标键盘控制、系统声音、只读短信、文件管理、剪贴板共享。

基于 Tauri 2、Rust、React 19 和 scrcpy 构建。

> 状态：USB 与 Wi-Fi 连接、设备信息、只读短信与新短信提示、手机/电脑文件浏览与双向传输、带声音和输入的实时投屏、文本剪贴板同步均已接通。

## 功能

- **总览** — 设备展示、连接信息、电池/存储、开始镜像；收到短信验证码时显示提示条。未连接手机时显示简短的 USB 连接指引，并禁用仅设备可用的导航。
- **镜像** — 实时画面嵌入镜像画布，支持系统声音、鼠标键盘控制、串流设置和输入开关，自动适配横竖屏。
- **文件** — 手机 / 电脑实时浏览、上传下载、新建文件夹、复制/剪切/粘贴、重命名、删除、拖拽、进度与传输队列。
- **短信** — 只读收件箱、会话视图、搜索、验证码复制，新短信应用内提示与 Windows 通知。
- **设置** — Wi-Fi 配对与无线调试、自动连接与断线重连开关、ADB 检测、外观、镜像、声音、剪贴板、短信通知、关闭到托盘、开机自启、关于。
- **外壳** — 顶部导航、自定义窗口按钮、托盘菜单、关闭到托盘、浅色/深色/跟随系统、中英文切换。

## 环境要求

- Windows 10/11（WebView2 运行时）
- Node.js 22+
- Rust 1.80+
- 仅开发时需要：Android SDK Platform-Tools（`adb`）和 scrcpy 5.x
  （`winget install Google.PlatformTools`、`winget install Genymobile.scrcpy`）。
  发布安装包已内置两者。
- 已开启 USB 调试的手机（使用 Wi-Fi 时也可只开启无线调试）

## 运行

```powershell
npm install
npm run dev          # 浏览器预览 http://localhost:1420
npm run tauri dev    # 原生桌面窗口
```

浏览器预览使用模拟数据。Tauri 后端提供 `app_info`、`list_devices`、`get_device_info`、`query_sms`、`list_files`、`start_mirror`、`update_mirror_rect` 和 `stop_mirror`；分页和文件传输随后接入。

`adb` 和 `scrcpy` 会优先使用 `ADB_PATH` / `SCRCPY_PATH`，其次使用安装包内的 `resources\scrcpy`，最后才查找 `PATH`、WinGet 或 Android SDK。镜像把 scrcpy 窗口作为应用窗口的原生子窗口嵌入，因此会跟随窗口缩放和移动。镜像与串流设置会被记住；在镜像页修改后会自动重连生效，在设置页修改则在下次开始镜像时生效。

## 构建

```powershell
npm run prepare:runtime   # 把 scrcpy 和 adb 复制到 src-tauri/resources/scrcpy
npm run tauri build
```

`prepare:runtime` 会自动查找 WinGet 安装，也可以用 `SCRCPY_SOURCE`、`ADB_SOURCE` 指向已有目录。Windows 安装包输出到 `src-tauri/target/release/bundle/nsis/`，其中已包含两个运行时，安装后无需另外安装 scrcpy 或 platform-tools。

## 短信权限

只读短信使用系统已有的 `shell` 包，不安装任何 APK。

```powershell
adb shell pm grant com.android.shell android.permission.READ_SMS
adb shell "content query --uri content://sms/inbox --projection address:body:date"
```

如果查询返回 `SecurityException`，说明设备不允许给 `shell` 包授予 `READ_SMS`，短信功能只能退回到仅通知捕获。

## Wi-Fi

在「设置 → 连接 → Wi-Fi」里可以不用数据线连接。Android 11+ 先在手机上打开「无线调试 → 使用配对码配对设备」，把配对端口和六位配对码填进应用，再连接无线调试主地址。旧设备保持 USB 连接，点「通过 USB 开启无线调试」，应用会执行 `adb tcpip 5555`、读取手机 Wi-Fi 地址并连接。

Wi-Fi 面板还会列出通过 mDNS 广播的无线调试端点，并记住上次地址。开启自动连接或断线重连后，断线时会自动重试该地址。点「断开 Wi-Fi」会忘记该地址，避免立刻又自动连回去。

## 剪贴板

镜像运行时，scrcpy 会在电脑和手机之间共享文本剪贴板（可在「设置 → 剪贴板 → 镜像时共享剪贴板」关闭）。不开镜像时，「设置 → 剪贴板 → 后台双向同步」默认开启：应用会轮询两侧剪贴板，把电脑复制的内容推到手机，也把手机复制的内容拉回电脑，并显示最近一次方向、时间和简短预览。「发送到手机」和「从手机读取」可以手动触发单向同步。

后台同步使用 `cmd clipboard get-text` / `set-text`（Android 10+）。部分 ROM 会限制后台读取，锁屏时也可能失败，面板会显示错误；手动按钮仍然可用。应用不会保存剪贴板内容。

## 文件管理

文件页提供手机（`/sdcard`）和电脑（默认打开「下载」）两个实时窗格。单击选中一行，Ctrl+单击可增减选择，Shift+单击可连续选择，Ctrl+A 全选当前窗格。选中后顶部会出现上下文工具栏，包含传输、复制、剪切、粘贴和删除；只选中一项时还可以重命名。右键菜单提供同样的操作，键盘快捷键为 Ctrl+C、Ctrl+X、Ctrl+V、F2 和 Delete。把一个或多个选中项从一个窗格拖到另一个窗格即可上传或下载，拖到文件夹行上会放入该文件夹；在同一窗格内按住 Ctrl 拖动则是复制而不是移动。从 Windows 资源管理器拖到手机窗格的文件会直接上传到手机当前目录。

新建文件夹、重命名和删除在两侧都可用；删除文件夹会先确认，然后连同内容一起删除。上传和下载会进入传输队列并显示进度，文件夹会递归传输，进行中的任务可以取消，切换页面时队列仍会继续运行。

## 短信通知

手机连接后，应用会在后台每 6 秒轮询一次短信库，只读取比上次记录更新的来信。新短信会显示为应用内提示卡和 Windows 通知；验证码同时会显示在首页横幅上，两处都能直接复制，也能跳转到对应会话。首次运行只回看最近几分钟，不会把历史短信重新提示一遍。

在「设置 → 通知」里可以关闭新短信通知，或隐藏短信内容和验证码。导航栏的短信徽标只统计本次应用运行期间收到的新短信，进入短信页后清零。

## 设计

UI 规则见 [`docs/ui-standard.md`](docs/ui-standard.md)：每页只做一件事、紧凑的 `PageBar`、不重复导航、不写装饰性标签、每页一个主操作，未连接手机时禁用仅设备可用的标签页。

- 浅色与深色主题，默认跟随系统。
- 中英文案，包括托盘标签。
- 暖纸色/石墨色上的钴蓝信号色；不使用紫色，不使用图库配图。
- 浮动胶囊导航；没有常驻侧栏，也没有全局搜索框。
- 关闭按钮隐藏到托盘；从托盘菜单退出。

## 路线图

1. [x] USB 设备发现与设备信息。
2. [x] 基于 `content query` 的只读短信页。
3. [x] 新短信提示：Windows 通知、应用内提示卡、验证码复制。
4. [x] 通过 scrcpy 实现实时镜像：视频、系统声音、鼠标键盘、嵌入窗口。
5. [x] 手机与电脑文件浏览、上传下载、新建文件夹、传输队列。
6. [x] 内置 scrcpy 与 adb 运行时。
7. [x] 文本剪贴板双向同步（scrcpy + 后台 ADB 桥接）。
8. 后台仅控制镜像会话。
9. [x] Wi-Fi 配对与同一局域网自动连接。
10. 公开发布 GitHub Release、未签名安装包 + SHA-256，之后再做代码签名。

## 安全

无账号、无遥测、无云端。短信和文件数据只在手机与本机之间通过 ADB 传输。许可证见 `LICENSE`（MIT）。
