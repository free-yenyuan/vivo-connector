import {
  Bell,
  Cable,
  Clipboard,
  Download,
  Github,
  Loader2,
  RefreshCw,
  Send,
  Wifi,
  WifiOff,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useI18n } from "../i18n";
import {
  autoConnectEnabled,
  clipboardSyncEnabled,
  closeToTrayEnabled,
  reconnectEnabled,
  setAutoConnectEnabled,
  setClipboardSyncEnabled,
  setCloseToTrayEnabled,
  setReconnectEnabled,
  setWifiAddress,
  wifiAddress as savedWifiAddress,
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
import {
  connectWifi,
  disconnectWifi,
  discoverWifiServices,
  enableWifi,
  pairWifi,
  phoneWifiIp,
  type WifiService,
} from "../lib/wifi";
import {
  syncClipboardNow,
  type ClipboardSyncEvent,
} from "../lib/clipboard";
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
  serial,
  connected,
  onWifiConnected,
  onClipboardSettingsChange,
}: {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  notify: (message: string) => void;
  onTestSms: () => void;
  onSmsSettingsChange: () => void;
  serial: string | null;
  connected: boolean;
  onWifiConnected: () => void;
  onClipboardSettingsChange: () => void;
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
  const [backgroundClipboard, setBackgroundClipboard] = useState(
    clipboardSyncEnabled,
  );
  const [clipboardStatus, setClipboardStatus] =
    useState<ClipboardSyncEvent | null>(null);
  const [clipboardBusy, setClipboardBusy] = useState<
    "toPhone" | "toDesktop" | null
  >(null);
  const [smsNotify, setSmsNotifyState] = useState(smsNotifyEnabled);
  const [smsPreview, setSmsPreviewState] = useState(smsPreviewEnabled);
  const [closeToTray, setCloseToTray] = useState(closeToTrayEnabled);
  const [autostart, setAutostart] = useState(false);
  const [adb, setAdb] = useState<AdbInfo | null>(null);
  const [version, setVersion] = useState("0.1.0");
  const initialWifi = useRef(savedWifiAddress()).current;
  const [wifiOpen, setWifiOpen] = useState(false);
  const [wifiHost, setWifiHost] = useState(
    () => initialWifi?.split(":")[0] ?? "",
  );
  const [wifiPort, setWifiPort] = useState(
    () => initialWifi?.split(":")[1] ?? "5555",
  );
  const [pairPort, setPairPort] = useState("");
  const [pairCode, setPairCode] = useState("");
  const [wifiBusy, setWifiBusy] = useState<string | null>(null);
  const [wifiError, setWifiError] = useState<string | null>(null);
  const [wifiServices, setWifiServices] = useState<WifiService[]>([]);
  const pairCodeRef = useRef<HTMLInputElement | null>(null);
  const isWifi = connected && !!serial?.includes(":");
  const isUsbReady = connected && !!serial && !isWifi;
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

  const updateBackgroundClipboard = (next: boolean) => {
    setBackgroundClipboard(next);
    setClipboardSyncEnabled(next);
    onClipboardSettingsChange();
  };

  const syncClipboardOnce = async (direction: "toPhone" | "toDesktop") => {
    if (!serial) {
      notify(t("settings.clipboard.noDevice"));
      return;
    }
    if (!isTauri()) {
      notify(t("settings.clipboard.preview"));
      return;
    }
    setClipboardBusy(direction);
    try {
      await syncClipboardNow(serial, direction);
      notify(
        direction === "toPhone"
          ? t("settings.clipboard.sent")
          : t("settings.clipboard.received"),
      );
    } catch (error) {
      setClipboardStatus({
        state: "error",
        message: String(error),
        at: Date.now(),
      });
      notify(
        t("settings.clipboard.failed", { reason: String(error) }),
      );
    } finally {
      setClipboardBusy(null);
    }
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

  const wifiTarget = (host = wifiHost, port = wifiPort) => {
    const clean = host.trim();
    if (!clean) return "";
    if (clean.includes(":")) return clean;
    return `${clean}:${port.trim() || "5555"}`;
  };

  const refreshWifiServices = async (prefill = false) => {
    if (!isTauri()) return;
    setWifiBusy("discover");
    setWifiError(null);
    try {
      setWifiServices(await discoverWifiServices());
    } catch {
      setWifiServices([]);
    } finally {
      setWifiBusy(null);
    }
    if (prefill && serial && !isWifi) {
      try {
        const ip = await phoneWifiIp(serial);
        if (ip) setWifiHost(ip);
      } catch {
        // Keep the address the user entered.
      }
    }
  };

  const toggleWifiPanel = () => {
    if (!wifiOpen) void refreshWifiServices(true);
    setWifiOpen((value) => !value);
  };

  const connectAddress = async (address: string) => {
    if (!isTauri()) {
      notify(t("settings.connection.wifiPreview"));
      return;
    }
    if (!address) return;
    setWifiBusy("connect");
    setWifiError(null);
    try {
      await connectWifi(address);
      setWifiAddress(address);
      const [host, port] = address.split(":");
      setWifiHost(host);
      setWifiPort(port || "5555");
      notify(t("settings.connection.wifiConnectSuccess", { address }));
      setWifiOpen(false);
      onWifiConnected();
    } catch (error) {
      setWifiError(String(error));
      notify(t("settings.connection.wifiFailed", { reason: String(error) }));
    } finally {
      setWifiBusy(null);
    }
  };

  const connectWifiNow = () => connectAddress(wifiTarget());

  const enableWifiOverUsb = async () => {
    if (!serial) return;
    if (!isTauri()) {
      notify(t("settings.connection.wifiPreview"));
      return;
    }
    setWifiBusy("usb");
    setWifiError(null);
    try {
      const port = Number(wifiPort) || 5555;
      const result = await enableWifi(serial, port);
      setWifiAddress(result.address);
      const [host, nextPort] = result.address.split(":");
      setWifiHost(host);
      setWifiPort(nextPort || String(port));
      notify(
        t("settings.connection.wifiConnectSuccess", {
          address: result.address,
        }),
      );
      setWifiOpen(false);
      onWifiConnected();
    } catch (error) {
      setWifiError(String(error));
      notify(t("settings.connection.wifiFailed", { reason: String(error) }));
    } finally {
      setWifiBusy(null);
    }
  };

  const pairAndConnect = async () => {
    const code = pairCode.trim();
    if (!wifiHost.trim() || !pairPort.trim()) {
      setWifiError(t("settings.connection.wifiPairFields"));
      return;
    }
    if (code.length !== 6) {
      setWifiError(t("settings.connection.wifiPairCodeHint"));
      return;
    }
    if (!isTauri()) {
      notify(t("settings.connection.wifiPreview"));
      return;
    }
    setWifiBusy("pair");
    setWifiError(null);
    try {
      await pairWifi(wifiTarget(wifiHost, pairPort), code);
      notify(t("settings.connection.wifiPaired"));
      let target = wifiTarget();
      try {
        await connectWifi(target);
      } catch (firstError) {
        const services = await discoverWifiServices().catch(() => []);
        const match = services.find(
          (service) =>
            service.service === "connect" &&
            service.address.split(":")[0] === wifiHost.trim(),
        );
        if (!match) throw firstError;
        target = match.address;
        await connectWifi(target);
      }
      setWifiAddress(target);
      const [host, port] = target.split(":");
      setWifiHost(host);
      setWifiPort(port || "5555");
      setPairCode("");
      notify(
        t("settings.connection.wifiConnectSuccess", { address: target }),
      );
      setWifiOpen(false);
      onWifiConnected();
    } catch (error) {
      setWifiError(String(error));
      notify(t("settings.connection.wifiFailed", { reason: String(error) }));
    } finally {
      setWifiBusy(null);
    }
  };

  const disconnectWifiNow = async () => {
    if (!serial || !isWifi) return;
    setWifiBusy("disconnect");
    try {
      await disconnectWifi(serial);
      setWifiAddress(null);
      notify(t("settings.connection.wifiDisconnectedToast"));
      onWifiConnected();
    } catch (error) {
      notify(t("settings.connection.wifiFailed", { reason: String(error) }));
    } finally {
      setWifiBusy(null);
    }
  };

  const useWifiService = (service: WifiService) => {
    const [host, port] = service.address.split(":");
    setWifiHost(host);
    if (service.service === "connect") {
      setWifiPort(port || "5555");
      void connectAddress(service.address);
      return;
    }
    setPairPort(port);
    notify(t("settings.connection.wifiPairHint"));
    window.setTimeout(() => pairCodeRef.current?.focus(), 0);
  };

  const wifiStatus = isWifi
    ? t("settings.connection.wifiConnected", { address: serial ?? "" })
    : isUsbReady
      ? t("settings.connection.wifiUsbReady")
      : t("settings.connection.wifiDisconnected");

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
    let disposed = false;
    const unlisten = listen<ClipboardSyncEvent>("clipboard-sync", (event) => {
      if (!disposed) setClipboardStatus(event.payload);
    });
    return () => {
      disposed = true;
      void unlisten.then((dispose) => dispose());
    };
  }, []);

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
                    {isWifi ? <Wifi size={18} /> : <WifiOff size={18} />}
                  </span>
                  <div className="wifi-card-body">
                    <strong>{t("settings.connection.wifi")}</strong>
                    <span>{wifiStatus}</span>
                  </div>
                  <div className="wifi-card-actions">
                    {isWifi ? (
                      <button
                        className="btn ghost tiny"
                        disabled={wifiBusy !== null}
                        onClick={() => void disconnectWifiNow()}
                      >
                        {wifiBusy === "disconnect" ? (
                          <Loader2 size={12} className="mirror-spinner" />
                        ) : null}
                        {t("settings.connection.wifiDisconnect")}
                      </button>
                    ) : null}
                    <button className="btn ghost" onClick={toggleWifiPanel}>
                      {wifiOpen
                        ? t("common.close")
                        : t("settings.connection.wifiAction")}
                    </button>
                  </div>
                </div>

                {wifiOpen ? (
                  <div className="wifi-panel">
                    {wifiError ? (
                      <div className="inline-alert">{wifiError}</div>
                    ) : null}
                    <p className="wifi-panel-hint">
                      {t("settings.connection.wifiPanelHint")}
                    </p>

                    <div className="wifi-fields">
                      <label className="wifi-field">
                        <span>{t("settings.connection.wifiHost")}</span>
                        <input
                          value={wifiHost}
                          onChange={(event) => setWifiHost(event.target.value)}
                          placeholder="192.168.1.5"
                          inputMode="decimal"
                          autoComplete="off"
                          spellCheck={false}
                          aria-label={t("settings.connection.wifiHost")}
                        />
                      </label>
                      <label className="wifi-field is-port">
                        <span>{t("settings.connection.wifiPort")}</span>
                        <input
                          value={wifiPort}
                          onChange={(event) => setWifiPort(event.target.value)}
                          placeholder="5555"
                          inputMode="numeric"
                          autoComplete="off"
                          aria-label={t("settings.connection.wifiPort")}
                        />
                      </label>
                      <button
                        className="btn primary wifi-connect-button"
                        disabled={!wifiHost.trim() || wifiBusy !== null}
                        onClick={() => void connectWifiNow()}
                      >
                        {wifiBusy === "connect" ? (
                          <Loader2 size={14} className="mirror-spinner" />
                        ) : (
                          <Wifi size={14} />
                        )}
                        {t("settings.connection.wifiConnect")}
                      </button>
                    </div>

                    {isUsbReady ? (
                      <div className="wifi-usb-row">
                        <span className="wifi-usb-icon">
                          <Cable size={16} />
                        </span>
                        <div>
                          <strong>{t("settings.connection.wifiEnable")}</strong>
                          <span>{t("settings.connection.wifiEnableHint")}</span>
                        </div>
                        <button
                          className="btn ghost"
                          disabled={wifiBusy !== null}
                          onClick={() => void enableWifiOverUsb()}
                        >
                          {wifiBusy === "usb" ? (
                            <Loader2 size={13} className="mirror-spinner" />
                          ) : null}
                          {t("settings.connection.wifiSwitch")}
                        </button>
                      </div>
                    ) : null}

                    <details className="wifi-pairing">
                      <summary>
                        {t("settings.connection.wifiPairing")}
                      </summary>
                      <p>{t("settings.connection.wifiPairingHint")}</p>
                      <div className="wifi-fields">
                        <label className="wifi-field is-port">
                          <span>
                            {t("settings.connection.wifiPairPort")}
                          </span>
                          <input
                            value={pairPort}
                            onChange={(event) =>
                              setPairPort(event.target.value)
                            }
                            placeholder="41234"
                            inputMode="numeric"
                            autoComplete="off"
                            aria-label={t(
                              "settings.connection.wifiPairPort",
                            )}
                          />
                        </label>
                        <label className="wifi-field">
                          <span>
                            {t("settings.connection.wifiPairCode")}
                          </span>
                          <input
                            ref={pairCodeRef}
                            value={pairCode}
                            onChange={(event) =>
                              setPairCode(event.target.value)
                            }
                            placeholder="123456"
                            inputMode="numeric"
                            maxLength={6}
                            autoComplete="one-time-code"
                            aria-label={t(
                              "settings.connection.wifiPairCode",
                            )}
                          />
                        </label>
                        <button
                          className="btn primary wifi-connect-button"
                          disabled={
                            !pairCode.trim() ||
                            !pairPort.trim() ||
                            wifiBusy !== null
                          }
                          onClick={() => void pairAndConnect()}
                        >
                          {wifiBusy === "pair" ? (
                            <Loader2 size={14} className="mirror-spinner" />
                          ) : null}
                          {t("settings.connection.wifiPair")}
                        </button>
                      </div>
                    </details>

                    <div className="wifi-discovered">
                      <div className="wifi-discovered-head">
                        <span>{t("settings.connection.wifiDiscovered")}</span>
                        <button
                          className="icon-button tiny"
                          disabled={wifiBusy !== null}
                          onClick={() => void refreshWifiServices()}
                          aria-label={t("settings.connection.wifiRefresh")}
                          title={t("settings.connection.wifiRefresh")}
                        >
                          <RefreshCw
                            size={13}
                            className={
                              wifiBusy === "discover"
                                ? "mirror-spinner"
                                : undefined
                            }
                          />
                        </button>
                      </div>
                      {wifiServices.length ? (
                        wifiServices.map((service) => (
                          <div
                            className="wifi-service"
                            key={`${service.service}:${service.address}`}
                          >
                            <span
                              className={`wifi-service-kind ${service.service}`}
                            >
                              {service.service === "connect"
                                ? t("settings.connection.wifiKindConnect")
                                : t("settings.connection.wifiKindPair")}
                            </span>
                            <div className="wifi-service-body">
                              <strong className="mono">
                                {service.address}
                              </strong>
                              <span className="mono">{service.name}</span>
                            </div>
                            <button
                              className="btn ghost tiny"
                              disabled={wifiBusy !== null}
                              onClick={() => useWifiService(service)}
                            >
                              {service.service === "connect"
                                ? t("settings.connection.wifiConnect")
                                : t("settings.connection.wifiPair")}
                            </button>
                          </div>
                        ))
                      ) : (
                        <span className="wifi-empty">
                          {t("settings.connection.wifiNone")}
                        </span>
                      )}
                    </div>
                  </div>
                ) : null}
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
                title={t("settings.clipboard.background")}
                hint={t("settings.clipboard.backgroundHint")}
              >
                <Toggle
                  checked={backgroundClipboard}
                  onChange={updateBackgroundClipboard}
                  label={t("settings.clipboard.background")}
                />
              </SettingRow>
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

              <div className="clipboard-panel" aria-live="polite">
                <div className="clipboard-status">
                  <span
                    className={`clipboard-dot ${
                      clipboardStatus?.state === "error"
                        ? "is-error"
                        : backgroundClipboard && serial
                          ? "is-live"
                          : ""
                    }`}
                  />
                  <div>
                    <strong>
                      {!serial
                        ? t("settings.clipboard.waitingDevice")
                        : clipboardStatus?.state === "error"
                          ? t("settings.clipboard.syncError", {
                              reason:
                                clipboardStatus.message ??
                                t("settings.clipboard.unknownError"),
                            })
                          : !backgroundClipboard
                            ? t("settings.clipboard.manual")
                            : clipboardStatus?.direction === "toPhone"
                              ? t("settings.clipboard.directionToPhone")
                              : clipboardStatus?.direction === "toDesktop"
                                ? t("settings.clipboard.directionToDesktop")
                                : clipboardStatus?.state === "off"
                                  ? t("settings.clipboard.stopped")
                                  : t("settings.clipboard.listening")}
                    </strong>
                    <span className="mono">
                      {clipboardStatus?.at
                        ? new Date(clipboardStatus.at).toLocaleTimeString(
                            lang === "zh" ? "zh-CN" : "en-US",
                            { hour: "2-digit", minute: "2-digit" },
                          )
                        : t("settings.clipboard.textOnly")}
                    </span>
                  </div>
                </div>

                {clipboardStatus?.preview ? (
                  <p className="clipboard-preview mono">
                    {clipboardStatus.preview}
                  </p>
                ) : null}

                <div className="clipboard-actions">
                  <button
                    className="btn ghost"
                    disabled={!serial || clipboardBusy !== null}
                    onClick={() => void syncClipboardOnce("toPhone")}
                  >
                    {clipboardBusy === "toPhone" ? (
                      <Loader2 size={13} className="mirror-spinner" />
                    ) : (
                      <Send size={13} />
                    )}
                    {t("settings.clipboard.sendToPhone")}
                  </button>
                  <button
                    className="btn ghost"
                    disabled={!serial || clipboardBusy !== null}
                    onClick={() => void syncClipboardOnce("toDesktop")}
                  >
                    {clipboardBusy === "toDesktop" ? (
                      <Loader2 size={13} className="mirror-spinner" />
                    ) : (
                      <Download size={13} />
                    )}
                    {t("settings.clipboard.receiveFromPhone")}
                  </button>
                </div>

                <p className="clipboard-note">
                  <Clipboard size={12} />
                  {t("settings.clipboard.note")}
                </p>
              </div>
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
