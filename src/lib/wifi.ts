import { invoke } from "@tauri-apps/api/core";

export interface WifiService {
  name: string;
  service: "connect" | "pairing";
  address: string;
}

export interface WifiConnectResult {
  address: string;
  message: string;
}

export function discoverWifiServices() {
  return invoke<WifiService[]>("wifi_discover");
}

export function connectWifi(address: string) {
  return invoke<string>("wifi_connect", { address });
}

export function pairWifi(address: string, code: string) {
  return invoke<string>("wifi_pair", { address, code });
}

export function disconnectWifi(address: string) {
  return invoke<void>("wifi_disconnect", { address });
}

export function phoneWifiIp(serial: string) {
  return invoke<string>("wifi_ip", { serial });
}

export function enableWifi(serial: string, port = 5555) {
  return invoke<WifiConnectResult>("wifi_enable", { serial, port });
}
