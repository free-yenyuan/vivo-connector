import { Bell, Github, Router } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useI18n } from "../i18n";
import {
  autoConnectEnabled,
  closeToTrayEnabled,
  reconnectEnabled,
  setAutoConnectEnabled,
  setCloseToTrayEnabled,
  setReconnectEnabled,
} from "../lib/appSettings";
import {
  loadMirrorSettings,
  saveMirrorSettings,
} from "../lib/mirrorSettings";
import {
  setSmsNotifyEnabled,
  setSmsPreviewEnabled,
  smsNotifyEnabled,
  smsPreviewEnabled,
} from "../lib/sms";
import { isTauri } from "../lib/tauri";
import type { Theme } from "../types";
import { PageBar } from "../components/PageBar";
import { Segmented } from "../components/Segmented";
import { Toggle } from "../components/Toggle";

type AdbInfo = {
  found: boolean;
  path: string;
  version: string;
};

type SettingsSection =
  | "connection"
  | "appearance"
  | "mirror"
  | "audio"
  | "clipboard"
  | "notifications"
  | "tray"
  | "about";

const sections: {
  id: SettingsSection;
  labelKey: string;
}[] = [
  { id: "connection", labelKey: "settings.nav.connection" },
  { id: "appearance", labelKey: "settings.nav.appearance" },
  { id: "mirror", labelKey: "settings.nav.mirror" },
  { id: "audio", labelKey: "settings.nav.audio" },
  { id: "clipboard", labelKey: "settings.nav.clipboard" },
  { id: "notifications", labelKey: "settings.nav.notifications" },
  { id: "tray", labelKey: "settings.nav.tray" },
  { id: "about", labelKey: "settings.nav.about" },
];

function SettingsSectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="panel settings-card">
      <div className="settings-card-head">
        <h2>{title}</h2>
        {description ? <p>{description}</p> : null}
      </div>
      <div className="settings-rows">{children}</div>
    </section>
  );
}

function SettingRow({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="setting-row">
      <div className="setting-row-copy">
        <strong>{title}</strong>
        {hint ? <span>{hint}</span> : null}
      </div>
      <div className="setting-row-control">{children}</div>
    </div>
  );
}

export function Settings({
  theme,
  setTheme,
  notify,
  onTestSms,
  onSmsSettingsChange,
}: {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  notify: (message: string) => void;
  onTestSms: () => void;
  onSmsSettingsChange: () => void;
}) {
  const { t, lang, setLang } = useI18n();
  const initialMirror = useRef(loadMirrorSettings()).current;
  const [section, setSection] = useState<SettingsSection>("connection");
  const [autoConnect, setAutoConnect] = useState(autoConnectEnabled);
  const [reconnect, setReconnect] = useState(reconnectEnabled);
  const [resolution, setResolution] = useState(String(initialMirror.maxSize));
  const [fps, setFps] = useState(String(initialMirror.fps));
  const [bitrate, setBitrate] = useState(String(initialMirror.bitrate));
  const [codec, setCodec] = useState(initialMirror.codec);
  const [audio, setAudio] = useState(initialMirror.audio);
  const [mute, setMute] = useState(initialMirror.mute);
  const [clipboard, setClipboard] = useState(initialMirror.clipboard);
  const [smsNotify, setSmsNotifyState] = useState(smsNotifyEnabled);
  const [smsPreview, setSmsPreviewState] = useState(smsPreviewEnabled);
  const [closeToTray, setCloseToTray] = useState(closeToTrayEnabled);
  const [autostart, setAutostart] = useState(false);
  const [adb, setAdb] = useState<AdbInfo | null>(null);
  const [version, setVersion] = useState("0.1.0");
  const [reduceMotion, setReduceMotion] = useState(
    () => localStorage.getItem("vc-motion") === "reduce",
  );

  const updateReduceMotion = (next: boolean) => {
    setReduceMotion(next);
    localStorage.setItem("vc-motion", next ? "reduce" : "full");
    document.documentElement.dataset.motion = next ? "reduce" : "full";
  };

  const updateSmsNotify = (next: boolean) => {
    setSmsNotifyState(next);
    setSmsNotifyEnabled(next);
    onSmsSettingsChange();
  };

  const updateSmsPreview = (next: boolean) => {
    setSmsPreviewState(next);
    setSmsPreviewEnabled(next);
    onSmsSettingsChange();
  };

  const updateAutoConnect = (next: boolean) => {
    setAutoConnect(next);
    setAutoConnectEnabled(next);
  };

  const updateReconnect = (next: boolean) => {
    setReconnect(next);
    setReconnectEnabled(next);
  };

  const updateCloseToTray = (next: boolean) => {
    setCloseToTray(next);
    setCloseToTrayEnabled(next);
    if (isTauri()) {
      void invoke("set_close_to_tray", { enabled: next }).catch(() => {});
    }
  };

  const updateAutostart = (next: boolean) => {
    setAutostart(next);
    if (!isTauri()) return;
    void invoke("set_autostart", { enabled: next }).catch(() => {
      setAutostart(!next);
      notify(t("settings.tray.autostartFailed"));
    });
  };

  const detectAdb = async () => {
    if (!isTauri()) {
      notify(t("settings.connection.adbPreview"));
      return;
    }
    try {
      const info = await invoke<AdbInfo>("adb_status");
      setAdb(info);
      notify(
        info.found
          ? t("settings.connection.adbFound", { version: info.version })
          : t("settings.connection.adbMissing"),
      );
    } catch (error) {
      notify(t("files.actionFailed", { reason: String(error) }));
    }
  };

  const openGithub = () => {
    const url = "https://github.com/free-yenyuan/vivo-connector";
    if (!isTauri()) {
      notify(url);
      return;
    }
    void invoke("open_external", { url }).catch((error) =>
      notify(String(error)),
    );
  };

  useEffect(() => {
    if (!isTauri()) return;
    void invoke<AdbInfo>("adb_status")
      .then(setAdb)
      .catch(() => setAdb({ found: false, path: "", version: "" }));
    void invoke<boolean>("autostart_status")
      .then(setAutostart)
      .catch(() => {});
    void invoke<{ version: string }>("app_info")
      .then((info) => setVersion(info.version))
      .catch(() => {});
  }, []);

  useEffect(() => {
    saveMirrorSettings({
      maxSize: Number(resolution) || 0,
      fps: Number(fps) || 60,
      bitrate: Number(bitrate) || 12,
      codec: codec === "h265" ? "h265" : "h264",
      audio,
      mute,
      clipboard,
    });
  }, [resolution, fps, bitrate, codec, audio, mute, clipboard]);

  return (
    <div className="page">
      <PageBar title={t("nav.settings")} />

      <div className="settings-tabs" role="tablist" aria-label={t("nav.settings")}>
        {sections.map((item) => {
          const active = section === item.id;
          return (
            <button
              key={item.id}
              className={`settings-tab ${active ? "is-active" : ""}`}
              onClick={() => setSection(item.id)}
              role="tab"
              aria-selected={active}
            >
              {t(item.labelKey)}
            </button>
          );
        })}
      </div>

      <div className="settings-content">
          {section === "connection" ? (
            <>
              <SettingsSectionCard
                title={t("settings.connection.general")}
              >
                <SettingRow
                  title={t("settings.connection.autoConnect")}
                  hint={t("settings.connection.autoConnectHint")}
                >
                  <Toggle
                    checked={autoConnect}
                    onChange={updateAutoConnect}
                    label={t("settings.connection.autoConnect")}
                  />
                </SettingRow>
                <SettingRow title={t("settings.connection.reconnect")}>
                  <Toggle
                    checked={reconnect}
                    onChange={updateReconnect}
                    label={t("settings.connection.reconnect")}
                  />
                </SettingRow>
                <SettingRow title={t("settings.connection.adbPath")}>
                  <div className="path-control">
                    <code className="mono" title={adb?.path}>
                      {adb === null
                        ? isTauri()
                          ? t("files.loading")
                          : t("settings.connection.adbPreview")
                        : adb.found
                          ? adb.path
                          : t("settings.connection.adbMissing")}
                    </code>
                    <button
                      className="btn ghost tiny"
                      onClick={() => void detectAdb()}
                    >
                      {t("settings.connection.detect")}
                    </button>
                  </div>
                </SettingRow>
              </SettingsSectionCard>

              <SettingsSectionCard
                title={t("settings.connection.network")}
                description={t("settings.connection.wifiNote")}
              >
                <div className="wifi-card">
                  <span className="wifi-card-icon">
                    <Router size={18} />
                  </span>
                  <div>
                    <strong>{t("settings.connection.wifi")}</strong>
                    <span>{t("settings.connection.wifiHint")}</span>
                  </div>
                  <button className="btn ghost" disabled>
                    {t("common.comingSoon")}
                  </button>
                </div>
              </SettingsSectionCard>

            </>
          ) : null}

          {section === "appearance" ? (
            <>
              <SettingsSectionCard
                title={t("settings.appearance.interface")}
              >
                <SettingRow title={t("settings.appearance.theme")}>
                  <Segmented
                    ariaLabel={t("settings.appearance.theme")}
                    value={theme}
                    onChange={setTheme}
                    options={[
                      { value: "system", label: t("common.system") },
                      { value: "light", label: t("common.light") },
                      { value: "dark", label: t("common.dark") },
                    ]}
                  />
                </SettingRow>
                <SettingRow title={t("settings.appearance.language")}>
                  <Segmented
                    ariaLabel={t("settings.appearance.language")}
                    value={lang}
                    onChange={setLang}
                    options={[
                      { value: "zh", label: t("common.chinese") },
                      { value: "en", label: "English" },
                    ]}
                  />
                </SettingRow>
                <SettingRow
                  title={t("settings.appearance.motion")}
                  hint={t("settings.appearance.motionHint")}
                >
                  <Toggle
                    checked={reduceMotion}
                    onChange={updateReduceMotion}
                    label={t("settings.appearance.motion")}
                  />
                </SettingRow>
              </SettingsSectionCard>
            </>
          ) : null}

          {section === "mirror" ? (
            <SettingsSectionCard
              title={t("settings.mirror.streamSection")}
              description={t("settings.mirror.note")}
            >
              <SettingRow title={t("settings.mirror.resolution")}>
                <select
                  value={resolution}
                  onChange={(event) => setResolution(event.target.value)}
                >
                  <option value="1920">1080p</option>
                  <option value="2560">2K</option>
                  <option value="0">{t("mirror.native")}</option>
                </select>
              </SettingRow>
              <SettingRow title={t("settings.mirror.fps")}>
                <select value={fps} onChange={(event) => setFps(event.target.value)}>
                  <option value="60">60 fps</option>
                  <option value="90">90 fps</option>
                  <option value="120">120 fps</option>
                </select>
              </SettingRow>
              <SettingRow title={t("settings.mirror.bitrate")}>
                <select
                  value={bitrate}
                  onChange={(event) => setBitrate(event.target.value)}
                >
                  <option value="8">8 Mbps</option>
                  <option value="12">12 Mbps</option>
                  <option value="16">16 Mbps</option>
                  <option value="24">24 Mbps</option>
                </select>
              </SettingRow>
              <SettingRow title={t("settings.mirror.codec")}>
                <select
                  value={codec}
                  onChange={(event) =>
                    setCodec(event.target.value === "h265" ? "h265" : "h264")
                  }
                >
                  <option value="h264">H.264</option>
                  <option value="h265">H.265</option>
                </select>
              </SettingRow>
            </SettingsSectionCard>
          ) : null}

          {section === "audio" ? (
            <SettingsSectionCard
              title={t("settings.audio.playback")}
              description={t("mirror.audioHint")}
            >
              <SettingRow
                title={t("settings.audio.system")}
                hint={t("settings.audio.systemHint")}
              >
                <Toggle
                  checked={audio}
                  onChange={setAudio}
                  label={t("settings.audio.system")}
                />
              </SettingRow>
              <SettingRow title={t("settings.audio.mute")}>
                <Toggle
                  checked={mute}
                  onChange={setMute}
                  label={t("settings.audio.mute")}
                />
              </SettingRow>
            </SettingsSectionCard>
          ) : null}

          {section === "clipboard" ? (
            <SettingsSectionCard
              title={t("settings.clipboard.syncSection")}
            >
              <SettingRow
                title={t("settings.clipboard.sync")}
                hint={t("settings.clipboard.syncHint")}
              >
                <Toggle
                  checked={clipboard}
                  onChange={setClipboard}
                  label={t("settings.clipboard.sync")}
                />
              </SettingRow>
            </SettingsSectionCard>
          ) : null}

          {section === "notifications" ? (
            <SettingsSectionCard
              title={t("settings.notifications.section")}
              description={t("settings.notifications.note")}
            >
              <SettingRow
                title={t("settings.notifications.enable")}
                hint={t("settings.notifications.enableHint")}
              >
                <Toggle
                  checked={smsNotify}
                  onChange={updateSmsNotify}
                  label={t("settings.notifications.enable")}
                />
              </SettingRow>
              <SettingRow
                title={t("settings.notifications.preview")}
                hint={t("settings.notifications.previewHint")}
              >
                <Toggle
                  checked={smsPreview}
                  onChange={updateSmsPreview}
                  label={t("settings.notifications.preview")}
                />
              </SettingRow>
              <SettingRow
                title={t("settings.notifications.test")}
                hint={t("settings.notifications.testHint")}
              >
                <button className="btn ghost tiny" onClick={onTestSms}>
                  <Bell size={13} />
                  {t("settings.notifications.testAction")}
                </button>
              </SettingRow>
            </SettingsSectionCard>
          ) : null}

          {section === "tray" ? (
            <SettingsSectionCard
              title={t("settings.tray.window")}
            >
              <SettingRow
                title={t("settings.tray.closeToTray")}
                hint={t("settings.tray.closeToTrayHint")}
              >
                <Toggle
                  checked={closeToTray}
                  onChange={updateCloseToTray}
                  label={t("settings.tray.closeToTray")}
                />
              </SettingRow>
              <SettingRow
                title={t("settings.tray.autostart")}
                hint={t("settings.tray.autostartHint")}
              >
                <Toggle
                  checked={autostart}
                  onChange={updateAutostart}
                  label={t("settings.tray.autostart")}
                />
              </SettingRow>
            </SettingsSectionCard>
          ) : null}

          {section === "about" ? (
            <SettingsSectionCard
              title={t("app.name")}
              description={t("settings.about.builtWith")}
            >
              <SettingRow title={t("settings.about.version")}>
                <span className="mono">{version}</span>
              </SettingRow>
              <SettingRow title={t("settings.about.license")}>
                <span className="mono">MIT</span>
              </SettingRow>
              <SettingRow title={t("settings.about.github")}>
                <button className="btn ghost tiny" onClick={openGithub}>
                  <Github size={13} />
                  GitHub
                </button>
              </SettingRow>
            </SettingsSectionCard>
          ) : null}
      </div>
    </div>
  );
}
