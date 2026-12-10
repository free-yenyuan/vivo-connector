import {
  Keyboard,
  Loader2,
  MousePointer2,
  Smartphone,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useI18n } from "../i18n";
import {
  loadMirrorSettings,
  saveMirrorSettings,
  type MirrorSettings,
} from "../lib/mirrorSettings";
import { PageBar } from "../components/PageBar";
import { PhoneFrame } from "../components/PhoneFrame";
import { StatusPill } from "../components/StatusPill";
import { Toggle } from "../components/Toggle";
import { isTauri } from "../lib/tauri";

type MirrorPhase = "idle" | "starting" | "live" | "error";

type MirrorStatus = {
  state: string;
  message?: string | null;
};

type MirrorOptions = {
  maxSize: number;
  fps: number;
  bitrate: number;
  codec: string;
  audio: boolean;
  mute: boolean;
  mouse: boolean;
  keyboard: boolean;
  clipboard: boolean;
};

function readRect(element: HTMLElement) {
  const rect = element.getBoundingClientRect();
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  };
}

function rectKey(rect: ReturnType<typeof readRect>) {
  return `${rect.x.toFixed(1)}:${rect.y.toFixed(1)}:${rect.width.toFixed(1)}:${rect.height.toFixed(1)}`;
}

export function Mirror({
  notify,
  serial,
}: {
  notify: (message: string) => void;
  serial: string | null;
}) {
  const { t } = useI18n();
  const [phase, setPhase] = useState<MirrorPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [videoSize, setVideoSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const storedRef = useRef<MirrorSettings>(loadMirrorSettings());
  const stored = storedRef.current;
  const [audio, setAudio] = useState(stored.audio);
  const [mouse, setMouse] = useState(stored.mouse);
  const [keyboard, setKeyboard] = useState(stored.keyboard);
  const [clipboard, setClipboard] = useState(stored.clipboard);
  const [resolution, setResolution] = useState(String(stored.maxSize));
  const [fps, setFps] = useState(String(stored.fps));
  const [bitrate, setBitrate] = useState(String(stored.bitrate));
  const [codec, setCodec] = useState(stored.codec);
  const [dragging, setDragging] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const lastRectRef = useRef<string>("");
  const optionsRef = useRef<MirrorOptions>({
    maxSize: stored.maxSize,
    fps: stored.fps,
    bitrate: stored.bitrate,
    codec: stored.codec,
    audio: stored.audio,
    mute: stored.mute,
    mouse: stored.mouse,
    keyboard: stored.keyboard,
    clipboard: stored.clipboard,
  });

  optionsRef.current = {
    maxSize: Number(resolution) || 0,
    fps: Number(fps) || 60,
    bitrate: Number(bitrate) || 12,
    codec,
    audio,
    mute: stored.mute,
    mouse,
    keyboard,
    clipboard,
  };

  useEffect(() => {
    saveMirrorSettings({
      maxSize: Number(resolution) || 0,
      fps: Number(fps) || 60,
      bitrate: Number(bitrate) || 12,
      codec: codec === "h265" ? "h265" : "h264",
      audio,
      mouse,
      keyboard,
      clipboard,
    });
  }, [resolution, fps, bitrate, codec, audio, mouse, keyboard, clipboard]);

  const active = phase === "starting" || phase === "live";
  const live = phase === "live";
  const landscape = Boolean(videoSize && videoSize.width > videoSize.height);
  const settingsKey = `${resolution}|${fps}|${bitrate}|${codec}|${audio}|${mouse}|${keyboard}|${clipboard}`;
  const settingsKeyRef = useRef(settingsKey);
  settingsKeyRef.current = settingsKey;
  const appliedKeyRef = useRef(settingsKey);

  useEffect(() => {
    if (phase !== "live") return;
    if (settingsKey === appliedKeyRef.current) return;

    const timer = window.setTimeout(() => {
      appliedKeyRef.current = settingsKeyRef.current;
      notify(t("mirror.applying"));
      setPhase("starting");
    }, 700);

    return () => window.clearTimeout(timer);
  }, [settingsKey, phase, notify, t]);

  useEffect(() => {
    if (!isTauri()) return;

    const unlisten = listen<MirrorStatus>("mirror-status", (event) => {
      const payload = event.payload;
      if (!payload) return;

      if (payload.state === "live") {
        setPhase("live");
        setError(null);
      } else if (payload.state === "error") {
        setPhase("error");
        setError(payload.message || t("mirror.unknownError"));
        setVideoSize(null);
        notify(t("mirror.failedToast"));
      } else if (payload.state === "stopped") {
        setPhase((current) =>
          current === "starting" || current === "live" ? "idle" : current,
        );
        setVideoSize(null);
        if (payload.message) {
          notify(t("mirror.stoppedToast", { reason: payload.message }));
        }
      }
    });

    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, [notify, t]);

  useEffect(() => {
    if (!isTauri()) return;

    const unlisten = listen<{ width: number; height: number }>(
      "mirror-size",
      (event) => {
        const width = event.payload?.width ?? 0;
        const height = event.payload?.height ?? 0;
        if (width > 0 && height > 0) {
          setVideoSize({ width, height });
        }
      },
    );

    return () => {
      void unlisten.then((dispose) => dispose());
    };
  }, []);

  useEffect(() => {
    if (phase !== "starting") return;

    const host = hostRef.current;
    if (!host) return;

    if (!isTauri()) {
      setPhase("live");
      return;
    }

    if (!serial) {
      setPhase("error");
      setError(t("mirror.noDevice"));
      notify(t("mirror.failedToast"));
      return;
    }

    let cancelled = false;
    const rect = readRect(host);
    appliedKeyRef.current = settingsKeyRef.current;

    invoke("start_mirror", {
      serial,
      rect,
      options: optionsRef.current,
    }).catch((reason) => {
      if (cancelled) return;
      const text = String(reason);
      setPhase("error");
      setError(
        text === "scrcpy-not-found" ? t("mirror.scrcpyMissing") : text,
      );
      notify(t("mirror.failedToast"));
    });

    return () => {
      cancelled = true;
    };
  }, [phase, serial, notify, t]);

  useEffect(() => {
    if (!isTauri() || (phase !== "starting" && phase !== "live")) return;

    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    const send = (force = false) => {
      if (disposed || !host.isConnected) return;
      const rect = readRect(host);
      const key = rectKey(rect);
      if (!force && key === lastRectRef.current) return;
      lastRectRef.current = key;
      void invoke("update_mirror_rect", { rect }).catch(() => {
        lastRectRef.current = "";
      });
    };

    const observer = new ResizeObserver(() => send());
    observer.observe(host);
    const onResize = () => send();
    window.addEventListener("resize", onResize);
    const timer = window.setInterval(() => send(true), 2000);
    send();

    return () => {
      disposed = true;
      window.clearInterval(timer);
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [phase]);

  useEffect(() => {
    return () => {
      if (isTauri()) {
        void invoke("stop_mirror").catch(() => {});
      }
    };
  }, []);

  const start = () => {
    if (active) return;
    lastRectRef.current = "";
    setError(null);
    setVideoSize(null);
    setPhase("starting");
  };

  const stop = () => {
    if (isTauri()) {
      void invoke("stop_mirror").catch(() => {});
    }
    lastRectRef.current = "";
    setVideoSize(null);
    setPhase("idle");
  };

  return (
    <div className="page">
      <PageBar
        title={t("nav.mirror")}
        status={
          <div className="mirror-live">
            <StatusPill
              label={
                live
                  ? t("status.live")
                  : phase === "starting"
                    ? t("status.connecting")
                    : t("status.disconnected")
              }
              tone={live ? "connected" : "idle"}
            />
            {live ? (
              <span className="mirror-stat mono">{t("mirror.controlHint")}</span>
            ) : null}
          </div>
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
            }}
          >
            <div className="mirror-canvas-glow" />

            {!isTauri() ? (
              <PhoneFrame size="large" connected={active} live />
            ) : active ? (
              <div
                ref={hostRef}
                className={`mirror-live-host ${landscape ? "is-landscape" : ""}`}
                style={
                  videoSize
                    ? { aspectRatio: `${videoSize.width} / ${videoSize.height}` }
                    : undefined
                }
              >
                {phase === "starting" ? (
                  <div className="mirror-live-overlay">
                    <Loader2 size={20} className="mirror-spinner" />
                    <span>{t("mirror.starting")}</span>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="mirror-empty">
                <div className="mirror-empty-icon">
                  <Smartphone size={26} />
                </div>
                <strong>
                  {phase === "error" ? t("mirror.failed") : t("mirror.idleTitle")}
                </strong>
                <p>{phase === "error" ? error : t("mirror.idleHint")}</p>
                <button className="btn primary" onClick={start}>
                  {t("mirror.start")}
                </button>
              </div>
            )}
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
                <option value="1920">1080p</option>
                <option value="2560">2K</option>
                <option value="0">{t("mirror.native")}</option>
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
              <select
                value={codec}
                onChange={(event) =>
                  setCodec(event.target.value === "h265" ? "h265" : "h264")
                }
              >
                <option value="h264">H.264</option>
                <option value="h265">H.265</option>
              </select>
            </label>

            <p className="field-hint">{t("mirror.restartHint")}</p>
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

            <div className="setting-line">
              <span>
                {audio ? <Volume2 size={14} /> : <VolumeX size={14} />}
                {t("mirror.audio")}
              </span>
              <Toggle checked={audio} onChange={setAudio} label={t("mirror.audio")} />
            </div>
          </section>

          <button
            className={`btn full ${active ? "danger" : "primary"}`}
            onClick={active ? stop : start}
          >
            {active ? t("mirror.stop") : t("mirror.start")}
          </button>
        </aside>
      </div>
    </div>
  );
}
