import { BatteryFull, Signal, Usb, Wifi } from "lucide-react";
import { useI18n } from "../i18n";

export function PhoneFrame({
  size = "normal",
  connected = true,
  live = false,
}: {
  size?: "normal" | "large";
  connected?: boolean;
  live?: boolean;
}) {
  const { t } = useI18n();

  return (
    <div className={`phone-frame ${size}`}>
      <div className="phone-buttons phone-buttons-left" />
      <div className="phone-buttons phone-buttons-right" />
      <div className="phone-bezel">
        <div className="phone-screen">
          <div className="phone-camera" />
          {connected ? (
            <>
              <div className="phone-statusbar">
                <span>09:41</span>
                <span className="phone-status-icons">
                  <Signal size={11} />
                  <Wifi size={11} />
                  <BatteryFull size={13} />
                </span>
              </div>
              <div className="phone-wallpaper">
                <div className="phone-glow phone-glow-a" />
                <div className="phone-glow phone-glow-b" />
                <div className="phone-clock">09:41</div>
                <div className="phone-date">12月9日 周三</div>
                <div className="phone-notification">
                  <span className="phone-notification-icon">
                    <Usb size={13} />
                  </span>
                  <span>
                    <strong>vivo-connector</strong>
                    <em>USB 已连接</em>
                  </span>
                  <span className="phone-notification-time">now</span>
                </div>
                <span className="phone-gesture" />
              </div>
              <span className={`phone-tag ${live ? "is-live" : ""}`}>
                {live ? t("status.live") : t("status.preview")}
              </span>
            </>
          ) : (
            <div className="phone-waiting">
              <Usb size={26} />
              <strong>{t("overview.waiting")}</strong>
              <span>{t("overview.waitingHint")}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
