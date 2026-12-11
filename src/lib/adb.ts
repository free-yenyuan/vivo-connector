import { invoke } from "@tauri-apps/api/core";
import type {
  Device,
  FileEntry,
  FileKind,
  SmsMessage,
  SmsThread,
} from "../types";
import { isTauri } from "./tauri";

export interface AdbDevice {
  serial: string;
  state: string;
  model?: string;
  product?: string;
  transport?: string;
}

export interface DeviceInfo {
  serial: string;
  name: string;
  model: string;
  android: string;
  originOs: string;
  battery: number;
  charging: boolean;
  storageTotal: number;
  storageFree: number;
  resolution: string;
  refresh: number;
  ip: string;
  transport: string;
  adb: string;
  usbVersion: string;
}

export interface SmsRow {
  id: string;
  address: string;
  body: string;
  date: number;
  read: boolean;
  direction: "in" | "out";
}

export interface RemoteFile {
  name: string;
  isDir: boolean;
  size: number;
  modified: string;
}

export interface SmsEvent {
  rows: SmsRow[];
  count: number;
}

export function canUseAdb() {
  return isTauri();
}

export function listDevices() {
  return invoke<AdbDevice[]>("list_devices");
}

export function getDeviceInfo(serial: string) {
  return invoke<DeviceInfo>("get_device_info", { serial });
}

export function querySms(serial: string) {
  return invoke<SmsRow[]>("query_sms", { serial });
}

export function listFiles(serial: string, path: string) {
  return invoke<RemoteFile[]>("list_files", { serial, path });
}

export function toDevice(info: DeviceInfo): Device {
  return {
    name: info.name || info.model || "Android",
    model: info.model || info.name,
    serial: info.serial,
    android: info.android || "—",
    originOS: info.originOs || "—",
    battery: info.battery,
    charging: info.charging,
    storageTotal: info.storageTotal,
    storageFree: info.storageFree,
    resolution: info.resolution || "—",
    refresh: info.refresh,
    ip: info.ip || "—",
    transport: info.transport === "Wi-Fi" ? "Wi-Fi" : "USB",
    adb: info.adb || "—",
    usbVersion: info.usbVersion || "USB 2.0",
    connected: true,
  };
}

const carrierNames: Record<string, string> = {
  "10086": "中国移动",
  "10010": "中国联通",
  "10000": "中国电信",
  "95555": "招商银行",
  "95588": "工商银行",
  "95533": "建设银行",
  "95566": "中国银行",
};

function sameDay(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function formatClock(date: Date, lang: "zh" | "en") {
  return new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatDayLabel(date: Date, lang: "zh" | "en", now: Date) {
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (sameDay(date, now)) return lang === "zh" ? "今天" : "Today";
  if (sameDay(date, yesterday)) return lang === "zh" ? "昨天" : "Yesterday";

  return new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

function formatThreadTime(date: Date, lang: "zh" | "en", now: Date) {
  if (sameDay(date, now)) return formatClock(date, lang);
  return formatDayLabel(date, lang, now);
}

function formatMessageTime(date: Date, lang: "zh" | "en", now: Date) {
  if (sameDay(date, now)) return formatClock(date, lang);
  return `${formatDayLabel(date, lang, now)} ${formatClock(date, lang)}`;
}

export function extractCode(body: string) {
  if (!/验证码|校验码|动态码|verification code/i.test(body)) return undefined;
  const match = body.match(/\b(\d{4,8})\b/);
  return match?.[1];
}

export function senderName(address: string) {
  return carrierNames[address] ?? address;
}

export function rowsToThreads(
  rows: SmsRow[],
  lang: "zh" | "en",
): SmsThread[] {
  const now = new Date();
  const groups = new Map<string, SmsRow[]>();

  for (const row of rows) {
    const address = row.address || "unknown";
    const group = groups.get(address) ?? [];
    group.push(row);
    groups.set(address, group);
  }

  return [...groups.entries()]
    .map(([address, items]) => {
      const sorted = [...items].sort((a, b) => a.date - b.date);
      const latest = sorted[sorted.length - 1];
      const latestDate = new Date(latest.date);
      const name = carrierNames[address] ?? address;
      const initials = address.replace(/\D/g, "").slice(-2) || "?";
      let hue = 0;
      for (const char of address) hue = (hue * 31 + char.charCodeAt(0)) % 360;

      const messages: SmsMessage[] = sorted.map((row) => {
        const date = new Date(row.date);
        return {
          id: row.id,
          direction: row.direction,
          body: row.body,
          time: formatMessageTime(date, lang, now),
          dateLabel: formatDayLabel(date, lang, now),
          code: extractCode(row.body),
        };
      });

      return {
        id: address,
        name,
        address,
        initials,
        hue,
        snippet: latest.body.replace(/\s+/g, " ").slice(0, 80),
        time: formatThreadTime(latestDate, lang, now),
        unread: items.filter((row) => !row.read && row.direction === "in").length,
        sim: "SIM",
        messages,
      } satisfies SmsThread;
    })
    .sort((a, b) => {
      const aLast = a.messages[a.messages.length - 1]?.id ?? "";
      const bLast = b.messages[b.messages.length - 1]?.id ?? "";
      return Number(bLast) - Number(aLast);
    });
}

export function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function fileKind(name: string): FileKind {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["jpg", "jpeg", "png", "webp", "gif", "heic", "bmp"].includes(ext)) {
    return "image";
  }
  if (["mp4", "mov", "mkv", "webm", "avi"].includes(ext)) return "video";
  if (["mp3", "flac", "wav", "aac", "ogg", "m4a"].includes(ext)) return "audio";
  if (["pdf", "doc", "docx", "txt", "md", "xls", "xlsx", "ppt", "pptx"].includes(ext)) {
    return "document";
  }
  if (["zip", "rar", "7z", "tar", "gz"].includes(ext)) return "archive";
  if (ext === "apk") return "apk";
  return "file";
}

export function remoteFilesToEntries(files: RemoteFile[]): FileEntry[] {
  return files.map((file) => ({
    id: file.name,
    name: file.name,
    kind: file.isDir ? "folder" : fileKind(file.name),
    size: file.isDir ? undefined : formatBytes(file.size),
    modified: file.modified,
  }));
}
