const NOTIFY_KEY = "vc-sms-notify";
const PREVIEW_KEY = "vc-sms-preview";
const SEEN_KEY = "vc-sms-last-seen";
const MAX_LOOKBACK_MS = 24 * 60 * 60 * 1000;
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export function smsNotifyEnabled() {
  return localStorage.getItem(NOTIFY_KEY) !== "off";
}

export function smsPreviewEnabled() {
  return localStorage.getItem(PREVIEW_KEY) !== "off";
}

export function setSmsNotifyEnabled(enabled: boolean) {
  localStorage.setItem(NOTIFY_KEY, enabled ? "on" : "off");
}

export function setSmsPreviewEnabled(enabled: boolean) {
  localStorage.setItem(PREVIEW_KEY, enabled ? "on" : "off");
}

export function smsSince() {
  const now = Date.now();
  const stored = Number(localStorage.getItem(SEEN_KEY) ?? 0);
  if (!Number.isFinite(stored) || stored <= 0) return now - CLOCK_SKEW_MS;
  if (stored < now - MAX_LOOKBACK_MS) return now - CLOCK_SKEW_MS;
  return stored;
}

export function rememberSmsSeen(date: number) {
  if (!Number.isFinite(date) || date <= 0) return;
  const stored = Number(localStorage.getItem(SEEN_KEY) ?? 0);
  if (date > stored) {
    localStorage.setItem(SEEN_KEY, String(date));
  }
}
