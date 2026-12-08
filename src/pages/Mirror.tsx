import {
  Camera,
  Keyboard,
  Maximize2,
  MousePointer2,
  RotateCw,
  Smartphone,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useState } from "react";
import { useI18n } from "../i18n";
import { PageBar } from "../components/PageBar";
import { PhoneFrame } from "../components/PhoneFrame";
import { StatusPill } from "../components/StatusPill";
import { Toggle } from "../components/Toggle";

export function Mirror({
  notify,
}: {
  notify: (message: string) => void;
}) {
  const { t } = useI18n();
  const [mirroring, setMirroring] = useState(true);
  const [audio, setAudio] = useState(true);
  const [mouse, setMouse] = useState(true);
  const [keyboard, setKeyboard] = useState(true);
  const [clipboard, setClipboard] = useState(true);
  const [resolution, setResolution] = useState("2560");
  const [fps, setFps] = useState("60");
  const [bitrate, setBitrate] = useState("12");
  const [codec, setCodec] = useState("h264");
  const [dragging, setDragging] = useState(false);

  return (
    <div className="page">
      <PageBar
        title={t("nav.mirror")}
        status={
          <div className="mirror-live">
            <StatusPill
              label={mirroring ? t("status.live") : t("status.disconnected")}
              tone={mirroring ? "connected" : "idle"}
            />
            <span className="mirror-stat mono">60.0 fps</span>
            <span className="mirror-stat mono">38 ms</span>
            <span className="mirror-stat mono">12.0 Mbps</span>
          </div>
        }
        actions={
          <>
            <button
              className="icon-button"
              onClick={() => notify(t("common.refreshed"))}
              title={t("mirror.rotate")}
              aria-label={t("mirror.rotate")}
            >
              <RotateCw size={15} />
            </button>
            <button
              className="icon-button"
              onClick={() => setAudio((value) => !value)}
              title={t("mirror.audio")}
              aria-label={t("mirror.audio")}
            >
              {audio ? <Volume2 size={15} /> : <VolumeX size={15} />}
            </button>
            <button
              className="icon-button"
              onClick={() => notify(t("toast.screenshot"))}
              title={t("mirror.screenshot")}
              aria-label={t("mirror.screenshot")}
            >
              <Camera size={15} />
            </button>
            <button
              className="icon-button"
              onClick={() => notify(t("toast.fullscreen"))}
              title={t("mirror.fullscreen")}
              aria-label={t("mirror.fullscreen")}
            >
              <Maximize2 size={15} />
            </button>
          </>
        }
      />

      <div className="mirror-layout">
        <section className="panel mirror-stage">
          <div
            className={`mirror-canvas ${dragging ? "is-dragging" : ""}`}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              notify(t("toast.upload"));
            }}
          >
            <div className="mirror-canvas-glow" />
            <PhoneFrame size="large" connected={mirroring} live />
          </div>

          <div className="mirror-foot">
            <span>
              <MousePointer2 size={13} />
              {t("mirror.dragHint")}
            </span>
            <span className="mono">
              <Volume2 size={13} />
              {t("mirror.audioHint")}
            </span>
          </div>
        </section>

        <aside className="mirror-inspector">
          <section className="panel inspector-panel">
            <div className="panel-head">
              <h2>{t("mirror.stream")}</h2>
            </div>

            <label className="field">
              <span>{t("mirror.resolution")}</span>
              <select
                value={resolution}
                onChange={(event) => setResolution(event.target.value)}
              >
                <option value="1920">1080p · 1920</option>
                <option value="2560">2K · 2560</option>
                <option value="1440">原生 · 1440</option>
              </select>
            </label>

            <label className="field">
              <span>{t("mirror.fps")}</span>
              <select value={fps} onChange={(event) => setFps(event.target.value)}>
                <option value="60">60 fps</option>
                <option value="90">90 fps</option>
                <option value="120">120 fps</option>
              </select>
            </label>

            <label className="field">
              <span>{t("mirror.bitrate")}</span>
              <select
                value={bitrate}
                onChange={(event) => setBitrate(event.target.value)}
              >
                <option value="8">8 Mbps</option>
                <option value="12">12 Mbps</option>
                <option value="16">16 Mbps</option>
                <option value="24">24 Mbps</option>
              </select>
            </label>

            <label className="field">
              <span>{t("mirror.codec")}</span>
              <select value={codec} onChange={(event) => setCodec(event.target.value)}>
                <option value="h264">H.264</option>
                <option value="h265">H.265</option>
              </select>
            </label>
          </section>

          <section className="panel inspector-panel">
            <div className="panel-head">
              <h2>{t("mirror.input")}</h2>
            </div>

            <div className="setting-line">
              <span>
                <MousePointer2 size={14} />
                {t("mirror.mouse")}
              </span>
              <Toggle checked={mouse} onChange={setMouse} label={t("mirror.mouse")} />
            </div>
            <div className="setting-line">
              <span>
                <Keyboard size={14} />
                {t("mirror.keyboard")}
              </span>
              <Toggle
                checked={keyboard}
                onChange={setKeyboard}
                label={t("mirror.keyboard")}
              />
            </div>
            <div className="setting-line">
              <span>
                <Smartphone size={14} />
                {t("mirror.clipboard")}
              </span>
              <Toggle
                checked={clipboard}
                onChange={setClipboard}
                label={t("mirror.clipboard")}
              />
            </div>
          </section>

          <button
            className={`btn full ${mirroring ? "danger" : "primary"}`}
            onClick={() => setMirroring((value) => !value)}
          >
            {mirroring ? t("mirror.stop") : t("mirror.start")}
          </button>
        </aside>
      </div>
    </div>
  );
}
