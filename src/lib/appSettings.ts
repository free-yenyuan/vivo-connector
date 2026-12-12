const AUTO_CONNECT_KEY = "vc-auto-connect";
const RECONNECT_KEY = "vc-reconnect";
const CLOSE_TO_TRAY_KEY = "vc-close-to-tray";
const WIFI_ADDRESS_KEY = "vc-wifi-address";
const CLIPBOARD_SYNC_KEY = "vc-clipboard-sync";

export function autoConnectEnabled() {
  return localStorage.getItem(AUTO_CONNECT_KEY) !== "off";
}

export function setAutoConnectEnabled(enabled: boolean) {
  localStorage.setItem(AUTO_CONNECT_KEY, enabled ? "on" : "off");
}

export function reconnectEnabled() {
  return localStorage.getItem(RECONNECT_KEY) !== "off";
}

export function setReconnectEnabled(enabled: boolean) {
  localStorage.setItem(RECONNECT_KEY, enabled ? "on" : "off");
}

export function closeToTrayEnabled() {
  return localStorage.getItem(CLOSE_TO_TRAY_KEY) !== "off";
}

export function setCloseToTrayEnabled(enabled: boolean) {
  localStorage.setItem(CLOSE_TO_TRAY_KEY, enabled ? "on" : "off");
}

export function wifiAddress() {
  const value = localStorage.getItem(WIFI_ADDRESS_KEY)?.trim();
  return value && value.includes(":") ? value : null;
}

export function setWifiAddress(address: string | null) {
  if (address) localStorage.setItem(WIFI_ADDRESS_KEY, address.trim());
  else localStorage.removeItem(WIFI_ADDRESS_KEY);
}

export function clipboardSyncEnabled() {
  return localStorage.getItem(CLIPBOARD_SYNC_KEY) !== "off";
}

export function setClipboardSyncEnabled(enabled: boolean) {
  localStorage.setItem(CLIPBOARD_SYNC_KEY, enabled ? "on" : "off");
}
