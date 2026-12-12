export type PageId = "overview" | "mirror" | "files" | "messages" | "settings";

export type Theme = "system" | "light" | "dark";

export type Lang = "zh" | "en";

export interface Device {
  name: string;
  model: string;
  serial: string;
  android: string;
  originOS: string;
  battery: number;
  charging: boolean;
  storageTotal: number;
  storageFree: number;
  resolution: string;
  refresh: number;
  ip: string;
  transport: "USB" | "Wi-Fi";
  adb: string;
  usbVersion: string;
  connected: boolean;
}

export interface SmsMessage {
  id: string;
  direction: "in" | "out";
  body: string;
  time: string;
  dateLabel?: string;
  code?: string;
}

export interface SmsThread {
  id: string;
  name: string;
  address: string;
  initials: string;
  hue: number;
  snippet: string;
  time: string;
  unread: number;
  sim: string;
  messages: SmsMessage[];
}

export type FileKind =
  | "folder"
  | "image"
  | "video"
  | "audio"
  | "document"
  | "archive"
  | "apk"
  | "file";

export interface FileEntry {
  id: string;
  name: string;
  kind: FileKind;
  size?: string;
  modified?: string;
  meta?: string;
  path?: string;
}

export interface Transfer {
  id: string;
  name: string;
  direction: "up" | "down";
  progress: number;
  state: "active" | "done" | "paused" | "error" | "cancelled";
  size: string;
  error?: string;
}

export interface VerificationCode {
  code: string;
  sender: string;
  address: string;
  time: string;
  threadId: string;
  date?: number;
}

export interface SmsNoticeData {
  id: string;
  sender: string;
  address: string;
  body: string;
  code?: string;
  time: string;
  count: number;
}

export interface ActivityItem {
  id: string;
  kind: "message" | "file" | "link";
  title: string;
  detail: string;
  time: string;
}
