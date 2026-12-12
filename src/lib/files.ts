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
  state: "active" | "done" | "error" | "cancelled";
  error?: string | null;
}

export function cancelTransfer(id: string) {
  return invoke<void>("cancel_transfer", { id });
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

export function createLocalDir(parent: string, name: string) {
  return invoke<void>("create_local_dir", { parent, name });
}

export function renameRemote(serial: string, path: string, name: string) {
  return invoke<void>("rename_remote", { serial, path, name });
}

export function renameLocal(path: string, name: string) {
  return invoke<void>("rename_local", { path, name });
}

export function deleteRemote(serial: string, path: string) {
  return invoke<void>("delete_remote", { serial, path });
}

export function deleteLocal(path: string) {
  return invoke<void>("delete_local", { path });
}

export function copyRemote(
  serial: string,
  sources: string[],
  destDir: string,
  moveItems: boolean,
) {
  return invoke<void>("copy_remote", {
    serial,
    sources,
    destDir,
    moveItems,
  });
}

export function copyLocal(
  sources: string[],
  destDir: string,
  moveItems: boolean,
) {
  return invoke<void>("copy_local", { sources, destDir, moveItems });
}

export function startPush(
  serial: string,
  localPath: string,
  remoteDir: string,
  deleteSource = false,
) {
  return invoke<TransferStart>("start_push", {
    serial,
    localPath,
    remoteDir,
    deleteSource,
  });
}

export function startPull(
  serial: string,
  remotePath: string,
  localDir: string,
  deleteSource = false,
) {
  return invoke<TransferStart>("start_pull", {
    serial,
    remotePath,
    localDir,
    deleteSource,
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
