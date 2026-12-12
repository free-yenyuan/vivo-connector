import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Lang } from "./types";

const messages: Record<string, { zh: string; en: string }> = {
  "app.name": { zh: "vivo-connector", en: "vivo-connector" },
  "app.tagline": { zh: "Android bridge", en: "Android bridge" },
  "app.version": { zh: "v0.1.0", en: "v0.1.0" },

  "nav.overview": { zh: "总览", en: "Overview" },
  "nav.mirror": { zh: "镜像", en: "Mirror" },
  "nav.files": { zh: "文件", en: "Files" },
  "nav.messages": { zh: "短信", en: "Messages" },
  "nav.settings": { zh: "设置", en: "Settings" },

  "status.connected": { zh: "已连接", en: "Connected" },
  "status.disconnected": { zh: "未连接", en: "Disconnected" },
  "status.connecting": { zh: "连接中", en: "Connecting" },
  "status.usb": { zh: "USB", en: "USB" },
  "status.wifi": { zh: "Wi-Fi", en: "Wi-Fi" },
  "status.readOnly": { zh: "只读", en: "Read-only" },
  "status.live": { zh: "实时", en: "LIVE" },
  "status.preview": { zh: "预览", en: "PREVIEW" },

  "common.reconnect": { zh: "重新连接", en: "Reconnect" },
  "common.disconnect": { zh: "断开", en: "Disconnect" },
  "common.connect": { zh: "连接", en: "Connect" },
  "common.cancel": { zh: "取消", en: "Cancel" },
  "common.close": { zh: "关闭", en: "Close" },
  "common.copy": { zh: "复制", en: "Copy" },
  "common.copied": { zh: "已复制", en: "Copied" },
  "common.refresh": { zh: "刷新", en: "Refresh" },
  "common.search": { zh: "搜索", en: "Search" },
  "common.save": { zh: "保存", en: "Save" },
  "common.beta": { zh: "Beta", en: "Beta" },
  "common.comingSoon": { zh: "即将支持", en: "Coming soon" },
  "common.on": { zh: "开", en: "On" },
  "common.off": { zh: "关", en: "Off" },
  "common.system": { zh: "跟随系统", en: "System" },
  "common.light": { zh: "浅色", en: "Light" },
  "common.dark": { zh: "深色", en: "Dark" },
  "common.chinese": { zh: "中文", en: "Chinese" },
  "common.english": { zh: "English", en: "English" },
  "common.items": { zh: "项", en: "items" },
  "common.free": { zh: "可用", en: "free" },
  "common.of": { zh: "共", en: "of" },
  "common.events": { zh: "次活动", en: "events" },
  "common.files": { zh: "个文件", en: "files" },
  "common.threads": { zh: "个会话", en: "threads" },
  "common.used": { zh: "已用", en: "used" },
  "common.dragDrop": { zh: "拖拽", en: "drag & drop" },
  "common.notConfigured": { zh: "未配置", en: "Not configured" },

  "titlebar.palette": { zh: "命令", en: "Command" },
  "titlebar.theme": { zh: "切换主题", en: "Toggle theme" },

  "overview.eyebrow": { zh: "设备 / DEVICE", en: "DEVICE" },
  "overview.desc": {
    zh: "通过 USB 连接，所有数据只在本机处理。",
    en: "Connected over USB. Everything stays on this computer.",
  },
  "overview.connection": { zh: "连接状态", en: "Connection" },
  "overview.stable": { zh: "连接稳定", en: "Connection stable" },
  "overview.noDevice": { zh: "未连接设备", en: "No device connected" },
  "overview.noDeviceDesc": {
    zh: "用 USB 或 Wi-Fi 连接手机后开始",
    en: "Connect your phone over USB or Wi-Fi",
  },
  "overview.connect": { zh: "连接设备", en: "Connect device" },
  "overview.wifiSetup": { zh: "Wi-Fi 连接", en: "Wi-Fi connection" },
  "overview.scan": { zh: "重新扫描", en: "Scan again" },
  "overview.steps": { zh: "连接步骤", en: "Setup" },
  "overview.step1": {
    zh: "开启 USB / 无线调试",
    en: "Enable USB or wireless debugging",
  },
  "overview.step1Hint": {
    zh: "设置 → 关于手机 → 连续点版本号",
    en: "Settings → About phone → tap build number",
  },
  "overview.step2": { zh: "连接电脑", en: "Connect to this computer" },
  "overview.step2Hint": {
    zh: "用数据线，或在设置中使用 Wi-Fi",
    en: "Use a cable, or set up Wi-Fi in Settings",
  },
  "overview.step3": { zh: "在手机上允许调试", en: "Allow debugging on the phone" },
  "overview.step3Hint": {
    zh: "在弹窗中勾选“始终允许”",
    en: "Tap “Always allow” on the phone",
  },
  "overview.navDisabled": { zh: "连接设备后可用", en: "Connect a device first" },
  "overview.adbReady": { zh: "ADB 37.0.4 · 已就绪", en: "ADB 37.0.4 · ready" },
  "overview.codeReceived": {
    zh: "收到短信验证码",
    en: "Verification code received",
  },
  "overview.codeFrom": {
    zh: "来自 {sender} · {time}",
    en: "From {sender} · {time}",
  },
  "overview.viewMessage": { zh: "查看短信", en: "View message" },
  "overview.dismiss": { zh: "忽略", en: "Dismiss" },
  "overview.justNow": { zh: "刚刚", en: "Just now" },
  "overview.transport": { zh: "传输方式", en: "Transport" },
  "overview.adb": { zh: "ADB 版本", en: "ADB version" },
  "overview.latency": { zh: "延迟", en: "Latency" },
  "overview.battery": { zh: "电量", en: "Battery" },
  "overview.storage": { zh: "存储", en: "Storage" },
  "overview.android": { zh: "系统", en: "Android" },
  "overview.display": { zh: "屏幕", en: "Display" },
  "overview.usbVersion": { zh: "USB 版本", en: "USB" },
  "overview.quick.mirror": { zh: "实时镜像", en: "Live mirror" },
  "overview.quick.mirrorHint": { zh: "2K · 60 fps", en: "2K · 60 fps" },
  "overview.quick.files": { zh: "文件管理", en: "Files" },
  "overview.quick.filesHint": { zh: "上传 · 下载", en: "Upload · download" },
  "overview.quick.messages": { zh: "短信", en: "Messages" },
  "overview.quick.messagesHint": { zh: "3 条未读", en: "3 unread" },
  "overview.quick.clipboard": { zh: "剪贴板", en: "Clipboard" },
  "overview.quick.clipboardHint": { zh: "文本双向同步", en: "Text sync" },
  "overview.recent": { zh: "最近", en: "Recent" },
  "overview.recent.empty": { zh: "暂无活动", en: "Nothing yet" },
  "overview.capabilities": { zh: "能力", en: "Capabilities" },
  "overview.capabilities.mirror": { zh: "画面与控制", en: "Screen & control" },
  "overview.capabilities.files": { zh: "文件系统", en: "File system" },
  "overview.capabilities.sms": { zh: "短信只读", en: "SMS, read-only" },
  "overview.capabilities.clipboard": { zh: "共享剪贴板", en: "Shared clipboard" },
  "overview.phonePreview": { zh: "设备预览", en: "Device preview" },
  "overview.waiting": { zh: "等待设备", en: "Waiting for device" },
  "overview.waitingHint": {
    zh: "用 USB 或 Wi-Fi 连接手机后开始",
    en: "Connect your phone over USB or Wi-Fi",
  },
  "overview.lastSeen": { zh: "上次连接 09:41", en: "Last connected 09:41" },

  "mirror.eyebrow": { zh: "镜像 / MIRROR", en: "MIRROR" },
  "mirror.desc": {
    zh: "实时画面、鼠标键盘与系统声音。",
    en: "Live screen, mouse and keyboard, system audio.",
  },
  "mirror.fullscreen": { zh: "全屏", en: "Fullscreen" },
  "mirror.screenshot": { zh: "截图", en: "Screenshot" },
  "mirror.audio": { zh: "声音", en: "Audio" },
  "mirror.rotate": { zh: "旋转", en: "Rotate" },
  "mirror.dragHint": {
    zh: "拖入 APK 可直接安装；文件传输请用「文件」页",
    en: "Drop an APK to install; use Files for transfers",
  },
  "mirror.stream": { zh: "串流设置", en: "Stream" },
  "mirror.resolution": { zh: "分辨率", en: "Resolution" },
  "mirror.fps": { zh: "帧率", en: "Frame rate" },
  "mirror.bitrate": { zh: "码率", en: "Bitrate" },
  "mirror.codec": { zh: "编码", en: "Codec" },
  "mirror.input": { zh: "输入", en: "Input" },
  "mirror.mouse": { zh: "鼠标", en: "Mouse" },
  "mirror.keyboard": { zh: "键盘", en: "Keyboard" },
  "mirror.clipboard": { zh: "剪贴板", en: "Clipboard" },
  "mirror.stats": { zh: "实时数据", en: "Stats" },
  "mirror.latency": { zh: "延迟", en: "Latency" },
  "mirror.dropped": { zh: "丢帧", en: "Dropped" },
  "mirror.start": { zh: "开始镜像", en: "Start mirror" },
  "mirror.stop": { zh: "停止镜像", en: "Stop mirror" },
  "mirror.starting": { zh: "正在启动镜像…", en: "Starting mirror…" },
  "mirror.idleTitle": { zh: "镜像未开启", en: "Mirror is off" },
  "mirror.idleHint": {
    zh: "开始镜像后，画面、声音和鼠标键盘控制都来自手机",
    en: "Start mirroring to see, hear and control your phone",
  },
  "mirror.failed": { zh: "镜像启动失败", en: "Mirror failed" },
  "mirror.failedToast": { zh: "镜像启动失败", en: "Failed to start mirroring" },
  "mirror.stoppedToast": {
    zh: "镜像已停止：{reason}",
    en: "Mirror stopped: {reason}",
  },
  "mirror.scrcpyMissing": {
    zh: "未找到 scrcpy。请执行 winget install Genymobile.scrcpy，或设置环境变量 SCRCPY_PATH。",
    en: "scrcpy not found. Run winget install Genymobile.scrcpy, or set SCRCPY_PATH.",
  },
  "mirror.noDevice": { zh: "设备未连接", en: "Device is not connected" },
  "mirror.unknownError": { zh: "未知错误", en: "Unknown error" },
  "mirror.controlHint": {
    zh: "鼠标键盘已接管",
    en: "Mouse & keyboard captured",
  },
  "mirror.native": { zh: "原生", en: "Native" },
  "mirror.restartHint": {
    zh: "修改设置后会自动重启镜像以生效",
    en: "Changes restart the mirror automatically",
  },
  "mirror.applying": {
    zh: "正在应用镜像设置…",
    en: "Applying mirror settings…",
  },
  "mirror.quality": { zh: "画质", en: "Quality" },
  "mirror.auto": { zh: "自动", en: "Auto" },
  "mirror.audioHint": { zh: "仅转发系统声音", en: "System audio only" },
  "mirror.fpsValue": { zh: "60 fps", en: "60 fps" },
  "mirror.bitrateValue": { zh: "12 Mbps", en: "12 Mbps" },

  "files.eyebrow": { zh: "文件 / FILES", en: "FILES" },
  "files.desc": {
    zh: "浏览手机与电脑文件，双向传输。",
    en: "Browse both devices and move files both ways.",
  },
  "files.phone": { zh: "手机", en: "Phone" },
  "files.computer": { zh: "电脑", en: "Computer" },
  "files.upload": { zh: "上传", en: "Upload" },
  "files.newFolder": { zh: "新建文件夹", en: "New folder" },
  "files.download": { zh: "下载", en: "Download" },
  "files.delete": { zh: "删除", en: "Delete" },
  "files.storage": { zh: "存储空间", en: "Storage" },
  "files.storageUnknown": { zh: "存储空间未知", en: "Storage unknown" },
  "files.free": { zh: "可用", en: "free" },
  "files.transfers": { zh: "传输队列", en: "Transfers" },
  "files.active": { zh: "传输中", en: "Active" },
  "files.done": { zh: "已完成", en: "Done" },
  "files.cancel": { zh: "取消", en: "Cancel" },
  "files.remove": { zh: "从队列移除", en: "Remove from queue" },
  "files.dropHint": { zh: "拖拽文件到此处上传", en: "Drop files here to upload" },
  "files.empty": { zh: "空文件夹", en: "Empty folder" },
  "files.items": { zh: "项", en: "items" },
  "files.phonePath": { zh: "/sdcard", en: "/sdcard" },
  "files.localPath": { zh: "此电脑 / 下载", en: "This PC / Downloads" },
  "files.remoteHint": { zh: "手机存储", en: "Phone storage" },
  "files.localHint": { zh: "本地磁盘", en: "Local disk" },
  "files.thisComputer": { zh: "此电脑", en: "This PC" },
  "files.open": { zh: "打开", en: "Open" },
  "files.back": { zh: "返回上一级", en: "Back" },
  "files.selectFile": {
    zh: "先在电脑一侧选择文件",
    en: "Select a file on the computer side first",
  },
  "files.folderName": { zh: "文件夹名称", en: "Folder name" },
  "files.folderCreated": { zh: "文件夹已创建", en: "Folder created" },
  "files.uploading": { zh: "正在上传 {name}", en: "Uploading {name}" },
  "files.downloading": { zh: "正在下载 {name}", en: "Downloading {name}" },
  "files.uploadDone": { zh: "已上传 {name}", en: "Uploaded {name}" },
  "files.downloadDone": { zh: "已下载 {name}", en: "Downloaded {name}" },
  "files.transferFailed": {
    zh: "传输失败：{reason}",
    en: "Transfer failed: {reason}",
  },
  "files.failed": { zh: "失败", en: "Failed" },
  "files.cancelled": { zh: "已取消", en: "Cancelled" },
  "files.loading": { zh: "正在读取…", en: "Loading…" },
  "files.emptyTransfers": { zh: "暂无传输任务", en: "No transfers yet" },
  "files.noDevice": { zh: "设备未连接", en: "Device is not connected" },
  "files.rename": { zh: "重命名", en: "Rename" },
  "files.copy": { zh: "复制", en: "Copy" },
  "files.cut": { zh: "剪切", en: "Cut" },
  "files.paste": { zh: "粘贴", en: "Paste" },
  "files.copied": { zh: "已复制 {name}", en: "Copied {name}" },
  "files.cutDone": { zh: "已剪切 {name}", en: "Cut {name}" },
  "files.copiedCount": {
    zh: "已复制 {count} 项",
    en: "Copied {count} items",
  },
  "files.cutCount": {
    zh: "已剪切 {count} 项",
    en: "Cut {count} items",
  },
  "files.selectedCount": {
    zh: "已选择 {count} 项",
    en: "{count} selected",
  },
  "files.renameSingle": {
    zh: "只能重命名一项",
    en: "Rename works on one item",
  },
  "files.pasted": { zh: "已粘贴", en: "Pasted" },
  "files.moved": { zh: "已移动", en: "Moved" },
  "files.renamed": { zh: "已重命名", en: "Renamed" },
  "files.deleted": { zh: "已删除", en: "Deleted" },
  "files.actionFailed": {
    zh: "操作失败：{reason}",
    en: "Action failed: {reason}",
  },
  "files.deleteConfirm": {
    zh: "确定删除“{name}”？",
    en: "Delete “{name}”?",
  },
  "files.deleteConfirmCount": {
    zh: "确定删除选中的 {count} 项？",
    en: "Delete the {count} selected items?",
  },
  "files.deleteWarn": { zh: "删除后不可恢复。", en: "This cannot be undone." },
  "files.deleteFolderWarn": {
    zh: "文件夹及其中所有内容都会被删除。",
    en: "The folder and everything inside it will be deleted.",
  },
  "files.dropHere": { zh: "松开以放置", en: "Drop here" },
  "files.openFolderFirst": {
    zh: "先打开一个文件夹",
    en: "Open a folder first",
  },
  "files.uploadToPhone": { zh: "上传到手机", en: "Upload to phone" },
  "files.downloadToComputer": {
    zh: "下载到电脑",
    en: "Download to computer",
  },

  "messages.eyebrow": { zh: "短信 / MESSAGES", en: "MESSAGES" },
  "messages.desc": {
    zh: "只读查看手机短信，不修改、不发送。",
    en: "Read phone messages without changing or sending anything.",
  },
  "messages.readOnly": { zh: "只读", en: "Read-only" },
  "messages.search": { zh: "搜索短信", en: "Search messages" },
  "messages.composerDisabled": {
    zh: "只读模式，不支持发送",
    en: "Read-only mode. Sending is disabled.",
  },
  "messages.copyCode": { zh: "复制验证码", en: "Copy code" },
  "messages.copied": { zh: "验证码已复制", en: "Code copied" },
  "messages.today": { zh: "今天", en: "Today" },
  "messages.yesterday": { zh: "昨天", en: "Yesterday" },
  "messages.sim": { zh: "卡 1", en: "SIM 1" },
  "messages.noResults": { zh: "没有匹配的短信", en: "No matching messages" },
  "messages.loading": { zh: "正在读取短信…", en: "Reading messages…" },
  "messages.select": { zh: "选择一条会话", en: "Select a conversation" },
  "messages.unread": { zh: "未读", en: "unread" },
  "messages.count": { zh: "条短信", en: "messages" },
  "sms.codeLabel": { zh: "验证码", en: "Code" },
  "sms.newMessage": { zh: "新短信", en: "New SMS" },
  "sms.hiddenBody": {
    zh: "收到一条新短信，打开应用查看。",
    en: "New message received. Open the app to view.",
  },
  "sms.more": { zh: "另有 {count} 条新短信", en: "{count} more new messages" },
  "sms.view": { zh: "查看短信", en: "View messages" },
  "sms.testSender": { zh: "招商银行", en: "China Merchants Bank" },
  "sms.testBody": {
    zh: "您正在进行账户登录验证，验证码 482913，5 分钟内有效。请勿向他人透露。",
    en: "Your verification code is 482913. It expires in 5 minutes. Never share it.",
  },

  "settings.eyebrow": { zh: "设置 / SETTINGS", en: "SETTINGS" },
  "settings.desc": {
    zh: "连接、画面、外观与托盘行为。",
    en: "Connection, stream, appearance and tray behaviour.",
  },
  "settings.nav.connection": { zh: "连接", en: "Connection" },
  "settings.nav.appearance": { zh: "外观", en: "Appearance" },
  "settings.nav.mirror": { zh: "镜像", en: "Mirror" },
  "settings.nav.audio": { zh: "声音", en: "Audio" },
  "settings.nav.clipboard": { zh: "剪贴板", en: "Clipboard" },
  "settings.nav.notifications": { zh: "通知", en: "Notifications" },
  "settings.nav.tray": { zh: "托盘", en: "Tray" },
  "settings.nav.about": { zh: "关于", en: "About" },
  "settings.localOnly": { zh: "仅本机", en: "Only local" },
  "settings.connection.general": { zh: "通用", en: "General" },
  "settings.connection.network": { zh: "网络", en: "Network" },
  "settings.connection.autoConnect": { zh: "启动时自动连接", en: "Auto-connect on launch" },
  "settings.connection.autoConnectHint": { zh: "启动时自动连接已插入的设备", en: "Connect a plugged-in device on launch" },
  "settings.connection.reconnect": { zh: "断线自动重连", en: "Auto-reconnect" },
  "settings.connection.adbFound": { zh: "ADB {version} · 已找到", en: "ADB {version} · found" },
  "settings.connection.adbMissing": { zh: "未找到 ADB", en: "ADB not found" },
  "settings.connection.adbPreview": {
    zh: "ADB 检测仅在桌面应用中可用",
    en: "ADB detection is available in the desktop app",
  },
  "settings.connection.usbFirst": { zh: "USB 优先", en: "Prefer USB" },
  "settings.connection.usbFirstHint": { zh: "同时可用时优先使用 USB", en: "Use USB when both are available" },
  "settings.connection.wifi": { zh: "Wi-Fi 连接", en: "Wi-Fi" },
  "settings.connection.wifiHint": { zh: "需要电脑与手机在同一局域网", en: "PC and phone must share a LAN" },
  "settings.connection.wifiAction": { zh: "配置 Wi-Fi", en: "Set up Wi-Fi" },
  "settings.connection.wifiConnected": {
    zh: "已通过 Wi-Fi 连接 {address}",
    en: "Connected over Wi-Fi at {address}",
  },
  "settings.connection.wifiUsbReady": {
    zh: "USB 已连接，可开启无线调试",
    en: "USB connected; wireless debugging can be enabled",
  },
  "settings.connection.wifiDisconnected": {
    zh: "未连接无线设备",
    en: "No wireless device connected",
  },
  "settings.connection.wifiPanelHint": {
    zh: "Android 11+ 先配对再连接；旧设备可直接用 USB 一键开启。",
    en: "On Android 11+ pair first, then connect. Older devices can switch over USB.",
  },
  "settings.connection.wifiHost": { zh: "手机 IP", en: "Phone IP" },
  "settings.connection.wifiPort": { zh: "端口", en: "Port" },
  "settings.connection.wifiConnect": { zh: "连接", en: "Connect" },
  "settings.connection.wifiDisconnect": {
    zh: "断开 Wi-Fi",
    en: "Disconnect Wi-Fi",
  },
  "settings.connection.wifiEnable": {
    zh: "通过 USB 开启无线调试",
    en: "Enable wireless debugging over USB",
  },
  "settings.connection.wifiEnableHint": {
    zh: "保持 USB 连接，应用会切换到 5555 端口。",
    en: "Keep the USB cable connected while the app switches to port 5555.",
  },
  "settings.connection.wifiSwitch": { zh: "切换", en: "Switch" },
  "settings.connection.wifiPairing": {
    zh: "首次配对（Android 11+）",
    en: "First-time pairing (Android 11+)",
  },
  "settings.connection.wifiPairingHint": {
    zh: "在手机「无线调试 → 使用配对码配对设备」中查看端口和六位配对码。",
    en: "Find the port and six-digit code under Wireless debugging → Pair device with pairing code.",
  },
  "settings.connection.wifiPairPort": { zh: "配对端口", en: "Pairing port" },
  "settings.connection.wifiPairCode": { zh: "配对码", en: "Pairing code" },
  "settings.connection.wifiPair": { zh: "配对并连接", en: "Pair and connect" },
  "settings.connection.wifiDiscovered": {
    zh: "发现的无线调试设备",
    en: "Discovered wireless devices",
  },
  "settings.connection.wifiNone": {
    zh: "未发现设备，请确认手机和电脑在同一局域网，并已开启无线调试。",
    en: "Nothing found. Make sure both devices are on the same LAN and wireless debugging is on.",
  },
  "settings.connection.wifiRefresh": { zh: "重新发现", en: "Discover again" },
  "settings.connection.wifiKindConnect": { zh: "连接", en: "Connect" },
  "settings.connection.wifiKindPair": { zh: "配对", en: "Pair" },
  "settings.connection.wifiPreview": {
    zh: "Wi-Fi 连接仅在桌面应用中可用",
    en: "Wi-Fi connections are available in the desktop app",
  },
  "settings.connection.wifiConnectSuccess": {
    zh: "已连接到 {address}",
    en: "Connected to {address}",
  },
  "settings.connection.wifiDisconnectedToast": {
    zh: "已断开 Wi-Fi",
    en: "Wi-Fi disconnected",
  },
  "settings.connection.wifiPaired": {
    zh: "配对成功，正在连接…",
    en: "Paired; connecting…",
  },
  "settings.connection.wifiPairHint": {
    zh: "请输入手机显示的六位配对码",
    en: "Enter the six-digit code shown on the phone",
  },
  "settings.connection.wifiPairFields": {
    zh: "请填写手机 IP 和配对端口",
    en: "Enter the phone IP and pairing port",
  },
  "settings.connection.wifiPairCodeHint": {
    zh: "配对码必须是六位数字",
    en: "The pairing code must be six digits",
  },
  "settings.connection.wifiFailed": {
    zh: "Wi-Fi 操作失败：{reason}",
    en: "Wi-Fi failed: {reason}",
  },
  "settings.connection.adbPath": { zh: "ADB 路径", en: "ADB path" },
  "settings.connection.detect": { zh: "检测", en: "Detect" },
  "settings.connection.diagnostics": { zh: "网络诊断", en: "Diagnostics" },
  "settings.connection.sameNetwork": { zh: "同一网段", en: "Same subnet" },
  "settings.appearance.interface": { zh: "界面", en: "Interface" },
  "settings.appearance.theme": { zh: "主题", en: "Theme" },
  "settings.appearance.language": { zh: "语言", en: "Language" },
  "settings.appearance.motion": { zh: "减少动画", en: "Reduce motion" },
  "settings.appearance.motionHint": { zh: "跟随系统设置", en: "Follow the system setting" },
  "settings.mirror.streamSection": { zh: "串流", en: "Stream" },
  "settings.mirror.resolution": { zh: "默认分辨率", en: "Default resolution" },
  "settings.mirror.fps": { zh: "默认帧率", en: "Default frame rate" },
  "settings.mirror.bitrate": { zh: "默认码率", en: "Default bitrate" },
  "settings.mirror.codec": { zh: "视频编码", en: "Video codec" },
  "settings.mirror.note": { zh: "修改后在下一次镜像时生效。", en: "Applies to the next mirror session." },
  "settings.audio.playback": { zh: "播放", en: "Playback" },
  "settings.audio.system": { zh: "转发系统声音", en: "Forward system audio" },
  "settings.audio.systemHint": { zh: "仅 Android 11+，不支持麦克风", en: "Android 11+ only. No microphone." },
  "settings.audio.mute": { zh: "启动时静音", en: "Start muted" },
  "settings.clipboard.syncSection": { zh: "同步", en: "Sync" },
  "settings.clipboard.sync": { zh: "镜像时共享剪贴板", en: "Share clipboard while mirroring" },
  "settings.clipboard.syncHint": { zh: "通过 scrcpy 同步，修改后下次开始镜像生效", en: "Synced by scrcpy; applies the next time the mirror starts" },
  "settings.clipboard.background": { zh: "后台双向同步", en: "Background two-way sync" },
  "settings.clipboard.backgroundHint": { zh: "应用运行时持续同步文本剪贴板", en: "Keep text clipboards in sync while the app runs" },
  "settings.clipboard.listening": { zh: "正在监听剪贴板变化", en: "Watching for clipboard changes" },
  "settings.clipboard.manual": { zh: "手动同步", en: "Manual sync" },
  "settings.clipboard.stopped": { zh: "同步已关闭", en: "Sync is off" },
  "settings.clipboard.waitingDevice": { zh: "连接设备后开始", en: "Connect a device to start" },
  "settings.clipboard.syncError": { zh: "同步失败：{reason}", en: "Sync failed: {reason}" },
  "settings.clipboard.unknownError": { zh: "未知错误", en: "Unknown error" },
  "settings.clipboard.directionToPhone": { zh: "电脑 → 手机", en: "Computer → phone" },
  "settings.clipboard.directionToDesktop": { zh: "手机 → 电脑", en: "Phone → computer" },
  "settings.clipboard.sendToPhone": { zh: "发送到手机", en: "Send to phone" },
  "settings.clipboard.receiveFromPhone": { zh: "从手机读取", en: "Read from phone" },
  "settings.clipboard.sent": { zh: "已发送到手机", en: "Sent to phone" },
  "settings.clipboard.received": { zh: "已读取手机剪贴板", en: "Read the phone clipboard" },
  "settings.clipboard.failed": { zh: "剪贴板同步失败：{reason}", en: "Clipboard sync failed: {reason}" },
  "settings.clipboard.noDevice": { zh: "设备未连接", en: "Device is not connected" },
  "settings.clipboard.preview": { zh: "剪贴板同步仅在桌面应用中可用", en: "Clipboard sync is available in the desktop app" },
  "settings.clipboard.textOnly": { zh: "仅文本", en: "Text only" },
  "settings.clipboard.note": { zh: "内容只在手机与本机之间传输，不保存。部分手机会限制后台读取，锁屏时可能失败。", en: "Content moves only between the phone and this computer, and is not stored. Some phones limit background clipboard access while locked." },
  "settings.clipboard.startFailed": { zh: "无法启动剪贴板同步：{reason}", en: "Could not start clipboard sync: {reason}" },
  "settings.notifications.section": { zh: "短信通知", en: "SMS notifications" },
  "settings.notifications.note": {
    zh: "收到新短信时显示应用内提示和 Windows 通知。",
    en: "Show an in-app card and a Windows notification for new SMS.",
  },
  "settings.notifications.enable": { zh: "新短信通知", en: "New SMS notifications" },
  "settings.notifications.enableHint": {
    zh: "应用在托盘时也会提示",
    en: "Works while the app is in the tray",
  },
  "settings.notifications.preview": {
    zh: "显示短信内容和验证码",
    en: "Show message content and codes",
  },
  "settings.notifications.previewHint": {
    zh: "关闭后只提示收到新短信",
    en: "Off only announces that a message arrived",
  },
  "settings.notifications.test": { zh: "测试通知", en: "Test notification" },
  "settings.notifications.testHint": {
    zh: "发送一条示例短信提示",
    en: "Send a sample SMS notice",
  },
  "settings.notifications.testAction": {
    zh: "发送测试通知",
    en: "Send test",
  },
  "settings.tray.window": { zh: "窗口", en: "Window" },
  "settings.tray.closeToTray": { zh: "关闭时最小化到托盘", en: "Close to tray" },
  "settings.tray.closeToTrayHint": { zh: "点击关闭按钮不退出应用", en: "The close button hides the app" },
  "settings.tray.autostart": { zh: "开机自启", en: "Start with Windows" },
  "settings.tray.autostartHint": { zh: "登录后自动运行", en: "Launch after sign-in" },
  "settings.tray.autostartFailed": { zh: "开机自启设置失败", en: "Could not update autostart" },
  "settings.about.version": { zh: "版本", en: "Version" },
  "settings.about.license": { zh: "许可证", en: "License" },
  "settings.about.github": { zh: "GitHub", en: "GitHub" },
  "settings.about.check": { zh: "检查更新", en: "Check for updates" },
  "settings.about.builtWith": { zh: "使用 Tauri · scrcpy · React 构建", en: "Built with Tauri · scrcpy · React" },
  "settings.about.upToDate": { zh: "已是最新版本", en: "You are up to date" },
  "settings.about.adbFound": { zh: "ADB 37.0.4 · 已找到", en: "ADB 37.0.4 · found" },
  "settings.connection.wifiNote": { zh: "电脑与手机需要接入同一局域网。首次配对请保持手机无线调试开启。", en: "Both devices must share a LAN. Keep wireless debugging on during first-time pairing." },

  "palette.placeholder": { zh: "搜索页面或操作…", en: "Search pages or actions…" },
  "palette.pages": { zh: "页面", en: "Pages" },
  "palette.actions": { zh: "操作", en: "Actions" },
  "palette.theme": { zh: "切换主题", en: "Toggle theme" },
  "palette.language": { zh: "切换语言", en: "Switch language" },
  "palette.connect": { zh: "连接设备", en: "Connect device" },
  "palette.disconnect": { zh: "断开设备", en: "Disconnect device" },
  "palette.copyIp": { zh: "复制设备 IP", en: "Copy device IP" },
  "palette.noResults": { zh: "没有结果", en: "No results" },
  "palette.hint": { zh: "↑↓ 选择 · Enter 执行 · Esc 关闭", en: "↑↓ select · Enter run · Esc close" },

  "toast.copiedIp": { zh: "设备 IP 已复制", en: "Device IP copied" },
  "toast.connectSuccess": { zh: "连接成功", en: "Connected" },
  "toast.connectFailedDetail": {
    zh: "连接失败：{reason}",
    en: "Connection failed: {reason}",
  },
  "toast.noDevice": { zh: "未发现设备", en: "No device found" },
  "toast.unauthorized": {
    zh: "手机未授权 USB 调试",
    en: "USB debugging is not authorized",
  },
  "toast.connected": { zh: "演示模式：设备已连接", en: "Demo: device connected" },
  "toast.disconnected": { zh: "演示模式：设备已断开", en: "Demo: device disconnected" },
  "toast.upload": { zh: "选择文件（演示）", en: "Pick a file (demo)" },
  "toast.download": { zh: "已加入下载队列（演示）", en: "Added to downloads (demo)" },
  "toast.newFolder": { zh: "新建文件夹（演示）", en: "New folder (demo)" },
  "toast.screenshot": { zh: "截图已保存（演示）", en: "Screenshot saved (demo)" },
  "toast.fullscreen": { zh: "全屏（演示）", en: "Fullscreen (demo)" },
  "toast.refreshed": { zh: "已刷新", en: "Refreshed" },
  "toast.wifi": { zh: "Wi-Fi 需要同一局域网", en: "Wi-Fi requires the same LAN" },
};

interface I18nValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string, vars?: Record<string, string | number>) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const stored = localStorage.getItem("vc-lang");
    return stored === "en" ? "en" : "zh";
  });

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    localStorage.setItem("vc-lang", next);
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  }, [lang]);

  const t = useCallback(
    (key: string, vars?: Record<string, string | number>) => {
      let value = messages[key]?.[lang] ?? key;
      if (vars) {
        for (const [name, replacement] of Object.entries(vars)) {
          value = value.replaceAll(`{${name}}`, String(replacement));
        }
      }
      return value;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}
