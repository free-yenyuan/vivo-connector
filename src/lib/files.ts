import { invoke } from "@tauri-apps/api/core";
import type { FileEntry, Lang } from "../types";
import { fileKind, formatBytes } from "./adb";

export interface LocalFile {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modified: number;
}

export interface LocalListing {
  path: string;
  parent: string | null;
  entries: LocalFile[];
}

export interface TransferStart {
  id: string;
  direction: "up" | "down";
  name: string;
  bytes: number;
}

export interface FileTransferEvent extends TransferStart {
  progress: number;
  state: "active" | "done" | "error";
  error?: string | null;
}

export function listLocalFiles(path: string) {
  return invoke<LocalListing>("list_local_files", { path });
}

export function defaultLocalDir() {
  return invoke<string>("default_local_dir");
}

export function createRemoteDir(serial: string, parent: string, name: string) {
  return invoke<void>("create_remote_dir", { serial, parent, name });
}

export function startPush(
  serial: string,
  localPath: string,
  remoteDir: string,
) {
  return invoke<TransferStart>("start_push", {
    serial,
    localPath,
    remoteDir,
  });
}

export function startPull(
  serial: string,
  remotePath: string,
  localDir: string,
) {
  return invoke<TransferStart>("start_pull", {
    serial,
    remotePath,
    localDir,
  });
}

export function formatModified(ms: number, lang: Lang) {
  if (!ms) return "";
  const date = new Date(ms);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const formatter = new Intl.DateTimeFormat(lang === "zh" ? "zh-CN" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...(sameDay
      ? {}
      : date.getFullYear() === now.getFullYear()
        ? { month: "2-digit", day: "2-digit" }
        : { year: "numeric", month: "2-digit", day: "2-digit" }),
  });
  return formatter.format(date);
}

export function toLocalEntry(file: LocalFile, lang: Lang): FileEntry {
  return {
    id: file.path,
    path: file.path,
    name: file.name,
    kind: file.isDir ? "folder" : fileKind(file.name),
    size: file.isDir ? undefined : formatBytes(file.size),
    modified: formatModified(file.modified, lang),
  };
}
