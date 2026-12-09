import {
  Minus,
  Moon,
  Square,
  Sun,
  X,
} from "lucide-react";
import { useI18n } from "../i18n";
import type { Device, PageId, Theme } from "../types";
import {
  closeWindow,
  minimizeWindow,
  toggleMaximizeWindow,
} from "../lib/tauri";

const navigation: { id: PageId; labelKey: string }[] = [
  { id: "overview", labelKey: "nav.overview" },
  { id: "mirror", labelKey: "nav.mirror" },
  { id: "files", labelKey: "nav.files" },
  { id: "messages", labelKey: "nav.messages" },
  { id: "settings", labelKey: "nav.settings" },
];

export function TopBar({
  page,
  onNavigate,
  device,
  unread,
  theme,
  resolved,
  onToggleTheme,
}: {
  page: PageId;
  onNavigate: (page: PageId) => void;
  device: Device;
  unread: number;
  theme: Theme;
  resolved: "light" | "dark";
  onToggleTheme: () => void;
}) {
  const { t, lang, setLang } = useI18n();

  return (
    <>
      <div
        className="chrome-drag"
        data-tauri-drag-region
        onDoubleClick={() => void toggleMaximizeWindow()}
        aria-hidden="true"
      />
      <div className="chrome">
      <nav
        className="chrome-nav"
        aria-label="Primary"
        data-tauri-drag-region
        onDoubleClick={(event) => {
          if ((event.target as HTMLElement).closest("button")) return;
          void toggleMaximizeWindow();
        }}
      >
        <div className="chrome-tabs">
          {navigation.map((item) => {
            const active = page === item.id;
            const needsDevice =
              item.id === "mirror" ||
              item.id === "files" ||
              item.id === "messages";
            const disabled = needsDevice && !device.connected;
            return (
              <button
                key={item.id}
                className={`chrome-tab ${active ? "is-active" : ""} ${
                  disabled ? "is-disabled" : ""
                }`}
                onClick={() => {
                  if (!disabled) onNavigate(item.id);
                }}
                disabled={disabled}
                title={disabled ? t("overview.navDisabled") : undefined}
                aria-current={active ? "page" : undefined}
              >
                {t(item.labelKey)}
                {item.id === "messages" && unread > 0 && !disabled ? (
                  <span className="chrome-badge">{unread > 99 ? "99+" : unread}</span>
                ) : null}
              </button>
            );
          })}
        </div>

        <span className="chrome-divider" />

        <button
          className="chrome-device"
          onClick={() => onNavigate("overview")}
          title={t("nav.overview")}
        >
          <span className={`status-dot ${device.connected ? "pulse" : ""}`} />
          <span className="chrome-device-name">
            {device.connected ? device.name : t("overview.noDevice")}
          </span>
          {device.connected ? (
            <span className="chrome-device-meta">{device.transport}</span>
          ) : null}
        </button>
      </nav>

      <div className="chrome-controls">
        <button
          className="chrome-icon"
          onClick={onToggleTheme}
          title={t("titlebar.theme")}
          aria-label={t("titlebar.theme")}
        >
          {theme === "system" ? (
            <span className="theme-system-dot" />
          ) : resolved === "dark" ? (
            <Sun size={14} />
          ) : (
            <Moon size={14} />
          )}
        </button>
        <button
          className="chrome-lang"
          onClick={() => setLang(lang === "zh" ? "en" : "zh")}
          title={t("settings.appearance.language")}
        >
          {lang === "zh" ? "中 / EN" : "EN / 中"}
        </button>
        <span className="chrome-divider" />
        <button
          className="chrome-icon"
          onClick={() => void minimizeWindow()}
          aria-label="Minimize"
        >
          <Minus size={13} />
        </button>
        <button
          className="chrome-icon"
          onClick={() => void toggleMaximizeWindow()}
          aria-label="Maximize"
        >
          <Square size={10} />
        </button>
        <button
          className="chrome-icon chrome-icon-close"
          onClick={() => void closeWindow()}
          aria-label={t("common.close")}
        >
          <X size={13} />
        </button>
      </div>
      </div>
    </>
  );
}
