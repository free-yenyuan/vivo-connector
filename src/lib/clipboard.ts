import { invoke } from "@tauri-apps/api/core";

export interface ClipboardSyncEvent {
  state: "synced" | "error" | "off";
  direction?: "toPhone" | "toDesktop" | null;
  preview?: string | null;
  message?: string | null;
  at: number;
}

export function startClipboardSync(serial: string) {
  return invoke<void>("start_clipboard_sync", { serial });
}

export function stopClipboardSync() {
  return invoke<void>("stop_clipboard_sync");
}

export function syncClipboardNow(
  serial: string,
  direction: "toPhone" | "toDesktop",
) {
  return invoke<void>("clipboard_sync_now", { serial, direction });
}
