import {
  Copy,
  KeyRound,
  MessageSquare,
  Play,
  RefreshCw,
  ShieldCheck,
  Unplug,
  Usb,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useI18n } from "../i18n";
import type { Device, PageId, VerificationCode } from "../types";
import { PhoneFrame } from "../components/PhoneFrame";
import { StatusPill } from "../components/StatusPill";

export function Overview({
  device,
  connected,
  onNavigate,
  onConnect,
  onDisconnect,
  verificationCode,
  onOpenMessages,
  notify,
}: {
  device: Device;
  connected: boolean;
  onNavigate: (page: PageId) => void;
  onConnect: () => void;
  onDisconnect: () => void;
  verificationCode: VerificationCode | null;
  onOpenMessages: (address: string) => void;
  notify: (message: string) => void;
}) {
  const { t } = useI18n();
  const [showCode, setShowCode] = useState(true);
  const used =
    device.storageTotal > 0
      ? Math.round(
          ((device.storageTotal - device.storageFree) / device.storageTotal) *
            100,
        )
      : 0;

  useEffect(() => {
    setShowCode(true);
  }, [verificationCode?.code, verificationCode?.address, verificationCode?.date]);

  const copyCode = async () => {
    if (!verificationCode) return;
    try {
      await navigator.clipboard.writeText(verificationCode.code);
    } catch {}
    notify(t("messages.copied"));
  };

  return (
    <div className="page overview-page">
      <header className="overview-toolbar">
        <div className="overview-identity">
          <div className="overview-name-row">
            <h1>{connected ? device.name : t("overview.noDevice")}</h1>
            <StatusPill
              label={connected ? t("status.connected") : t("status.disconnected")}
              tone={connected ? "connected" : "idle"}
            />
          </div>
          <p>
            <Usb size={13} />
            {connected
              ? `${device.transport} · ${device.ip}`
              : t("overview.noDeviceDesc")}
          </p>
        </div>
        <div className="overview-actions">
          {connected ? (
            <>
              <button className="btn ghost" onClick={onConnect}>
                <RefreshCw size={14} />
                {t("common.reconnect")}
              </button>
              <button className="btn ghost" onClick={onDisconnect}>
                <Unplug size={14} />
                {t("common.disconnect")}
              </button>
            </>
          ) : (
            <button className="btn ghost" onClick={onConnect}>
              <RefreshCw size={14} />
              {t("overview.scan")}
            </button>
          )}
        </div>
      </header>

      <div className="overview-grid">
        <section className="panel device-stage">
          <div className="stage-phone">
            <div className="stage-phone-glow" />
            <PhoneFrame connected={connected} />
          </div>

        </section>

        <aside className="overview-side">
          {connected ? (
          <section className="panel connection-panel">
            <div className="panel-head">
              <div>
                <span className="mono-label">STATUS</span>
                <h2>{t("overview.connection")}</h2>
              </div>
              <span className={`live-dot ${connected ? "is-live" : ""}`} />
            </div>

            <div className="meta-list">
              <div className="meta-row">
                <span>{t("overview.transport")}</span>
                <strong>
                  {device.transport}
                  {device.transport === "USB" ? (
                    <>
                      {" "}
                      <em>·</em> {device.usbVersion}
                    </>
                  ) : device.ip ? (
                    <>
                      {" "}
                      <em>·</em> {device.ip}
                    </>
                  ) : null}
                </strong>
              </div>
              <div className="meta-row">
                <span>{t("overview.adb")}</span>
                <strong className="mono">{device.adb}</strong>
              </div>
              <div className="meta-row">
                <span>{t("overview.latency")}</span>
                <strong className="mono accent">38 ms</strong>
              </div>
              <div className="meta-row">
                <span>{t("overview.android")}</span>
                <strong>
                  Android {device.android} <em>·</em> OriginOS {device.originOS}
                </strong>
              </div>
              <div className="meta-row">
                <span>{t("overview.display")}</span>
                <strong className="mono">
                  {device.resolution} <em>·</em> {device.refresh} Hz
                </strong>
              </div>
            </div>

            <div className="meter-block">
              <div className="meter-label">
                <span>{t("overview.battery")}</span>
                <strong>{device.battery}%</strong>
              </div>
              <div className="meter">
                <span style={{ width: `${device.battery}%` }} />
              </div>
            </div>

            <div className="meter-block">
              <div className="meter-label">
                <span>{t("overview.storage")}</span>
                <strong>
                  {device.storageFree} GB {t("common.free")}
                </strong>
              </div>
              <div className="meter">
                <span style={{ width: `${used}%` }} />
              </div>
              <div className="meter-caption mono">
                {device.storageTotal - device.storageFree} GB{" "}
                {t("common.used")} · {device.storageTotal} GB
              </div>
            </div>

            <div className="connection-foot">
              <div className="connection-health">
                <span className="live-dot is-live" />
                <div>
                  <strong>{t("overview.stable")}</strong>
                  <span className="mono">
                    {device.transport === "Wi-Fi"
                      ? device.ip || "Wi-Fi"
                      : device.usbVersion}{" "}
                    · 38 ms
                  </span>
                </div>
              </div>
              <button
                className="btn primary full"
                onClick={() => onNavigate("mirror")}
              >
                <Play size={14} />
                {t("mirror.start")}
              </button>
            </div>
          </section>
          ) : (
          <section className="panel setup-panel">
            <div className="panel-head">
              <div>
                <span className="mono-label">SETUP</span>
                <h2>{t("overview.steps")}</h2>
              </div>
              <Usb size={16} className="subtle" />
            </div>

            <div className="setup-steps">
              <div className="setup-step">
                <span className="setup-number">1</span>
                <div>
                  <strong>{t("overview.step1")}</strong>
                  <span>{t("overview.step1Hint")}</span>
                </div>
              </div>
              <div className="setup-step">
                <span className="setup-number">2</span>
                <div>
                  <strong>{t("overview.step2")}</strong>
                  <span>{t("overview.step2Hint")}</span>
                </div>
              </div>
              <div className="setup-step">
                <span className="setup-number">3</span>
                <div>
                  <strong>{t("overview.step3")}</strong>
                  <span>{t("overview.step3Hint")}</span>
                </div>
              </div>
            </div>

            <div className="setup-foot">
              <div className="setup-adb">
                <ShieldCheck size={13} />
                <span>{t("overview.adbReady")}</span>
              </div>
              <button
                className="btn primary full"
                onClick={onConnect}
              >
                <Usb size={14} />
                {t("overview.connect")}
              </button>
              <button
                className="btn ghost full"
                onClick={() => onNavigate("settings")}
              >
                <Wifi size={14} />
                {t("overview.wifiSetup")}
              </button>
            </div>
          </section>
          )}
        </aside>
      </div>

      {connected && verificationCode && showCode ? (
        <section className="code-banner" role="status" aria-live="polite">
          <span className="code-banner-icon">
            <KeyRound size={17} />
          </span>
          <div className="code-banner-copy">
            <span className="mono-label">{t("overview.codeReceived")}</span>
            <div className="code-banner-line">
              <strong className="code-value">{verificationCode.code}</strong>
              <span>
                {t("overview.codeFrom", {
                  sender: verificationCode.sender,
                  time: verificationCode.time,
                })}
              </span>
            </div>
          </div>
          <div className="code-banner-actions">
            <button
              className="btn ghost"
              onClick={() => onOpenMessages(verificationCode.address)}
            >
              <MessageSquare size={14} />
              {t("overview.viewMessage")}
            </button>
            <button className="btn primary" onClick={() => void copyCode()}>
              <Copy size={14} />
              {t("messages.copyCode")}
            </button>
            <button
              className="icon-button subtle"
              onClick={() => setShowCode(false)}
              aria-label={t("overview.dismiss")}
              title={t("overview.dismiss")}
            >
              <X size={14} />
            </button>
          </div>
        </section>
      ) : null}
    </div>
  );
}
